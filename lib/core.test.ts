import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  DEFAULT_SETTINGS,
  NO_CONNECTION,
  clampMinutes,
  dayKey,
  describeLeft,
  errorText,
  goals,
  isDone,
  refresh,
  remaining,
  streak,
  type Progress,
  type Settings,
} from './core';
import { validUsername } from './friends';

const settings: Settings = {
  ...DEFAULT_SETTINGS,
  leetcode: 'me',
  codeforces: 'me',
  github: 'me',
  lcGoal: 2,
  cfGoal: 1,
  ghGoal: 1,
};

function progress(lc: number, cf: number, gh: number): Progress {
  const solved = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: String(i), title: `Problem ${i}`, url: '' }));
  return { day: dayKey(), lc: solved(lc), cf: solved(cf), gh, ghRepos: [], checkedAt: 0 };
}

describe('daily goal', () => {
  it('counts what is still open on each site', () => {
    expect(remaining(progress(1, 0, 3), settings)).toEqual({ lc: 1, cf: 1, gh: 0 });
  });

  it('is done only when every site is done', () => {
    expect(isDone(progress(2, 1, 0), settings)).toBe(false);
    expect(isDone(progress(2, 1, 1), settings)).toBe(true);
    expect(isDone(progress(5, 3, 9), settings)).toBe(true);
  });

  it('leaves a site without a username out of the goal', () => {
    const onlyLeetCode = { ...settings, codeforces: '', github: '' };
    expect(goals(onlyLeetCode)).toEqual({ lc: 2, cf: 0, gh: 0 });
    expect(isDone(progress(2, 0, 0), onlyLeetCode)).toBe(true);
  });

  it('is never done before any username is set', () => {
    expect(isDone(progress(0, 0, 0), DEFAULT_SETTINGS)).toBe(false);
  });

  it('describes what is left in words', () => {
    expect(describeLeft(progress(0, 0, 0), settings)).toBe('2 LeetCode, 1 Codeforces and 1 GitHub');
    expect(describeLeft(progress(2, 0, 0), settings)).toBe('1 Codeforces and 1 GitHub');
    expect(describeLeft(progress(2, 1, 0), settings)).toBe('1 GitHub');
    expect(describeLeft(progress(2, 1, 1), settings)).toBe('');
  });
});

describe('streak', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 10, 15, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('counts back from today when today is done', () => {
    expect(streak({ '2026-12-10': true, '2026-12-09': true, '2026-12-08': true })).toBe(3);
  });

  it('is still alive from yesterday while today is open', () => {
    expect(streak({ '2026-12-09': true, '2026-12-08': true })).toBe(2);
  });

  it('stops at the first missed day', () => {
    expect(streak({ '2026-12-10': true, '2026-12-08': true })).toBe(1);
    expect(streak({ '2026-12-08': true })).toBe(0);
  });

  it('runs across a month end', () => {
    vi.setSystemTime(new Date(2026, 11, 1, 9, 0));
    expect(streak({ '2026-12-01': true, '2026-11-30': true, '2026-11-29': true })).toBe(3);
  });
});

describe('small rules', () => {
  it('keeps the reminder gap between 5 and 240 minutes', () => {
    expect(clampMinutes(1)).toBe(5);
    expect(clampMinutes(45.4)).toBe(45);
    expect(clampMinutes(1000)).toBe(240);
    expect(clampMinutes(Number.NaN)).toBe(30);
  });

  it('explains a request that never reached the site', () => {
    expect(errorText(new TypeError('Failed to fetch'))).toBe(NO_CONNECTION);
    expect(errorText(new Error('LeetCode user not found'))).toBe('LeetCode user not found');
  });

  it('accepts only username characters', () => {
    expect(validUsername('Eleni-tadese')).toBe(true);
    expect(validUsername('a.b_c')).toBe(true);
    expect(validUsername('')).toBe(false);
    expect(validUsername('a b')).toBe(false);
    expect(validUsername('../etc')).toBe(false);
  });
});

describe('refresh', () => {
  beforeEach(() => fakeBrowser.reset());
  afterEach(() => vi.unstubAllGlobals());

  it('keeps what it knew and shows a connection error when a site cannot be reached', async () => {
    const known = progress(1, 0, 0);
    await fakeBrowser.storage.local.set({
      settings: { ...DEFAULT_SETTINGS, leetcode: 'me' },
      progress: known,
    });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    const result = await refresh();

    expect(result.progress.lcError).toBe(NO_CONNECTION);
    expect(result.progress.lc).toEqual(known.lc);
    const stored = await fakeBrowser.storage.local.get('progress');
    expect((stored.progress as Progress).lcError).toBe(NO_CONNECTION);
  });

  it('marks the day as met once the goal is reached', async () => {
    await fakeBrowser.storage.local.set({
      settings: { ...DEFAULT_SETTINGS, leetcode: 'me', lcGoal: 1 },
    });
    const now = Math.floor(Date.now() / 1000);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            data: {
              recentAcSubmissionList: [{ title: 'Two Sum', titleSlug: 'two-sum', timestamp: String(now) }],
              matchedUser: { now: { submissionCalendar: '{}' }, before: { submissionCalendar: '{}' } },
            },
          }),
        ),
      ),
    );

    const result = await refresh();

    expect(result.progress.lc.map((p) => p.id)).toEqual(['two-sum']);
    expect(result.history[dayKey()]).toBe(true);
  });
});

describe('friends week', () => {
  it('lists the last 7 days, oldest first, across a month end', async () => {
    const { lastWeek } = await import('./friends');
    expect(lastWeek(new Date(2026, 11, 3, 10))).toEqual([
      '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30',
      '2026-12-01', '2026-12-02', '2026-12-03',
    ]);
  });

  it('marks a day active when any site shows activity', async () => {
    const { activeWeek } = await import('./friends');
    const now = new Date(2026, 11, 10, 10);
    const week = activeWeek([{ '2026-12-04': 2 }, { '2026-12-10': 1, '2026-12-08': 0 }, {}], now);
    expect(week).toEqual([true, false, false, false, false, false, true]);
  });
});
