/**
 * Code Streak server: GitHub sign-in, each user's settings and daily goal checked
 * on a timer, phone reminders, and group and global leaderboards.
 */
import { checkDueUsers, checkUser, getProgress } from './progress';
import { dayIn } from './time';
import {
  createSession,
  endSession,
  readGitHubAccount,
  returnWithToken,
  sessionUser,
  startSignIn,
  takeState,
  userForGitHub,
  validReturnTo,
} from './auth';
import { remindDueUsers } from './push';
import { currentProof, finishProof, provenSites, startProof } from './proof';
import {
  createGroup,
  globalBoard,
  groupBoard,
  joinGroup,
  leaveAllGroups,
  leaveGroup,
  listGroups,
  readBoardName,
  readGroupName,
  readInviteCode,
  removeFromGroup,
  replaceCode,
  type GroupResult,
} from './boards';
import type { Board } from '../../lib/board';
import { readHistory, saveHistory, viewOf } from './sync';
import { addressKey, forgetOldCounts, limit, waitText, type RuleName, type Verdict } from './limits';
import {
  createUser,
  deleteUser,
  getUser,
  listDueUsers,
  listUsers,
  readReminderTimes,
  readUserInput,
  setBoardSettings,
  setPushToken,
  setReminderTimes,
  updateUser,
  validPushToken,
  type User,
} from './users';

export interface Env {
  DB: D1Database;
  /**
   * Development only, set in the git-ignored server/.dev.vars: lets the phone app on
   * the same Wi-Fi read one user's day before sign-in exists. Never set it when deployed.
   */
  DEV_PHONE_TOKEN?: string;
  /** From the GitHub OAuth app (github.com → Settings → Developer settings → OAuth Apps). */
  GITHUB_CLIENT_ID?: string;
  /** Secret: in .dev.vars locally, and `wrangler secret put` when deployed. */
  GITHUB_CLIENT_SECRET?: string;
  /** "true" only in development: lets sign-in return to Expo Go (exp://) as well as the app. */
  ALLOW_EXPO_GO?: string;
  /** Secret key for hashing network addresses in rate limits. `wrangler secret put` when deployed. */
  RATE_LIMIT_KEY?: string;
}

/** The answer when a rate limit is reached. */
function tooMany(verdict: Verdict): Response {
  const response = json({ error: `Too many requests. Try again in ${waitText(verdict.retryAfter)}.` }, 429);
  response.headers.set('Retry-After', String(verdict.retryAfter));
  return response;
}

/** Counts a request under a rule; returns the 429 answer when over the limit, otherwise null. */
async function over(db: D1Database, name: RuleName, who: string): Promise<Response | null> {
  const verdict = await limit(db, name, who);
  return verdict.allowed ? null : tooMany(verdict);
}

/** Sends the browser on to another address. */
function redirect(location: string): Response {
  return new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'no-store' } });
}

