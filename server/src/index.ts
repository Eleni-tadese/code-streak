/**
 * Code Streak server. So far: a health check, a local users table, and a
 * scheduled check of each user's daily goal. Sign-in and push reminders come later.
 */
import { HISTORY_DAYS, checkDueUsers, checkUser, getProgress, listProgress } from './progress';
import { todayView } from './today';
import { addDays } from '../../lib/streak';
import { dayIn } from './time';
import {
  createUser,
  deleteUser,
  getUser,
  listDueUsers,
  listUsers,
  readUserInput,
  updateUser,
} from './users';

export interface Env {
  DB: D1Database;
  /**
   * Development only, set in the git-ignored server/.dev.vars: lets the phone app on
   * the same Wi-Fi read one user's day before sign-in exists. Never set it when deployed.
   */
  DEV_PHONE_TOKEN?: string;
}

const VERSION = '0.1.0';

/** A JSON answer with headers that keep browsers from guessing types or framing it. */
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Cache-Control': 'no-store',
    },
  });
}

/**
 * True only when the server runs on this computer (`npm run dev`).
 * Until sign-in exists, the users endpoints answer only locally, so a deployed
 * server can never be used to read or change anyone's data.
 */
export function isLocal(url: URL): boolean {
  return url.hostname === 'localhost' || url.hostname === '127.0.0.1';
}

/** An address on a home or office network (not reachable from the internet). */
export function isPrivateNetwork(url: URL): boolean {
  const parts = url.hostname.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = parts as [number, number, number, number];
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/** Compares two strings in a time that does not depend on where they differ. */
function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * The phone app during development: only on the local network, only with the
 * token from .dev.vars, and only for reading a day and checking it again.
 */
export function phoneAllowed(url: URL, request: Request, token: string | undefined, action: string | undefined): boolean {
  if (!token || token.length < 24 || !isPrivateNetwork(url)) return false;
  if (!(action === 'view' && request.method === 'GET') && !(action === 'check' && request.method === 'POST')) return false;
  const sent = request.headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';
  return sameSecret(sent, token);
}

async function readJson(request: Request): Promise<unknown> {
  if (!request.headers.get('Content-Type')?.includes('application/json')) return undefined;
  if (Number(request.headers.get('Content-Length') ?? 0) > 10_000) return undefined;
  return request.json().catch(() => undefined);
}

export async function handle(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method;

  if (pathname === '/' || pathname === '/health') {
    if (method !== 'GET') return json({ error: 'Method not allowed' }, 405);
    return json({ service: 'code-streak-server', version: VERSION, ok: true });
  }

  if (pathname === '/users' || pathname.startsWith('/users/')) {
    const [, , id, action] = pathname.split('/');
    if (!isLocal(url) && !phoneAllowed(url, request, env.DEV_PHONE_TOKEN, action)) {
      return json({ error: 'Not available yet' }, 403);
    }

    // /users/<id>/today: what was stored today. /users/<id>/view: today's state, streak and message.
    // /users/<id>/check: check the sites now.
    if (id && action) {
      const user = await getUser(env.DB, id);
      if (!user) return json({ error: 'Not found' }, 404);
      if (action === 'today' && method === 'GET') {
        const day = dayIn(user.timeZone);
        return json((await getProgress(env.DB, id, day)) ?? { day, checked: false });
      }
      if (action === 'view' && method === 'GET') {
        const days = await listProgress(env.DB, id, addDays(dayIn(user.timeZone), -HISTORY_DAYS));
        return json(todayView(user, days, Number(url.searchParams.get('variant')) || 0));
      }
      if (action === 'check' && method === 'POST') return json(await checkUser(env.DB, user));
      return json({ error: 'Not found' }, 404);
    }

    if (!id) {
      if (method === 'GET') return json(await listUsers(env.DB));
      if (method === 'POST') {
        const result = readUserInput(await readJson(request));
        if ('problems' in result) return json({ error: 'Invalid user', problems: result.problems }, 400);
        return json(await createUser(env.DB, result.input), 201);
      }
      return json({ error: 'Method not allowed' }, 405);
    }

    if (method === 'GET') {
      const user = await getUser(env.DB, id);
      return user ? json(user) : json({ error: 'Not found' }, 404);
    }
    if (method === 'PUT') {
      const result = readUserInput(await readJson(request));
      if ('problems' in result) return json({ error: 'Invalid user', problems: result.problems }, 400);
      const user = await updateUser(env.DB, id, result.input);
      return user ? json(user) : json({ error: 'Not found' }, 404);
    }
    if (method === 'DELETE') {
      return (await deleteUser(env.DB, id)) ? json({ deleted: id }) : json({ error: 'Not found' }, 404);
    }
    return json({ error: 'Method not allowed' }, 405);
  }

  return json({ error: 'Not found' }, 404);
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (error) {
      console.error(error);
      return json({ error: 'Something went wrong' }, 500);
    }
  },

  // Runs on the timer set in wrangler.jsonc.
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(
      checkDueUsers(env.DB, (limit, before) => listDueUsers(env.DB, limit, before)).then((count) =>
        console.log(`Checked ${count} user(s)`),
      ),
    );
  },
} satisfies ExportedHandler<Env>;
