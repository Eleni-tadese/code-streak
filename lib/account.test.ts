import { describe, expect, it } from 'vitest';
import { DEFAULT_SERVER, cleanServer, historyPayload, settingsPayload, tokenFrom } from './account';
import { DEFAULT_SETTINGS } from './core';

describe('sign-in to the server', () => {
  it('accepts plain server addresses only', () => {
    expect(cleanServer(' https://code-streak.example.workers.dev/ ')).toBe('https://code-streak.example.workers.dev');
    expect(cleanServer('http://192.168.1.20:8787')).toBe('http://192.168.1.20:8787');
    expect(cleanServer('https://example.com/path')).toBeNull();
    expect(cleanServer('javascript:alert(1)')).toBeNull();
    expect(cleanServer('example.com')).toBeNull();
  });

  it('fills in a server address that is accepted as it is', () => {
    expect(cleanServer(DEFAULT_SERVER)).toBe(DEFAULT_SERVER);
    expect(DEFAULT_SERVER.startsWith('https://')).toBe(true);
  });

  it('reads the session token from the end of the sign-in address', () => {
    const token = 'a'.repeat(43);
    expect(tokenFrom(`https://abc.chromiumapp.org/#token=${token}`)).toBe(token);
    expect(tokenFrom('https://abc.chromiumapp.org/#token=short')).toBeNull();
    expect(tokenFrom('https://abc.chromiumapp.org/?error=denied')).toBeNull();
  });
});

describe('what is sent', () => {
  it('sends usernames, goals, rest days and time zone, but no reminder or recap settings', () => {
    const sent = settingsPayload({ ...DEFAULT_SETTINGS, leetcode: 'a', restDays: [5] }, 'Africa/Addis_Ababa');
    expect(Object.keys(sent).sort()).toEqual(
      ['cfGoal', 'codeforces', 'ghExclude', 'ghGoal', 'github', 'lcGoal', 'leetcode', 'restDays', 'timeZone'].sort(),
    );
    expect(sent).toMatchObject({ leetcode: 'a', restDays: [5], timeZone: 'Africa/Addis_Ababa' });
  });

  it('sends past goal-met and kept days of the last 400 days, never today', () => {
    const history = { '2026-12-16': true, '2026-12-15': true, '2026-12-13': false, '2025-01-01': true };
    const kept = { '2026-12-14': 'freeze' as const, '2026-12-15': 'rest' as const, '2025-01-02': 'repair' as const };
    expect(historyPayload(history, kept, '2026-12-16')).toEqual({
      done: ['2026-12-15'],
      kept: { '2026-12-14': 'freeze' },
    });
  });
});
