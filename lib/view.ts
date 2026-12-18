// How today looks everywhere: the toolbar, the dashboard, the popup and reminders.

import {
  SITE_NAMES,
  counts,
  dayKey,
  describeLeft,
  goals,
  isConfigured,
  isDone,
  streak,
  type SiteKey,
  type Snapshot,
} from './core';
import { message, situation, type Message, type MessageValues } from './messages';
import { addDays, dayState, repairLeft, streakEnding, type DayState } from './streak';

/** The colour family of each state. Green only ever means the goal is met. */
export type Mood = 'green' | 'amber' | 'red' | 'grey' | 'ink';

export const MOOD: Record<DayState, Mood> = {
  done: 'green',
  open: 'amber',
  start: 'amber',
  urgent: 'red',
  repair: 'red',
  comeback: 'amber',
  rest: 'grey',
  setup: 'ink',
};

export const MOOD_COLOR: Record<Mood, string> = {
  green: '#2cbb5d',
  amber: '#ffa116',
  red: '#b3261e',
  grey: '#8a8680',
  ink: '#1c1b19',
};

export interface TodayView {
  state: DayState;
  mood: Mood;
  streak: number;
  /** On a repair day: the streak that comes back if today is repaired. */
  atStake: number;
  best: number;
  freezes: number;
  /** Words for what is still needed to repair yesterday, when that is possible. */
  repairLeft: string;
  values: MessageValues;
}

function inWords(left: Record<string, number>): string {
  const parts = Object.entries(left)
    .filter(([, n]) => n > 0)
    .map(([key, n]) => `${n} ${SITE_NAMES[key as SiteKey]}`);
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

export function todayView(snapshot: Snapshot, now = new Date()): TodayView {
  const { settings, progress, history, book } = snapshot;
  const today = dayKey(now);
  const state = dayState({
    configured: isConfigured(settings),
    done: isDone(progress, settings),
    today,
    history,
    book,
    restDays: settings.restDays,
    hour: now.getHours(),
  });
  const days = streak(history, book.kept);
  const repair = state === 'repair' ? inWords(repairLeft(counts(progress), goals(settings))) : '';
  const atStake = state === 'repair' ? streakEnding(addDays(today, -2), history, book.kept) : 0;
  return {
    state,
    mood: MOOD[state],
    streak: days,
    atStake,
    best: Math.max(book.best, days),
    freezes: book.freezes,
    repairLeft: repair,
    values: {
      // Messages on a repair day talk about the streak that can still be saved.
      streak: state === 'repair' ? atStake : days,
      best: Math.max(book.best, days),
      left: describeLeft(progress, settings),
      repairLeft: repair,
    },
  };
}

/**
 * Today's message. `variant` rotates the wording between reminders; the day of the
 * month is added so each day starts with different words.
 */
export function todayMessage(_snapshot: Snapshot, view: TodayView, variant: number, now = new Date()): Message {
  return message(situation(view.state, now.getHours(), view.streak), view.values, variant + now.getDate());
}
