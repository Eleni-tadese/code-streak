/**
 * Leaderboards: groups joined with an invite code, and an opt-in global board.
 * Built only from days the server already saved, so a board never asks the sites.
 * Ranking uses the same rules as the extension's friends panel (lib/board.ts).
 */
import { chaseLine, rankBoard, type Board, type Standing } from '../../lib/board';
import { addDays } from '../../lib/streak';
import { sha256 } from './auth';
import { fullyProven } from './proof';
import { dayIn } from './time';

export const MAX_GROUPS = 10;
export const MAX_MEMBERS = 50;
export const GLOBAL_SIZE = 50;

/** Letters for invite codes: no 0/O or 1/I, so a code read aloud is not mistaken. 32 letters, 10 long. */
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 10;

export function newInviteCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  // 256 is a multiple of 32, so every letter is equally likely.
  return Array.from(bytes, (b) => CODE_LETTERS[b % CODE_LETTERS.length]).join('');
}

/** An invite code as typed: spaces and dashes are ignored, small letters allowed. */
export function readInviteCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.replace(/[\s-]/g, '').toUpperCase();
  return new RegExp(`^[${CODE_LETTERS}]{${CODE_LENGTH}}$`).test(code) ? code : null;
}

/** 1 to 40 characters of letters, digits, spaces and simple punctuation. */
export function readGroupName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(/\s+/g, ' ');
  return /^[\p{L}\p{N} .,'&()_-]{1,40}$/u.test(name) ? name : null;
}

/** A board name: '' (use the username) or 1 to 30 letters, digits, spaces, dots, dashes, underscores. */
export function readBoardName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(/\s+/g, ' ');
  return name === '' || /^[\p{L}\p{N} ._-]{1,30}$/u.test(name) ? name : null;
}

/** What a board shows for a person who has not chosen a board name. */
export function shownName(person: { boardName: string; github: string; leetcode: string; codeforces: string }): string {
  return person.boardName || person.github || person.leetcode || person.codeforces || 'Someone';
}

export interface Group {
  id: string;
  name: string;
  code: string;
  owner: boolean;
  members: number;
}

/** One person on a board. Only what PRIVACY.md lists. */
export interface BoardRow extends Standing {
  place: number;
  /** Days with practice in the last 7, including today. */
  activeDays: number;
  /** Today's counts; null for a site the person does not use. */
  lc: number | null;
  cf: number | null;
  gh: number | null;
  done: boolean;
}

export interface BoardAnswer {
  board: Board;
  rows: BoardRow[];
  line: string;
}

interface PersonRow {
  id: string;
  board_name: string;
  github: string;
  leetcode: string;
  codeforces: string;
  time_zone: string;
  github_login: string;
  lc_proven: string;
  cf_proven: string;
}

interface DayRow {
  user_id: string;
  day: string;
  lc: number;
  cf: number;
  gh: number;
  done: number;
}

/** A short id for a person on one board. It means nothing outside that board. */
export async function rowId(boardId: string, userId: string): Promise<string> {
  return (await sha256(`${boardId}:${userId}`)).slice(0, 16);
}

/**
 * Builds a board from people and their saved days. Each person's "today" and
 * last 7 days are in their own time zone.
 */
export async function buildBoard(
  boardId: string,
  people: PersonRow[],
  days: DayRow[],
  youId: string,
  board: Board,
  now = new Date(),
): Promise<BoardAnswer> {
  const byUser = new Map<string, Map<string, DayRow>>();
  for (const day of days) {
    if (!byUser.has(day.user_id)) byUser.set(day.user_id, new Map());
    byUser.get(day.user_id)!.set(day.day, day);
  }

  const standings = await Promise.all(
    people.map(async (person) => {
      const saved = byUser.get(person.id) ?? new Map<string, DayRow>();
      const today = dayIn(person.time_zone, now);
      const week = Array.from({ length: 7 }, (_, i) => {
        const day = saved.get(addDays(today, i - 6));
        // A met day counts even with no counts: days sent from the extension have none.
        return Boolean(day && (day.done === 1 || day.lc + day.cf + day.gh > 0));
      });
      const t = saved.get(today);
      const count = (username: string, value: number | undefined) => (username ? (value ?? 0) : null);
      const lc = count(person.leetcode, t?.lc);
      const cf = count(person.codeforces, t?.cf);
      const gh = count(person.github, t?.gh);
      return {
        id: await rowId(boardId, person.id),
        name: shownName({
          boardName: person.board_name,
          github: person.github,
          leetcode: person.leetcode,
          codeforces: person.codeforces,
        }),
        you: person.id === youId,
        total: (lc ?? 0) + (cf ?? 0) + (gh ?? 0),
        week,
        activeDays: week.filter(Boolean).length,
        lc,
        cf,
        gh,
        done: t?.done === 1,
      };
    }),
  );

  const rows = rankBoard(standings, board);
  return { board, rows, line: chaseLine(rows, board) };
}

