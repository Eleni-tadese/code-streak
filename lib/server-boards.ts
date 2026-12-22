/**
 * Group boards and the global board from the Code Streak server, for the
 * dashboard. Used only while the user is signed in (see lib/account.ts).
 */
import { browser } from 'wxt/browser';
import { call, loadAccount, SignedOut, type Account } from './account';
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
  /** True when you turned the global board on but have not proven every username yet. */
  needsProof?: boolean;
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
      await browser.permissions.remove({ permissions: ['identity'] }).catch(() => false);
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

/** A proof under way: for LeetCode, `code` goes in the profile summary. */
export interface Proof {
  site: 'lc' | 'cf';
  code: string;
  until: string;
}

/** The saved usernames, which of them are proven, and the proof under way. */
export interface ProofState {
  leetcode: string;
  codeforces: string;
  github: string;
  proven: { lc: boolean; cf: boolean; gh: boolean };
  proof: Proof | null;
}

export const proofState = () => withAccount((a) => call(a, '/me', 'GET') as Promise<ProofState>);

export const startProof = (site: Proof['site']) =>
  withAccount(async (a) => ((await call(a, '/me/proof', 'POST', { site })) as { proof: Proof }).proof);

export const checkProof = () =>
  withAccount((a) => call(a, '/me/proof/check', 'POST') as Promise<{ proven: boolean; problem?: string; user: ProofState }>);

/** "ABCDE-FGH23": easier to read aloud and type. */
export function showCode(code: string): string {
  return code.length === 10 ? `${code.slice(0, 5)}-${code.slice(5)}` : code;
}
