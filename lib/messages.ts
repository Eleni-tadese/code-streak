// What Code Streak says, by situation. Each situation has wordings in three
// voices (gentle, direct, tough love), mixed together so the words change from
// day to day and reminder to reminder. Pressure is used while a streak is alive;
// after a miss, every wording offers a way back instead of more guilt.

import { MILESTONES, type DayState } from './streak';

type Voice = 'gentle' | 'direct' | 'tough';

export type Situation =
  | 'morning'
  | 'afternoon'
  | 'evening'
  | 'urgent'
  | 'done'
  | 'milestone'
  | 'repair'
  | 'comeback'
  | 'start'
  | 'rest';

export interface Message {
  title: string;
  body: string;
}

/** Values put into the {placeholders} of a message. */
export interface MessageValues {
  /** Streak length in days. */
  streak: number;
  /** Longest streak so far. */
  best: number;
  /** What is left today, in words: "1 LeetCode and 1 GitHub". */
  left: string;
  /** What is left to repair yesterday, in words. */
  repairLeft: string;
}

type Bank = Record<Situation, Record<Voice, Message[]>>;

const BANK: Bank = {
  morning: {
    gentle: [
      { title: 'A fresh day', body: 'Your {days} streak is safe so far. {left} today keeps it growing.' },
      { title: 'Good morning', body: 'Start small: one problem now makes the rest of the day easier. Left: {left}.' },
    ],
    direct: [
      { title: '{days} and counting', body: 'Today needs {left}. Do it before the day gets busy.' },
      { title: 'Today is open', body: 'Your {days} streak needs {left}. Morning is the easiest time to get it done.' },
    ],
    tough: [
      { title: 'Clock is running', body: '{days} built. {left} today, or you start explaining to yourself tonight.' },
      { title: 'No excuses yet', body: 'The day has barely started. Get {left} out of the way now.' },
    ],
  },
  afternoon: {
    gentle: [
      { title: 'Still plenty of time', body: '{left} left today. Your {days} streak is waiting for you.' },
      { title: 'A good moment', body: 'A short break is enough for one problem. Left today: {left}.' },
    ],
    direct: [
      { title: 'Half the day is gone', body: '{left} still open. Your {days} streak does not keep itself.' },
      { title: '{days} on the line', body: 'Still open: {left}. Finish it before evening.' },
    ],
    tough: [
      { title: 'Half a day, nothing yet?', body: '{left} still open. {days} of work is waiting on you.' },
      { title: 'Busy is not a reason', body: 'You found time for everything else today. Find it for {left}.' },
    ],
  },
  evening: {
    gentle: [
      { title: 'Evening check-in', body: 'One focused hour is enough. {left} keeps your {days} streak alive.' },
      { title: 'Almost there', body: 'You still have the evening. Left today: {left}.' },
    ],
    direct: [
      { title: '{days} on the line', body: 'The evening is the last easy window. {left} left today.' },
      { title: 'Do it now', body: 'Your {days} streak needs {left}. Later turns into never.' },
    ],
    tough: [
      { title: 'Still waiting', body: '{days} of showing up, and today you are close to wasting them. {left} left.' },
      { title: 'Tonight decides it', body: 'Stop scrolling. Open the problem. {left} to go.' },
    ],
  },
  urgent: {
    gentle: [
      { title: 'A few hours left', body: 'Your {days} streak ends at midnight unless you do {left}. You can still make it.' },
      { title: 'Last stretch', body: 'One problem at a time. {left} before midnight keeps {days}.' },
    ],
    direct: [
      { title: 'Midnight resets {days}', body: '{left} left. Your streak ends tonight if you stop here.' },
      { title: '{days} ends tonight', body: 'Unless you do {left} before midnight. Open it now.' },
    ],
    tough: [
      { title: '{days}, gone at midnight', body: 'All that work, lost over {left}. Is that really how today ends?' },
      { title: 'This is the last call', body: 'You will not get these {days} back. {left}. Now.' },
    ],
  },
  done: {
    gentle: [
      { title: 'You showed up today', body: 'Day {streak} is locked in. Rest well.' },
      { title: 'Done for today', body: 'That is {days} in a row. Tomorrow builds on today.' },
      { title: 'Quietly done', body: 'Day {streak} is kept. Small daily steps add up.' },
    ],
    direct: [
      { title: 'Day {streak}, done', body: 'Goal met. See you tomorrow.' },
      { title: 'Locked in', body: '{days} in a row. Same time tomorrow.' },
      { title: 'Goal met', body: 'Day {streak} counted. Nothing left for today.' },
    ],
    tough: [
      { title: 'That is how it is done', body: 'Day {streak}. Now do it again tomorrow.' },
      { title: 'Good. Again tomorrow.', body: '{days} in a row. Consistency is the only thing that counts.' },
      { title: 'One more day banked', body: '{days} in a row. Do not let tomorrow be the day it breaks.' },
    ],
  },
  milestone: {
    gentle: [{ title: '{days} in a row', body: 'A real milestone. Look how far daily practice has carried you.' }],
    direct: [{ title: '{days}. Milestone reached.', body: 'Your best is {best}. Keep going past it.' }],
    tough: [{ title: '{days} done', body: 'Proud for one evening. Tomorrow the count goes on.' }],
  },
  repair: {
    gentle: [
      { title: 'Your {days} can still be saved', body: 'You missed yesterday. Do {repairLeft} more today and your streak comes back.' },
    ],
    direct: [
      { title: 'Yesterday was missed', body: 'Your {days} streak is not gone yet. {repairLeft} more today repairs it. Tomorrow it is too late.' },
    ],
    tough: [
      { title: 'You skipped yesterday', body: 'One chance to save {days}: {repairLeft} more today. Miss it and they are gone.' },
    ],
  },
  comeback: {
    gentle: [{ title: 'Welcome back', body: 'Today is a new start. {left} makes it day one again.' }],
    direct: [{ title: 'Start again today', body: '{left} today starts a new streak. Your best is {best}, and it can be beaten.' }],
    tough: [{ title: 'Back to work', body: 'The break is over. {left} today, and no more breaks after this.' }],
  },
  start: {
    gentle: [{ title: 'Day one starts here', body: 'Today needs {left}. Every streak begins with one day.' }],
    direct: [{ title: 'Start your streak', body: '{left} today makes it day one.' }],
    tough: [{ title: 'Zero days so far', body: 'Change that today: {left}.' }],
  },
  rest: {
    gentle: [{ title: 'Rest day', body: 'No goal today and your streak is safe. Practise if you feel like it.' }],
    direct: [{ title: 'Rest day', body: 'Your streak is safe today. Back to it tomorrow.' }],
    tough: [{ title: 'Rest day', body: 'Recover today. Tomorrow you come back sharp.' }],
  },
};

