/**
 * Group boards and the global board from the Code Streak server, for the
 * dashboard. Used only while the user is signed in (see lib/account.ts).
 */
import { browser } from 'wxt/browser';
import { call, loadAccount, originPattern, SignedOut, type Account } from './account';
import type { Board } from './board';

export interface Group {
  id: string;
  name: string;
  code: string;
  owner: boolean;
  members: number;
}

export interface ServerRow {
  /** Means something only on this board. */
  id: string;
  name: string;
  you: boolean;
  place: number;
  total: number;
  activeDays: number;
  week?: boolean[];
  lc: number | null;
  cf: number | null;
  gh: number | null;
  done: boolean;
}

export interface ServerBoard {
  board: Board;
  rows: ServerRow[];
  line: string;
  onBoard?: boolean;
}

export interface BoardSettings {
  boardName: string;
  onGlobal: boolean;
  /** What the board shows when no board name is set. */
  username: string;
}

/** Runs a server call; a session the server no longer knows signs the extension out. */
async function withAccount<T>(work: (account: Account) => Promise<T>): Promise<T> {
  const account = await loadAccount();
  if (!account) throw new SignedOut('Sign in first.');
  try {
    return await work(account);
  } catch (error) {
    if (error instanceof SignedOut) {
      await browser.storage.local.remove('account');
      await browser.permissions.remove({ permissions: ['identity'], origins: [originPattern(account.server)] }).catch(() => false);
    }
    throw error;
  }
}

export const listGroups = () =>
  withAccount(async (a) => ((await call(a, '/me/groups', 'GET')) as { groups: Group[] }).groups);

export const groupBoard = (id: string, board: Board) =>
  withAccount((a) => call(a, `/me/groups/${encodeURIComponent(id)}?board=${board}`, 'GET') as Promise<ServerBoard>);

export const globalBoard = (board: Board) =>
  withAccount((a) => call(a, `/me/global?board=${board}`, 'GET') as Promise<ServerBoard>);

export const createGroup = (name: string) => withAccount((a) => call(a, '/me/groups', 'POST', { name }) as Promise<Group>);

export const joinGroup = (code: string) => withAccount((a) => call(a, '/me/groups/join', 'POST', { code }) as Promise<Group>);

export const leaveGroup = (id: string) => withAccount((a) => call(a, `/me/groups/${encodeURIComponent(id)}`, 'DELETE'));

export const boardSettings = () =>
  withAccount(async (a) => {
    const me = (await call(a, '/me', 'GET')) as { boardName: string; onGlobal: boolean; github: string; leetcode: string; codeforces: string };
    return { boardName: me.boardName, onGlobal: me.onGlobal, username: me.github || me.leetcode || me.codeforces } as BoardSettings;
  });

export const saveBoardSettings = (boardName: string, onGlobal: boolean) =>
  withAccount((a) => call(a, '/me', 'PUT', { boardName, onGlobal }));

/** "ABCDE-FGH23": easier to read aloud and type. */
export function showCode(code: string): string {
  return code.length === 10 ? `${code.slice(0, 5)}-${code.slice(5)}` : code;
}
