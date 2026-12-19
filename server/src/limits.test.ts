import { describe, expect, it } from 'vitest';
import { RULES, addressKey, forgetOldCounts, hit, limit, waitText } from './limits';

// Node's own SQLite and file reader. Loaded by name because the server is typed for
// Workers only, and Node's types would hide mistakes in the real server code.
type Sqlite = { exec(sql: string): void; prepare(sql: string): { get(...v: never[]): unknown; run(...v: never[]): unknown; all(...v: never[]): unknown[] } };
const { DatabaseSync } = (await import('node:' + 'sqlite')) as { DatabaseSync: new (path: string) => Sqlite };
const { readFileSync } = (await import('node:' + 'fs')) as { readFileSync: (path: string, encoding: string) => string };

/** Just enough of D1 over Node's own SQLite, to run the real statements and migration. */
function fakeD1(): D1Database {
  const sqlite = new DatabaseSync(':memory:');
  // Tests run from the server folder.
  sqlite.exec(readFileSync('migrations/0005_rate_limits.sql', 'utf8'));
  const statement = (sql: string, values: unknown[] = []) => ({
    bind: (...next: unknown[]) => statement(sql, next),
    first: async () => sqlite.prepare(sql).get(...(values as never[])) ?? null,
    run: async () => sqlite.prepare(sql).run(...(values as never[])),
    all: async () => ({ results: sqlite.prepare(sql).all(...(values as never[])) }),
  });
  return { prepare: (sql: string) => statement(sql) } as unknown as D1Database;
}

const T = Date.UTC(2026, 11, 16, 10, 0, 0); // on a 10-minute boundary

describe('rate limits', () => {
  it('allows up to the limit in a window, then refuses until the next one', async () => {
    const db = fakeD1();
    const rule = { max: 3, seconds: 600 };
    const results = [];
    for (let i = 0; i < 4; i++) results.push((await hit(db, 'k', rule, T + i * 1000)).allowed);
    expect(results).toEqual([true, true, true, false]);
    expect((await hit(db, 'k', rule, T + 60_000)).retryAfter).toBe(540);
    // A new window starts the count again.
    expect((await hit(db, 'k', rule, T + 600_000)).allowed).toBe(true);
  });

  it('keeps rules and people apart', async () => {
    const db = fakeD1();
    for (let i = 0; i < RULES.join.max; i++) await limit(db, 'join', 'user-a', T);
    expect((await limit(db, 'join', 'user-a', T)).allowed).toBe(false);
    expect((await limit(db, 'join', 'user-b', T)).allowed).toBe(true);
    expect((await limit(db, 'push', 'user-a', T)).allowed).toBe(true);
  });

  it('deletes counts once their window has ended', async () => {
    const db = fakeD1();
    await limit(db, 'join', 'a', T); // ends after 10 minutes
    await limit(db, 'createGroup', 'a', T); // ends at the end of the day
    await forgetOldCounts(db, T + 600_000);
    const { results } = await db.prepare('SELECT key FROM rate_limits').all<{ key: string }>();
    expect(results.map((r) => r.key)).toEqual(['createGroup:a']);
  });

  it('never keeps a readable address, and the key changes the hash', async () => {
    const ask = new Request('https://x/', { headers: { 'CF-Connecting-IP': '196.188.1.2' } });
    const one = await addressKey(ask, 'secret-one');
    expect(one).toMatch(/^[0-9a-f]{32}$/);
    expect(one).not.toContain('196');
    expect(await addressKey(ask, 'secret-two')).not.toBe(one);
    expect(await addressKey(ask, 'secret-one')).toBe(one);
  });

  it('says how long to wait in plain words', () => {
    expect(waitText(30)).toBe('a minute');
    expect(waitText(540)).toBe('9 minutes');
    expect(waitText(20_000)).toBe('6 hours');
  });
});