/** Which situation fits today, from its state and the hour. */
export function situation(state: DayState, hour: number, streak: number): Situation {
  switch (state) {
    case 'done':
      return MILESTONES.includes(streak) ? 'milestone' : 'done';
    case 'repair':
    case 'comeback':
    case 'start':
    case 'rest':
    case 'urgent':
      return state;
    default:
      if (hour < 12) return 'morning';
      if (hour < 18) return 'afternoon';
      return 'evening';
  }
}

function fill(text: string, values: MessageValues): string {
  return text
    .replaceAll('{days}', `${values.streak} day${values.streak === 1 ? '' : 's'}`)
    .replaceAll('{streak}', String(values.streak))
    .replaceAll('{best}', String(values.best))
    .replaceAll('{left}', values.left || 'your goal')
    .replaceAll('{repairLeft}', values.repairLeft || 'double your goal');
}

/** All wordings of a situation, the three voices taking turns. */
export function wordings(where: Situation): Message[] {
  const { gentle, direct, tough } = BANK[where];
  const all: Message[] = [];
  for (let i = 0; i < Math.max(gentle.length, direct.length, tough.length); i++) {
    for (const list of [direct, gentle, tough]) if (list[i]) all.push(list[i]!);
  }
  return all;
}

/**
 * The message for a situation. `variant` picks among the wordings, so repeated
 * reminders do not always say the same thing; the same variant always gives
 * the same message, so a page does not change its words on every redraw.
 */
export function message(where: Situation, values: MessageValues, variant = 0): Message {
  const options = wordings(where);
  const chosen = options[Math.abs(Math.floor(variant)) % options.length]!;
  return { title: fill(chosen.title, values), body: fill(chosen.body, values) };
}