/** A plain page for sign-in problems, shown in the phone's browser. The log gets the same words. */
function signInError(text: string, status = 400): Response {
  console.warn(`Sign-in refused: ${text}`);
  return new Response(`Sign-in did not work: ${text}. Close this page and try again.`, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/** A check from the phone is skipped if the user was checked less than this long ago. */
const CHECK_REST_MS = 60_000;

/**
 * What the phone and extension get about their own user: no push address, just whether
 * one is set; which usernames are proven; and the proof under way, if any.
 */
function publicUser(user: User) {
  const {
    pushToken,
    lastReminder: _last,
    checkedAt: _checked,
    githubLogin: _login,
    lcProven: _lc,
    cfProven: _cf,
    proofSite: _site,
    proofCode: _code,
    proofUntil: _until,
    doneDay: _done,
    ...rest
  } = user;
  return { ...rest, pushReminders: Boolean(pushToken), proven: provenSites(user), proof: currentProof(user) };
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

/** 'today' when asked, otherwise this week. */
function readBoard(url: URL): Board {
  return url.searchParams.get('board') === 'today' ? 'today' : 'week';
}

const groupAnswer = (result: GroupResult) => ('error' in result ? json({ error: result.error }, result.status) : json(result.group));

/** /me/groups... and /me/global: the signed-in user's boards. */
async function boardRoute(db: D1Database, userId: string, action: string, method: string, request: Request, url: URL): Promise<Response> {
  if (action === 'global' && method === 'GET') return json(await globalBoard(db, userId, readBoard(url)));
  if (action === 'groups') {
    if (method === 'GET') return json({ groups: await listGroups(db, userId) });
    if (method === 'POST') {
      const blocked = await over(db, 'createGroup', userId);
      if (blocked) return blocked;
      const name = readGroupName(((await readJson(request)) as { name?: unknown } | undefined)?.name);
      if (!name) return json({ error: 'Give the group a name of 1 to 40 letters, digits and spaces' }, 400);
      return groupAnswer(await createGroup(db, userId, name));
    }
    return json({ error: 'Method not allowed' }, 405);
  }
  if (action === 'groups/join' && method === 'POST') {
    // Every try counts, right or wrong, so invite codes cannot be guessed.
    const blocked = await over(db, 'join', userId);
    if (blocked) return blocked;
    const code = readInviteCode(((await readJson(request)) as { code?: unknown } | undefined)?.code);
    if (!code) return json({ error: 'An invite code has 10 letters and digits' }, 400);
    return groupAnswer(await joinGroup(db, userId, code));
  }

  const [, groupId, part, rowId] = action.split('/');
  if (!groupId || !/^[0-9a-f-]{36}$/.test(groupId)) return json({ error: 'Not found' }, 404);
  if (!part) {
    if (method === 'GET') {
      const board = await groupBoard(db, userId, groupId, readBoard(url));
      return board ? json(board) : json({ error: 'Not found' }, 404);
    }
    if (method === 'DELETE') return (await leaveGroup(db, userId, groupId)) ? json({ left: true }) : json({ error: 'Not found' }, 404);
    return json({ error: 'Method not allowed' }, 405);
  }
  if (part === 'code' && method === 'POST') {
    const blocked = await over(db, 'newCode', userId);
    if (blocked) return blocked;
    const group = await replaceCode(db, userId, groupId);
    return group ? json(group) : json({ error: 'Only the person who made the group can do this' }, 403);
  }
  if (part === 'members' && rowId && /^[0-9a-f]{16}$/.test(rowId) && method === 'DELETE') {
    const result = await removeFromGroup(db, userId, groupId, rowId);
    if (result === 'not-owner') return json({ error: 'Only the person who made the group can do this' }, 403);
    return result === 'removed' ? json({ removed: true }) : json({ error: 'Not found' }, 404);
  }
  return json({ error: 'Not found' }, 404);
}

/**
 * Lets pages of a browser extension read the answers, so the extension needs no
 * permission for the server's address. Websites are not let in. This opens nothing
 * by itself: there are no cookies, and every private route still needs a session.
 */
export function withCors(request: Request, response: Response): Response {
  const origin = request.headers.get('Origin') ?? '';
  if (!/^(chrome|moz)-extension:\/\/[\w-]+$/.test(origin)) return response;
  const open = new Response(response.body, response);
  open.headers.set('Access-Control-Allow-Origin', origin);
  open.headers.set('Access-Control-Expose-Headers', 'Retry-After');
  open.headers.append('Vary', 'Origin');
  return open;
}

/** The question a browser asks before a request with a session or a JSON body. */
export function preflight(request: Request): Response {
  const response = withCors(request, new Response(null, { status: 204 }));
  if (response.headers.has('Access-Control-Allow-Origin')) {
    response.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
    response.headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    response.headers.set('Access-Control-Max-Age', '86400');
  }
  return response;
}

export async function handle(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method;

  // Every request counts against its network address (stored only as a keyed hash).
  const address = await addressKey(request, env.RATE_LIMIT_KEY);
  const flooded = await over(env.DB, 'any', address);
  if (flooded) return flooded;

  if (pathname === '/' || pathname === '/health') {
    if (method !== 'GET') return json({ error: 'Method not allowed' }, 405);
    return json({ service: 'code-streak-server', version: VERSION, ok: true });
  }

  // Sign-in with GitHub: the phone opens /auth/github/start in a browser and comes back with a session.
  if ((pathname === '/auth/github/start' || pathname === '/auth/github/callback') && method === 'GET') {
    const verdict = await limit(env.DB, 'signIn', address);
    if (!verdict.allowed) {
      const response = signInError(`too many sign-ins from this network. Wait ${waitText(verdict.retryAfter)}`, 429);
      response.headers.set('Retry-After', String(verdict.retryAfter));
      return response;
    }
  }
  if (pathname === '/auth/github/start' && method === 'GET') {
    if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) return signInError('the server has no GitHub app set up', 503);
    const returnTo = url.searchParams.get('return_to') ?? '';
    if (!validReturnTo(returnTo, env.ALLOW_EXPO_GO === 'true')) return signInError('unknown app address');
    return redirect(await startSignIn(env.DB, env.GITHUB_CLIENT_ID, `${url.origin}/auth/github/callback`, returnTo));
  }
  if (pathname === '/auth/github/callback' && method === 'GET') {
    if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) return signInError('the server has no GitHub app set up', 503);
    const returnTo = await takeState(env.DB, url.searchParams.get('state') ?? '');
    if (!returnTo) return signInError('the sign-in link expired');
    const code = url.searchParams.get('code');
    // GitHub says why when it sends no code, for example access_denied.
    if (!code) return signInError(`GitHub sent no code (${(url.searchParams.get('error') ?? 'no reason').replace(/[^\w ]/g, '').slice(0, 60)})`);
    if (code.length > 1000) return signInError('GitHub sent an unexpected code');
    try {
      const account = await readGitHubAccount(code, env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET, `${url.origin}/auth/github/callback`);
      const userId = await userForGitHub(env.DB, account, 'UTC');
      return redirect(returnWithToken(returnTo, await createSession(env.DB, userId)));
    } catch (error) {
      console.error(error);
      return signInError('GitHub could not confirm the account', 502);
    }
  }

  // The signed-in user's own data. Every route here needs a session.
  if (pathname === '/me' || pathname.startsWith('/me/')) {
    const userId = await sessionUser(env.DB, request);
    const user = userId ? await getUser(env.DB, userId) : null;
    if (!user) return (await over(env.DB, 'badSession', address)) ?? json({ error: 'Sign in first' }, 401);
    const action = pathname.slice('/me/'.length);

    if (pathname === '/me') {
      if (method === 'GET') return json(publicUser(user));
      if (method === 'PUT') {
        const blocked = await over(env.DB, 'saveSettings', user.id);
        if (blocked) return blocked;
        // The phone may send only what changed; the rest keeps its saved value.
        const body = await readJson(request);
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          return json({ error: 'Invalid settings', problems: ['The body must be a JSON object'] }, 400);
        }
        const { leetcode, codeforces, github, lcGoal, cfGoal, ghGoal, ghExclude, timeZone, restDays } = user;
        const result = readUserInput({ leetcode, codeforces, github, lcGoal, cfGoal, ghGoal, ghExclude, timeZone, restDays, ...body });
        if ('problems' in result) return json({ error: 'Invalid settings', problems: result.problems }, 400);
        const times = readReminderTimes((body as { reminderTimes?: unknown }).reminderTimes ?? user.reminderTimes);
        if (!times) return json({ error: 'Invalid settings', problems: ['reminderTimes must be up to 6 times like "20:00"'] }, 400);
        const extra = body as { boardName?: unknown; onGlobal?: unknown };
        const boardName = readBoardName(extra.boardName ?? user.boardName);
        if (boardName === null) {
          return json({ error: 'Invalid settings', problems: ['boardName must be up to 30 letters, digits, spaces, dots, dashes or underscores'] }, 400);
        }
        const onGlobal = extra.onGlobal ?? user.onGlobal;
        if (typeof onGlobal !== 'boolean') return json({ error: 'Invalid settings', problems: ['onGlobal must be true or false'] }, 400);
        await updateUser(env.DB, user.id, result.input);
        await setReminderTimes(env.DB, user.id, times);
        await setBoardSettings(env.DB, user.id, boardName, onGlobal);
        return json(publicUser((await getUser(env.DB, user.id))!));
      }
      if (method === 'DELETE') {
        // Leaving groups first passes each group on to another member, or deletes it if empty.
        await leaveAllGroups(env.DB, user.id);
        await deleteUser(env.DB, user.id);
        return json({ deleted: true });
      }
      return json({ error: 'Method not allowed' }, 405);
    }
    if (action === 'view' && method === 'GET') {
      return json(await viewOf(env.DB, user, Number(url.searchParams.get('variant')) || 0));
    }
    if (action === 'check' && method === 'POST') {
      if (Date.now() - Date.parse(user.checkedAt || '1970-01-01') >= CHECK_REST_MS) await checkUser(env.DB, user);
      return json(await viewOf(env.DB, user, Number(url.searchParams.get('variant')) || 0));
    }
    if (action === 'push' && method === 'PUT') {
      const blocked = await over(env.DB, 'push', user.id);
      if (blocked) return blocked;
      const token = ((await readJson(request)) as { token?: unknown } | undefined)?.token;
      if (token !== '' && !validPushToken(token)) return json({ error: 'Invalid push address' }, 400);
      await setPushToken(env.DB, user.id, token as string);
      return json({ pushReminders: Boolean(token) });
    }
    if (action === 'history' && method === 'POST') {
      const blocked = await over(env.DB, 'history', user.id);
      if (blocked) return blocked;
      const today = dayIn(user.timeZone);
      const read = readHistory(await readJson(request), today);
      if ('problem' in read) return json({ error: read.problem }, 400);
      return json({ saved: await saveHistory(env.DB, user.id, read.history, today) });
    }
    // Proving a LeetCode or Codeforces username: start gives a code, check looks for it.
    if (action === 'proof' && method === 'POST') {
      const blocked = await over(env.DB, 'proofStart', user.id);
      if (blocked) return blocked;
      const site = ((await readJson(request)) as { site?: unknown } | undefined)?.site;
      if (site !== 'lc' && site !== 'cf') return json({ error: 'site must be "lc" or "cf"' }, 400);
      return json({ proof: await startProof(env.DB, user.id, site) });
    }
    if (action === 'proof/check' && method === 'POST') {
      const blocked = await over(env.DB, 'proofCheck', user.id);
      if (blocked) return blocked;
      const result = await finishProof(env.DB, user);
      return json({ ...result, user: publicUser((await getUser(env.DB, user.id))!) });
    }
    if (action === 'groups' || action.startsWith('groups/') || action === 'global') {
      return boardRoute(env.DB, user.id, action, method, request, url);
    }
    if (action === 'signout' && method === 'POST') {
      await endSession(env.DB, request);
      return json({ signedOut: true });
    }
    return json({ error: 'Not found' }, 404);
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
        return json(await viewOf(env.DB, user, Number(url.searchParams.get('variant')) || 0));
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
    if (request.method === 'OPTIONS') return preflight(request);
    try {
      return withCors(request, await handle(request, env));
    } catch (error) {
      console.error(error);
      return withCors(request, json({ error: 'Something went wrong' }, 500));
    }
  },

  // Runs on the timer set in wrangler.jsonc.
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(
      (async () => {
        // Reminders first: they are tied to a time, the routine checks are not.
        const reminded = await remindDueUsers(env.DB);
        const checked = await checkDueUsers(env.DB, (count, before) => listDueUsers(env.DB, count, before));
        await forgetOldCounts(env.DB);
        console.log(`Sent ${reminded} reminder(s), checked ${checked} user(s)`);
      })(),
    );
  },
} satisfies ExportedHandler<Env>;
