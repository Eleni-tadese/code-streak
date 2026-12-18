import { describe, expect, it } from 'vitest';
import { message, situation, wordings } from './messages';
import {
  addDays,
  currentStreak,
  dayState,
  earn,
  emptyBook,
  plan,
  repairLeft,
  repairMet,
  repairable,
  settle,
  streakEnding,
  weekday,
  type StreakBook,
} from './streak';

/** A history with the goal met on each given day. */
const met = (...days: string[]) => Object.fromEntries(days.map((day) => [day, true]));

/** Every day from `from` to `to`, inclusive. */
function range(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

// Monday 14 December 2026.
const TODAY = '2026-12-14';

describe('dates', () => {
  it('moves across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('knows the weekday', () => {
    expect(weekday(TODAY)).toBe(1);
    expect(weekday('2026-12-13')).toBe(0);
  });
});

describe('streak', () => {
  it('counts met days and stops at a missed one', () => {
    expect(streakEnding('2026-12-13', met('2026-12-13', '2026-12-12', '2026-12-10'), {})).toBe(2);
  });

  it('is bridged by kept days, which do not count themselves', () => {
    const history = met('2026-12-13', '2026-12-11', '2026-12-10');
    expect(streakEnding('2026-12-13', history, { '2026-12-12': 'freeze' })).toBe(3);
  });

  it('stays alive from yesterday until today is done', () => {
    const history = met('2026-12-13', '2026-12-12');
    expect(currentStreak(TODAY, history, {})).toBe(2);
    expect(currentStreak(TODAY, { ...history, [TODAY]: true }, {})).toBe(3);
  });
});

describe('settle', () => {
  const restSundays = [0];

  it('starts from yesterday on the first check and never rewrites the past', () => {
    const book = settle(emptyBook(), {}, restSundays, TODAY);
    expect(book.settledUntil).toBe('2026-12-13');
    expect(book.kept).toEqual({});
  });

  it('keeps a missed rest day', () => {
    const start = { ...emptyBook(), settledUntil: '2026-12-12' };
    const book = settle(start, met('2026-12-12'), restSundays, TODAY);
    expect(book.kept).toEqual({ '2026-12-13': 'rest' });
  });

  it('uses a freeze for a missed day while a streak is alive', () => {
    const start = { ...emptyBook(), settledUntil: '2026-12-12', freezes: 2 };
    const book = settle(start, met('2026-12-12', '2026-12-11'), [], TODAY);
    expect(book.kept).toEqual({ '2026-12-13': 'freeze' });
    expect(book.freezes).toBe(1);
    expect(currentStreak(TODAY, met('2026-12-12', '2026-12-11'), book.kept)).toBe(2);
  });

  it('does not spend a freeze when there is no streak to protect', () => {
    const start = { ...emptyBook(), settledUntil: '2026-12-12', freezes: 1 };
    const book = settle(start, {}, [], TODAY);
    expect(book.freezes).toBe(1);
    expect(book.kept).toEqual({});
  });

  it('covers two missed days with two freezes, and no more', () => {
    const start = { ...emptyBook(), settledUntil: '2026-12-10', freezes: 2 };
    const book = settle(start, met('2026-12-10'), [], TODAY);
    expect(book.kept).toEqual({ '2026-12-11': 'freeze', '2026-12-12': 'freeze' });
    expect(book.freezes).toBe(0);
    expect(currentStreak(TODAY, met('2026-12-10'), book.kept)).toBe(0);
  });
});

describe('earn', () => {
  it('earns one freeze per full week, up to two', () => {
    let book: StreakBook = emptyBook();
    book = earn(book, 6);
    expect(book.freezes).toBe(0);
    book = earn(book, 7);
    expect(book.freezes).toBe(1);
    book = earn(book, 7);
    expect(book.freezes).toBe(1);
    book = earn(book, 14);
    book = earn(book, 21);
    expect(book.freezes).toBe(2);
    expect(book.best).toBe(21);
  });

  it('starts earning again after a streak breaks', () => {
    let book: StreakBook = { ...emptyBook(), earnedAt: 14, best: 14 };
    book = earn(book, 0);
    expect(book.earnedAt).toBe(0);
    book = earn(book, 7);
    expect(book.freezes).toBe(1);
    expect(book.best).toBe(14);
  });
});