// Every query uses bound parameters (?), never text pasted into SQL.

const IDS_PER_QUERY = 90;

const PERSON_COLUMNS =
  'u.id, u.board_name, u.github, u.leetcode, u.codeforces, u.time_zone, u.github_login, u.lc_proven, u.cf_proven';

/** True when every username this person set is proven to be theirs. */
const proven = (p: PersonRow) =>
  fullyProven({
    leetcode: p.leetcode,
    codeforces: p.codeforces,
    github: p.github,
    lcProven: p.lc_proven,
    cfProven: p.cf_proven,
    githubLogin: p.github_login,
  });

/** Saved days of these people for the last 8 days (one extra for time zones ahead of UTC). */
async function recentDays(db: D1Database, ids: string[], now: Date): Promise<DayRow[]> {
  const since = addDays(now.toISOString().slice(0, 10), -8);
  const days: DayRow[] = [];
  // D1 takes at most 100 values per query, so large boards are read in parts.
  for (let i = 0; i < ids.length; i += IDS_PER_QUERY) {
    const part = ids.slice(i, i + IDS_PER_QUERY);
    const marks = part.map(() => '?').join(', ');
    const { results } = await db
      .prepare(`SELECT user_id, day, lc, cf, gh, done FROM progress WHERE day >= ? AND user_id IN (${marks})`)
      .bind(since, ...part)
      .all<DayRow>();
    days.push(...results);
  }
  return days;
}

export async function listGroups(db: D1Database, userId: string): Promise<Group[]> {
  const { results } = await db
    .prepare(
      `SELECT g.id, g.name, g.code, g.owner_id,
         (SELECT COUNT(*) FROM group_members c WHERE c.group_id = g.id) AS members
       FROM board_groups g JOIN group_members m ON m.group_id = g.id
       WHERE m.user_id = ? ORDER BY m.joined_at`,
    )
    .bind(userId)
    .all<{ id: string; name: string; code: string; owner_id: string; members: number }>();
  return results.map((g) => ({ id: g.id, name: g.name, code: g.code, owner: g.owner_id === userId, members: g.members }));
}

async function groupCount(db: D1Database, userId: string): Promise<number> {
  const row = await db.prepare('SELECT COUNT(*) AS n FROM group_members WHERE user_id = ?').bind(userId).first<{ n: number }>();
  return row?.n ?? 0;
}

export type GroupResult = { group: Group } | { error: string; status: number };

export async function createGroup(db: D1Database, userId: string, name: string): Promise<GroupResult> {
  if ((await groupCount(db, userId)) >= MAX_GROUPS) return { error: `You can be in up to ${MAX_GROUPS} groups`, status: 409 };
  const id = crypto.randomUUID();
  const code = newInviteCode();
  await db.batch([
    db.prepare('INSERT INTO board_groups (id, name, code, owner_id) VALUES (?, ?, ?, ?)').bind(id, name, code, userId),
    db.prepare('INSERT INTO group_members (group_id, user_id) VALUES (?, ?)').bind(id, userId),
  ]);
  return { group: { id, name, code, owner: true, members: 1 } };
}

export async function joinGroup(db: D1Database, userId: string, code: string): Promise<GroupResult> {
  const group = await db.prepare('SELECT id FROM board_groups WHERE code = ?').bind(code).first<{ id: string }>();
  if (!group) return { error: 'No group has this invite code', status: 404 };
  const mine = await listGroups(db, userId);
  const already = mine.find((g) => g.id === group.id);
  if (already) return { group: already };
  if (mine.length >= MAX_GROUPS) return { error: `You can be in up to ${MAX_GROUPS} groups`, status: 409 };
  const size = await db.prepare('SELECT COUNT(*) AS n FROM group_members WHERE group_id = ?').bind(group.id).first<{ n: number }>();
  if ((size?.n ?? 0) >= MAX_MEMBERS) return { error: `This group is full (${MAX_MEMBERS} people)`, status: 409 };
  await db.prepare('INSERT OR IGNORE INTO group_members (group_id, user_id) VALUES (?, ?)').bind(group.id, userId).run();
  return { group: (await listGroups(db, userId)).find((g) => g.id === group.id)! };
}

