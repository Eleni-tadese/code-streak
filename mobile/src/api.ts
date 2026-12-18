/**
 * Talks to the Code Streak server. During development the server runs on the
 * computer, and the phone reaches it over the same Wi-Fi with a token from
 * server/.dev.vars. Sign-in replaces the token later.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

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

export interface Connection {
  /** For example http://192.168.1.20:8787 */
  server: string;
  userId: string;
  token: string;
}

const KEY = 'connection';

export async function loadConnection(): Promise<Connection | null> {
  const saved = await AsyncStorage.getItem(KEY);
  if (!saved) return null;
  try {
    const value = JSON.parse(saved) as Connection;
    return value.server && value.userId && value.token ? value : null;
  } catch {
    return null;
  }
}

export async function saveConnection(connection: Connection): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(connection));
}

/** Only plain http(s) addresses, without a trailing slash. */
export function cleanServer(value: string): string | null {
  const trimmed = value.trim().replace(/\/+$/, '');
  return /^https?:\/\/[\w.-]+(:\d+)?$/.test(trimmed) ? trimmed : null;
}

async function call(connection: Connection, path: string, method: 'GET' | 'POST'): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(`${connection.server}/users/${encodeURIComponent(connection.userId)}/${path}`, {
      method,
      headers: { Authorization: `Bearer ${connection.token}` },
      signal: controller.signal,
    });
    if (response.status === 403) throw new Error('The server said no. Check the token, and that the server runs with it.');
    if (response.status === 404) throw new Error('No user with this id on the server.');
    if (!response.ok) throw new Error(`The server answered ${response.status}.`);
    return response;
  } catch (error) {
    if ((error as Error).name === 'AbortError' || error instanceof TypeError) {
      throw new Error('Could not reach the server. Is it running, and is the phone on the same Wi-Fi?');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** Today's state, streak and message. `variant` changes the wording. */
export async function fetchToday(connection: Connection, variant = 0): Promise<TodayView> {
  return (await call(connection, `view?variant=${variant}`, 'GET')).json() as Promise<TodayView>;
}

/** Asks the server to check the three sites now, then returns the new day view. */
export async function checkNow(connection: Connection, variant = 0): Promise<TodayView> {
  await call(connection, 'check', 'POST');
  return fetchToday(connection, variant);
}
