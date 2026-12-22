import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { DEFAULT_SETTINGS } from './core';
import { makeBackup, readBackup, restoreBackup } from './backup';

beforeEach(() => fakeBrowser.reset());

describe('backup', () => {
  it('saves and restores settings and goal-met days', async () => {
    const settings = { ...DEFAULT_SETTINGS, leetcode: 'me', lcGoal: 3, ghExclude: 'solutions' };
    await fakeBrowser.storage.local.set({
      settings,
      history: { '2026-12-08': true, '2026-12-09': true },
    });

    const text = JSON.stringify(await makeBackup());
    fakeBrowser.reset();
    await restoreBackup(readBackup(text));

    const stored = await fakeBrowser.storage.local.get(['settings', 'history']);
    expect(stored.settings).toEqual(settings);
    expect(stored.history).toEqual({ '2026-12-08': true, '2026-12-09': true });
  });

  it('adds goal-met days to the ones already here', async () => {
    await fakeBrowser.storage.local.set({ history: { '2026-12-10': true } });
    await restoreBackup(
      readBackup(JSON.stringify({ app: 'code-streak', version: 1, history: { '2026-12-09': true } })),
    );
    const stored = await fakeBrowser.storage.local.get('history');
    expect(stored.history).toEqual({ '2026-12-09': true, '2026-12-10': true });
  });

  it('refuses a file that is not a backup', () => {
    expect(() => readBackup('not json')).toThrow(/not a Code Streak backup/);
    expect(() => readBackup('{"app":"other"}')).toThrow(/not a Code Streak backup/);
    expect(() => readBackup('[]')).toThrow(/not a Code Streak backup/);
    expect(() => readBackup('{"app":"code-streak","version":2}')).toThrow(/newer/);
  });

  it('drops values that do not belong in an edited file', () => {
    const backup = readBackup(
      JSON.stringify({
        app: 'code-streak',
        version: 1,
        settings: { leetcode: 'bad name<script>', github: 'ok-name', lcGoal: 999, remindMinutes: 1 },
        history: { '2026-12-01': true, 'not-a-day': true, '2026-12-02': 'yes' },
        friends: [
          { name: 'No usernames' },
          { name: '  Ana ', github: 'ana' },
          'nonsense',
        ],
      }),
    );
    expect(backup.settings.leetcode).toBe('');
    expect(backup.settings.github).toBe('ok-name');
    expect(backup.settings.lcGoal).toBe(20);
    expect(backup.settings.remindMinutes).toBe(5);
    expect(backup.history).toEqual({ '2026-12-01': true });
    // Friends from backups made before the Friends list was removed are skipped.
    expect(backup).not.toHaveProperty('friends');
  });
});