describe('repair', () => {
  const history = met('2026-12-12', '2026-12-11');

  it('is possible the day after a miss, while the streak before it was alive', () => {
    expect(repairable(TODAY, history, {})).toBe(true);
    expect(repairable(TODAY, met('2026-12-13'), {})).toBe(false);
    expect(repairable(TODAY, {}, {})).toBe(false);
  });

  it('needs twice the goal on every site with a goal', () => {
    const goals = { lc: 2, cf: 1, gh: 0 };
    expect(repairMet({ lc: 4, cf: 1, gh: 0 }, goals)).toBe(false);
    expect(repairMet({ lc: 4, cf: 2, gh: 0 }, goals)).toBe(true);
    expect(repairLeft({ lc: 3, cf: 0, gh: 5 }, goals)).toEqual({ lc: 1, cf: 2 });
  });
});

describe('plan and day state', () => {
  const base = { configured: true, done: false, today: TODAY, restDays: [] as number[], hour: 10 };

  it('makes today a comeback day after a break, and keeps it once decided', () => {
    const history = met('2026-12-01');
    const book = plan(emptyBook(), history, TODAY);
    expect(book.comeback).toBe(true);
    // Later the same day the streak is 1, but the plan does not change.
    expect(plan(book, { ...history, [TODAY]: true }, TODAY).comeback).toBe(true);
    expect(dayState({ ...base, history, book })).toBe('comeback');
  });

  it('is not a comeback for someone who never practised', () => {
    const book = plan(emptyBook(), {}, TODAY);
    expect(book.comeback).toBe(false);
    expect(dayState({ ...base, history: {}, book })).toBe('start');
  });

  it('offers repair before anything else', () => {
    const history = met('2026-12-12');
    const book = plan(emptyBook(), history, TODAY);
    expect(book.comeback).toBe(false);
    expect(dayState({ ...base, history, book })).toBe('repair');
  });

  it('becomes urgent late in the day and calm on a rest day', () => {
    const history = met('2026-12-13');
    const book = plan(emptyBook(), history, TODAY);
    expect(dayState({ ...base, history, book })).toBe('open');
    expect(dayState({ ...base, history, book, hour: 22 })).toBe('urgent');
    expect(dayState({ ...base, history, book, restDays: [1] })).toBe('rest');
    expect(dayState({ ...base, history, book, done: true })).toBe('done');
    expect(dayState({ ...base, history, book, configured: false })).toBe('setup');
  });

  it('carries a long streak through a month with weekly rest days', () => {
    const restDays = [0];
    const days = range('2026-11-14', '2026-12-13').filter((day) => weekday(day) !== 0);
    let book: StreakBook = { ...emptyBook(), settledUntil: '2026-11-13' };
    book = settle(book, met(...days), restDays, TODAY);
    expect(currentStreak(TODAY, met(...days), book.kept)).toBe(days.length);
  });
});

describe('messages', () => {
  const values = { streak: 12, best: 20, left: '1 LeetCode', repairLeft: '2 LeetCode' };

  it('fills in the numbers', () => {
    expect(message('urgent', values, 0)).toEqual({
      title: 'Midnight resets 12 days',
      body: '1 LeetCode left. Your streak ends tonight if you stop here.',
    });
    expect(message('done', { ...values, streak: 1 }, 4).body).toBe(
      'That is 1 day in a row. Tomorrow builds on today.',
    );
  });

  it('mixes every voice into each situation and fills every wording', () => {
    const situations = ['morning', 'afternoon', 'evening', 'urgent', 'done', 'milestone', 'repair', 'comeback', 'start', 'rest'] as const;
    for (const where of situations) {
      const all = wordings(where);
      expect(all.length).toBeGreaterThanOrEqual(3);
      for (let i = 0; i < all.length; i++) {
        const { title, body } = message(where, values, i);
        expect(title).not.toMatch(/[{}]/);
        expect(body).not.toMatch(/[{}]/);
      }
    }
  });

  it('changes the words from one reminder to the next', () => {
    expect(message('evening', values, 0)).not.toEqual(message('evening', values, 1));
  });

  it('picks the situation from the state and the hour', () => {
    expect(situation('open', 9, 5)).toBe('morning');
    expect(situation('open', 14, 5)).toBe('afternoon');
    expect(situation('open', 19, 5)).toBe('evening');
    expect(situation('done', 19, 7)).toBe('milestone');
    expect(situation('done', 19, 8)).toBe('done');
    expect(situation('repair', 9, 0)).toBe('repair');
  });
});