/** The group, if this user is in it. */
async function memberOf(db: D1Database, userId: string, groupId: string): Promise<Group | null> {
  return (await listGroups(db, userId)).find((g) => g.id === groupId) ?? null;
}

/**
 * Takes a person out of a group. An empty group is deleted; if the owner left,
 * the member who joined first becomes the owner.
 */
async function removeMember(db: D1Database, groupId: string, userId: string): Promise<void> {
  await db.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?').bind(groupId, userId).run();
  const next = await db
    .prepare('SELECT user_id FROM group_members WHERE group_id = ? ORDER BY joined_at LIMIT 1')
    .bind(groupId)
    .first<{ user_id: string }>();
  if (!next) {
    await db.prepare('DELETE FROM board_groups WHERE id = ?').bind(groupId).run();
    return;
  }
  await db.prepare('UPDATE board_groups SET owner_id = ? WHERE id = ? AND owner_id = ?').bind(next.user_id, groupId, userId).run();
}

export async function leaveGroup(db: D1Database, userId: string, groupId: string): Promise<boolean> {
  if (!(await memberOf(db, userId, groupId))) return false;
  await removeMember(db, groupId, userId);
  return true;
}

/** Leaves every group, for account delete. */
export async function leaveAllGroups(db: D1Database, userId: string): Promise<void> {
  for (const group of await listGroups(db, userId)) await removeMember(db, group.id, userId);
}

async function groupPeople(db: D1Database, groupId: string): Promise<PersonRow[]> {
  const { results } = await db
    .prepare(`SELECT ${PERSON_COLUMNS} FROM users u JOIN group_members m ON m.user_id = u.id WHERE m.group_id = ?`)
    .bind(groupId)
    .all<PersonRow>();
  return results;
}

export type GroupBoard = (BoardAnswer & { group: Group }) | null;

export async function groupBoard(db: D1Database, userId: string, groupId: string, board: Board, now = new Date()): Promise<GroupBoard> {
  const group = await memberOf(db, userId, groupId);
  if (!group) return null;
  const people = await groupPeople(db, groupId);
  const days = await recentDays(db, people.map((p) => p.id), now);
  return { group, ...(await buildBoard(groupId, people, days, userId, board, now)) };
}

/** Owner only: takes the person with this board row id out of the group. */
export async function removeFromGroup(db: D1Database, ownerId: string, groupId: string, memberRowId: string): Promise<'removed' | 'not-owner' | 'not-found'> {
  const group = await memberOf(db, ownerId, groupId);
  if (!group?.owner) return 'not-owner';
  for (const person of await groupPeople(db, groupId)) {
    if (person.id !== ownerId && (await rowId(groupId, person.id)) === memberRowId) {
      await removeMember(db, groupId, person.id);
      return 'removed';
    }
  }
  return 'not-found';
}

/** Owner only: a new invite code; the old one stops working. */
export async function replaceCode(db: D1Database, ownerId: string, groupId: string): Promise<Group | null> {
  const group = await memberOf(db, ownerId, groupId);
  if (!group?.owner) return null;
  const code = newInviteCode();
  await db.prepare('UPDATE board_groups SET code = ? WHERE id = ?').bind(code, groupId).run();
  return { ...group, code };
}

/**
 * The global board: only people who turned it on and proved every username they set,
 * best GLOBAL_SIZE this week. Everyone on it is read, then ranked; fine for the size
 * this server is for. `needsProof` is true when you turned it on but are not proven yet.
 */
export async function globalBoard(
  db: D1Database,
  userId: string,
  board: Board,
  now = new Date(),
): Promise<BoardAnswer & { onBoard: boolean; needsProof: boolean }> {
  const { results: everyone } = await db
    .prepare(`SELECT ${PERSON_COLUMNS} FROM users u WHERE u.on_global = 1`)
    .all<PersonRow>();
  const people = everyone.filter(proven);
  const needsProof = everyone.some((p) => p.id === userId && !proven(p));
  const days = await recentDays(db, people.map((p) => p.id), now);
  const answer = await buildBoard('global', people, days, userId, board, now);
  const onBoard = people.some((p) => p.id === userId);
  const top = answer.rows.filter((row) => row.place <= GLOBAL_SIZE);
  // Your own row is shown even below the top, so you always see where you are.
  const you = answer.rows.find((row) => row.you);
  if (you && !top.includes(you)) top.push(you);
  return { board, rows: top, line: answer.line, onBoard, needsProof };
}
