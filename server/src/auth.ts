/**
 * Sign-in with GitHub and sessions. GitHub is asked for no scope, so the server
 * learns only the account number and public login. The GitHub access token is
 * used once to read that, then forgotten. Sessions are random tokens; only their
 * SHA-256 hash is stored.
 */
import type { User } from './users';

export const SESSION_DAYS = 90;
export const STATE_MINUTES = 10;

/** Where the phone app may be sent back to after sign-in. */
export function validReturnTo(value: string, allowExpoGo: boolean): boolean {
  if (value.length > 300) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol === 'codestreak:') return true;
  // The browser extension's sign-in window (identity.launchWebAuthFlow). The browser hands
  // this address only to the extension that opened the window; it never loads as a page.
  if (url.protocol === 'https:' && !url.port && (/^[a-p]{32}\.chromiumapp\.org$/.test(url.hostname) || /^[0-9a-f]{40}\.extensions\.allizom\.org$/.test(url.hostname))) {
    return true;
  }
  // Expo Go during development: exp://<computer on the Wi-Fi>:<port>/--/...
  return allowExpoGo && url.protocol === 'exp:';
}

/** A random token for a session or a sign-in state, safe to put in a URL. */
export function randomToken(bytes = 32): string {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...data)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const iso = (ms: number) => new Date(ms).toISOString();

/** Starts a sign-in: stores a single-use state and returns GitHub's sign-in address. */
export async function startSignIn(
  db: D1Database,
  clientId: string,
  callbackUrl: string,
  returnTo: string,
  now = Date.now(),
): Promise<string> {
  const state = randomToken(24);
  await db.batch([
    db.prepare('DELETE FROM auth_states WHERE expires_at < ?').bind(iso(now)),
    db
      .prepare('INSERT INTO auth_states (state, return_to, expires_at) VALUES (?, ?, ?)')
      .bind(state, returnTo, iso(now + STATE_MINUTES * 60_000)),
  ]);
  const url = new URL('https://github.com/login/oauth/authorize');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', callbackUrl);
  url.searchParams.set('state', state);
  url.searchParams.set('scope', '');
  url.searchParams.set('allow_signup', 'true');
  return url.toString();
}

/** Uses up a state once. Returns where to send the phone back, or null if unknown or expired. */
export async function takeState(db: D1Database, state: string, now = Date.now()): Promise<string | null> {
  if (!/^[\w-]{20,64}$/.test(state)) return null;
  const row = await db
    .prepare('DELETE FROM auth_states WHERE state = ? RETURNING return_to, expires_at')
    .bind(state)
    .first<{ return_to: string; expires_at: string }>();
  if (!row || row.expires_at < iso(now)) return null;
  return row.return_to;
}

export interface GitHubAccount {
  id: number;
  login: string;
}

/** Trades GitHub's one-time code for the account number and login. The access token is not kept. */
export async function readGitHubAccount(
  code: string,
  clientId: string,
  clientSecret: string,
  callbackUrl: string,
  fetcher: typeof fetch = fetch,
): Promise<GitHubAccount> {
  const tokenResponse = await fetcher('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'code-streak-server' },
    body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: callbackUrl }),
  });
  const tokenJson = (await tokenResponse.json().catch(() => null)) as { access_token?: string; error?: string } | null;
  if (!tokenJson?.access_token) throw new Error(`GitHub sign-in failed: ${tokenJson?.error ?? tokenResponse.status}`);

  const userResponse = await fetcher('https://api.github.com/user', {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${tokenJson.access_token}`,
      'User-Agent': 'code-streak-server',
    },
  });
  const user = (await userResponse.json().catch(() => null)) as { id?: unknown; login?: unknown } | null;
  if (typeof user?.id !== 'number' || typeof user.login !== 'string') throw new Error('GitHub sent no account');
  return { id: user.id, login: user.login };
}

/**
 * The user for a GitHub account, made on the first sign-in. A new user starts
 * with their GitHub login as the GitHub username, which they can change.
 */
export async function userForGitHub(db: D1Database, account: GitHubAccount, timeZone: string): Promise<string> {
  const login = /^[\w.-]{1,40}$/.test(account.login) ? account.login : '';
  const found = await db.prepare('SELECT id FROM users WHERE github_id = ?').bind(account.id).first<{ id: string }>();
  if (found) {
    // Kept up to date, so a renamed GitHub account still proves its GitHub username.
    await db.prepare('UPDATE users SET github_login = ? WHERE id = ?').bind(login, found.id).run();
    return found.id;
  }
  const id = crypto.randomUUID();
  await db
    .prepare('INSERT INTO users (id, github, github_id, github_login, time_zone) VALUES (?, ?, ?, ?, ?)')
    .bind(id, login, account.id, login, timeZone)
    .run();
  return id;
}

/** Makes a session for a user and returns its token. Only the hash is stored. */
export async function createSession(db: D1Database, userId: string, now = Date.now()): Promise<string> {
  const token = randomToken();
  await db
    .prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(await sha256(token), userId, iso(now + SESSION_DAYS * 86_400_000))
    .run();
  return token;
}

/** The user id behind a request's "Authorization: Bearer <token>", or null. */
export async function sessionUser(db: D1Database, request: Request, now = Date.now()): Promise<string | null> {
  const token = request.headers.get('Authorization')?.match(/^Bearer ([\w-]{40,64})$/)?.[1];
  if (!token) return null;
  const row = await db
    .prepare('SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?')
    .bind(await sha256(token), iso(now))
    .first<{ user_id: string }>();
  return row?.user_id ?? null;
}

/** Signs one phone out. */
export async function endSession(db: D1Database, request: Request): Promise<void> {
  const token = request.headers.get('Authorization')?.match(/^Bearer ([\w-]{40,64})$/)?.[1];
  if (token) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
}

/** Where the phone goes back to, with the session token in the fragment (never sent to a server). */
export function returnWithToken(returnTo: string, token: string): string {
  return `${returnTo}#token=${encodeURIComponent(token)}`;
}

export type { User };
