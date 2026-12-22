/**
 * Talks to the Code Streak server. The phone signs in with GitHub in the
 * browser and gets a session token back; the token is kept in the phone's
 * secure storage and sent as "Authorization: Bearer <token>".
 */
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';

export type Site = 'lc' | 'cf' | 'gh';
export type Mood = 'green' | 'amber' | 'red' | 'grey' | 'ink';

/** The same day view the server builds from the shared streak rules. */
export interface TodayView {
  day: string;
  state: 'setup' | 'done' | 'rest' | 'repair' | 'comeback' | 'start' | 'urgent' | 'open';
  mood: Mood;
  streak: number;
  best: number;
  counts: Record<Site, number>;
  goals: Record<Site, number>;
  left: string;
  message: { title: string; body: string };
}

/** The signed-in user's settings, as the server sends them. */
export interface Me {
  id: string;
  leetcode: string;
  codeforces: string;
  github: string;
  lcGoal: number;
  cfGoal: number;
  ghGoal: number;
  ghExclude: string;
  timeZone: string;
  reminderTimes: string[];
  /** Weekdays with no goal, 0 Sunday to 6 Saturday. */
  restDays: number[];
  /** The name on boards; '' shows the GitHub (or other) username. */
  boardName: string;
  onGlobal: boolean;
  pushReminders: boolean;
  /** Which usernames are proven to be this person's; needed for the global board. */
  proven: { lc: boolean; cf: boolean; gh: boolean };
  /** The proof under way, if any. */
  proof: Proof | null;
}

export interface Proof {
  site: 'lc' | 'cf';
  /** For LeetCode: the text to put in the profile summary. */
  code: string;
  /** When the code stops working (ISO time). */
  until: string;
}

export type Settings = Omit<Me, 'id' | 'pushReminders' | 'proven' | 'proof'>;

export interface Session {
  /** For example http://192.168.1.20:8787 or https://code-streak.example.workers.dev */
  server: string;
  token: string;
}

/** Thrown when the server no longer knows the session; the app goes back to sign-in. */
export class SignedOut extends Error {}

const KEY = 'session';

/** The server address built into the app, if any (app.json, expo.extra.serverUrl). */
export const BUILT_IN_SERVER: string = (Constants.expoConfig?.extra?.serverUrl as string | undefined) ?? '';

export async function loadSession(): Promise<Session | null> {
  const saved = await SecureStore.getItemAsync(KEY);
  if (!saved) return null;
  try {
    const value = JSON.parse(saved) as Session;
    return value.server && value.token ? value : null;
  } catch {
    return null;
  }
}

export async function saveSession(session: Session): Promise<void> {
  await SecureStore.setItemAsync(KEY, JSON.stringify(session));
}

export async function forgetSession(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY);
}

/** Only plain http(s) addresses, without a trailing slash. */
export function cleanServer(value: string): string | null {
  const trimmed = value.trim().replace(/\/+$/, '');
  return /^https?:\/\/[\w.-]+(:\d+)?$/.test(trimmed) ? trimmed : null;
}

