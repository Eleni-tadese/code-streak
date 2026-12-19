/**
 * Phone reminders. At each of the user's reminder times, if today's goal is still
 * open, the server checks the sites again and sends a push notification with the
 * same mixed wordings as the extension. Each reminder is sent once.
 */
import { checkUser, HISTORY_DAYS, listProgress } from './progress';
import { clockIn, dayIn } from './time';
import { todayView, type TodayView } from './today';
import { listPushUsers, setLastReminder, setPushToken, type User } from './users';
import { addDays } from '../../lib/streak';

/** A reminder is still sent this long after its time (the timer runs every 15 minutes). */
export const LATE_MINUTES = 30;

/** At most this many reminders are sent in one timer run, each after a fresh check. */
export const REMINDERS_PER_RUN = 8;

const toMinutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));

/**
 * The reminder due now, as "YYYY-MM-DD HH:MM", or null. Due means: its time has
 * come today, less than LATE_MINUTES ago, and it was not sent yet.
 */
export function dueSlot(user: Pick<User, 'timeZone' | 'reminderTimes' | 'lastReminder'>, now = new Date()): string | null {
  const day = dayIn(user.timeZone, now);
  const clock = toMinutes(clockIn(user.timeZone, now));
  const due = user.reminderTimes
    .filter((time) => toMinutes(time) <= clock && clock - toMinutes(time) < LATE_MINUTES)
    .map((time) => `${day} ${time}`)
    .filter((slot) => slot > user.lastReminder);
  return due.at(-1) ?? null;
}

/** What to send for this day, or null when there is nothing to remind about. */
export function reminderFor(view: TodayView): { title: string; body: string } | null {
  if (view.state === 'done' || view.state === 'rest' || view.state === 'setup') return null;
  return view.message;
}

/**
 * Sends one notification through Expo's push service. "gone" means the phone no
 * longer accepts them (the app was removed), so the address should be forgotten.
 */
export async function sendPush(
  token: string,
  message: { title: string; body: string },
  fetcher: typeof fetch = fetch,
): Promise<'sent' | 'gone' | 'failed'> {
  try {
    const response = await fetcher('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      // channelId: the "Daily reminders" channel the phone app makes on Android.
      body: JSON.stringify({
        to: token,
        title: message.title,
        body: message.body,
        sound: 'default',
        priority: 'high',
        channelId: 'reminders',
      }),
    });
    const json = (await response.json().catch(() => null)) as {
      data?: { status?: string; details?: { error?: string } };
    } | null;
    if (json?.data?.status === 'ok') return 'sent';
    return json?.data?.details?.error === 'DeviceNotRegistered' ? 'gone' : 'failed';
  } catch {
    return 'failed';
  }
}

/** One timer run of reminders. Returns how many were sent. */
export async function remindDueUsers(db: D1Database, fetcher: typeof fetch = fetch, now = new Date()): Promise<number> {
  const due = (await listPushUsers(db)).map((user) => ({ user, slot: dueSlot(user, now) })).filter((d) => d.slot);
  let sent = 0;
  for (const { user, slot } of due.slice(0, REMINDERS_PER_RUN)) {
    // Mark it first, so a failing run never sends the same reminder twice.
    await setLastReminder(db, user.id, slot!);
    try {
      await checkUser(db, user);
      const days = await listProgress(db, user.id, addDays(dayIn(user.timeZone, now), -HISTORY_DAYS));
      const message = reminderFor(todayView(user, days, Number(slot!.slice(11, 13)), now));
      if (!message) continue;
      const result = await sendPush(user.pushToken, message, fetcher);
      if (result === 'sent') sent++;
      if (result === 'gone') await setPushToken(db, user.id, '');
    } catch (error) {
      console.error(`Could not remind user ${user.id}`, error);
    }
  }
  return sent;
}
