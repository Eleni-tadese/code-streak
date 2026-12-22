/** Which reminders to schedule on the phone. No phone code here, so it can be tested anywhere. */
import type { Me, TodayView } from './api';

export const ID_PREFIX = 'code-streak-reminder-';
const DAYS_AHEAD = 7;

const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const SITE_WORDS = { lc: 'LeetCode', cf: 'Codeforces', gh: 'GitHub' } as const;

/** "2 LeetCode, 1 Codeforces and 3 GitHub": the daily goal in words. */
function goalWords(me: Pick<Me, 'leetcode' | 'codeforces' | 'github' | 'lcGoal' | 'cfGoal' | 'ghGoal'>): string {
  const parts = [
    me.leetcode ? `${me.lcGoal} ${SITE_WORDS.lc}` : '',
    me.codeforces ? `${me.cfGoal} ${SITE_WORDS.cf}` : '',
    me.github ? `${me.ghGoal} ${SITE_WORDS.gh}` : '',
  ].filter(Boolean);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : (parts[0] ?? '');
}

/** "Remind me every 2 hours from 09:00 until 22:00": kept on the phone only. */
export interface Repeat {
  every: number;
  from: string;
  until: string;
}

export const REPEAT_CHOICES = [1, 2, 3] as const;

const minutesOf = (time: string) => {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
};
const timeOf = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

/** The times a repeat gives: from, then every few hours, up to and including until. */
export function repeatTimes(repeat: Repeat | null): string[] {
  if (!repeat || !REPEAT_CHOICES.includes(repeat.every as 1)) return [];
  const start = minutesOf(repeat.from);
  const end = minutesOf(repeat.until);
  const times: string[] = [];
  for (let at = start; at <= end; at += repeat.every * 60) times.push(timeOf(at));
  return times;
}

export interface PlannedReminder {
  id: string;
  at: Date;
  title: string;
  body: string;
}

/**
 * The reminders for the next 7 days, at the saved times and the repeat's times. Today's use the latest message from the server,
 * and are left out once today needs nothing (goal met, rest day). Later days use the
 * goal, and skip rest days.
 */
export function planReminders(
  me: Pick<Me, 'reminderTimes' | 'restDays' | 'leetcode' | 'codeforces' | 'github' | 'lcGoal' | 'cfGoal' | 'ghGoal'>,
  today: Pick<TodayView, 'state' | 'message'> | null,
  now = new Date(),
  repeat: Repeat | null = null,
): PlannedReminder[] {
  const planned: PlannedReminder[] = [];
  const times = [...new Set([...me.reminderTimes, ...repeatTimes(repeat)])].sort();
  const goal = goalWords(me);
  if (!goal) return planned;
  for (let ahead = 0; ahead < DAYS_AHEAD; ahead++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead);
    if (ahead === 0 && today && ['done', 'rest', 'setup'].includes(today.state)) continue;
    if (ahead > 0 && me.restDays.includes(date.getDay())) continue;
    for (const time of times) {
      const [hour, minute] = time.split(':').map(Number);
      const at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute);
      if (at <= now) continue;
      const message =
        ahead === 0 && today ? today.message : { title: 'Time to practise', body: `Today's goal: ${goal}.` };
      planned.push({ id: `${ID_PREFIX}${dayKey(date)}-${time}`, at, ...message });
    }
  }
  return planned;
}