/** The session token from the address the server sends the browser back to. */
export function tokenFrom(url: string): string | null {
  const token = url.match(/#token=([\w-]{40,64})$/)?.[1];
  return token ?? null;
}

/** Where the server sends the browser back to: codestreak://auth, or exp://... in Expo Go. */
export function returnAddress(): string {
  return Linking.createURL('auth');
}

/**
 * Opens GitHub sign-in in the browser. The server sends the browser back to the
 * app with "#token=..." at the end. Returns null if the person closed the page.
 */
export async function signIn(server: string): Promise<Session | null> {
  const back = returnAddress();
  const start = `${server}/auth/github/start?return_to=${encodeURIComponent(back)}`;
  // On some Android phones the browser reports "closed" although the app was opened
  // with the token, so the app also listens for that address itself.
  let opened: string | null = null;
  const sub = Linking.addEventListener('url', ({ url }) => {
    if (url.startsWith(back)) opened = url;
  });
  try {
    const result = await WebBrowser.openAuthSessionAsync(start, back);
    let url = result.type === 'success' ? result.url : opened;
    if (!url) {
      await new Promise((done) => setTimeout(done, 1500));
      url = opened;
    }
    if (!url) return null;
    const token = tokenFrom(url);
    if (!token) throw new Error('Sign-in did not finish. Try again.');
    return { server, token };
  } finally {
    sub.remove();
  }
}

async function call(session: Session, path: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(`${session.server}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${session.token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const answer = (await response.json().catch(() => ({}))) as { error?: string; problems?: string[] };
    if (response.status === 401) throw new SignedOut('Please sign in again.');
    if (!response.ok) {
      throw new Error(answer.problems?.join('\n') || answer.error || `The server answered ${response.status}.`);
    }
    return answer;
  } catch (error) {
    if ((error as Error).name === 'AbortError' || error instanceof TypeError) {
      throw new Error('Could not reach the server. Check the internet connection and try again.');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export const getMe = (session: Session) => call(session, '/me', 'GET') as Promise<Me>;

/** Saves only the settings given; the server keeps the rest. */
export const saveMe = (session: Session, changes: Partial<Settings>) => call(session, '/me', 'PUT', changes) as Promise<Me>;

/** Today's state, streak and message. `variant` changes the wording. */
export const fetchToday = (session: Session, variant = 0) =>
  call(session, `/me/view?variant=${variant}`, 'GET') as Promise<TodayView>;

/** Asks the server to check the three sites now, and returns the new day view. */
export const checkNow = (session: Session, variant = 0) =>
  call(session, `/me/check?variant=${variant}`, 'POST') as Promise<TodayView>;

/** Starts proving the LeetCode or Codeforces username; returns the code to use. */
export const startProof = (session: Session, site: Proof['site']) =>
  call(session, '/me/proof', 'POST', { site }) as Promise<{ proof: Proof }>;

/** Asks the server to look for the proof on the site. */
export const checkProof = (session: Session) =>
  call(session, '/me/proof/check', 'POST') as Promise<{ proven: boolean; problem?: string; user: Me }>;

/** Gives the server this phone's push address, or '' to stop reminders. */
export const setPushAddress = (session: Session, token: string) =>
  call(session, '/me/push', 'PUT', { token }) as Promise<{ pushReminders: boolean }>;

export async function signOut(session: Session): Promise<void> {
  // Forget the session on the phone even if the server cannot be reached.
  await call(session, '/me/signout', 'POST').catch(() => undefined);
  await forgetSession();
}

/** Deletes the account and everything stored with it on the server. */
export async function deleteAccount(session: Session): Promise<void> {
  await call(session, '/me', 'DELETE');
  await forgetSession();
}

export type Board = 'week' | 'today';

export interface Group {
  id: string;
  name: string;
  code: string;
  /** True for the person who made the group (or took it over). */
  owner: boolean;
  members: number;
}

export interface BoardRow {
  /** Means something only on this board; used to remove a member. */
  id: string;
  name: string;
  you: boolean;
  place: number;
  activeDays: number;
  total: number;
  lc: number | null;
  cf: number | null;
  gh: number | null;
  done: boolean;
}

export interface BoardAnswer {
  board: Board;
  rows: BoardRow[];
  /** One encouraging line about your place. */
  line: string;
}

export const listGroups = async (session: Session) => ((await call(session, '/me/groups', 'GET')) as { groups: Group[] }).groups;
export const createGroup = (session: Session, name: string) => call(session, '/me/groups', 'POST', { name }) as Promise<Group>;
export const joinGroup = (session: Session, code: string) => call(session, '/me/groups/join', 'POST', { code }) as Promise<Group>;
export const groupBoard = (session: Session, id: string, board: Board) =>
  call(session, `/me/groups/${id}?board=${board}`, 'GET') as Promise<BoardAnswer & { group: Group }>;
export const leaveGroup = (session: Session, id: string) => call(session, `/me/groups/${id}`, 'DELETE');
export const newInviteCode = (session: Session, id: string) => call(session, `/me/groups/${id}/code`, 'POST') as Promise<Group>;
export const removeMember = (session: Session, id: string, rowId: string) =>
  call(session, `/me/groups/${id}/members/${rowId}`, 'DELETE');
export const globalBoard = (session: Session, board: Board) =>
  call(session, `/me/global?board=${board}`, 'GET') as Promise<BoardAnswer & { onBoard: boolean; needsProof?: boolean }>;

/** The phone's time zone, like "Africa/Addis_Ababa", or '' if unknown. */
export function phoneTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  } catch {
    return '';
  }
}

/** "HH:MM" with a 24-hour clock, or null. "8:30" becomes "08:30". */
export function readTime(value: string): string | null {
  const match = value.trim().match(/^(\d{1,2})[:.](\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, '0')}:${match[2]}`;
}
