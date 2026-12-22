/**
 * Reminders scheduled on the phone itself, so they come even without internet.
 *
 * The phone schedules one notification per reminder time for the next 7 days.
 * Whenever it learns about today (the app opens, a check, or the background task
 * while online), it schedules them again: today's are left out once the goal is
 * met or it is a rest day. Offline, the last plan stays and still fires.
 */
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import * as TaskManager from 'expo-task-manager';
import { fetchToday, getMe, loadSession, type Session } from './api';
import { ID_PREFIX, planReminders, type PlannedReminder, type Repeat } from './reminderPlan';

const ON_KEY = 'code-streak-local-reminders';
const REPEAT_KEY = 'code-streak-reminder-repeat';
const TASK = 'code-streak-reminder-refresh';
/** Asked of Android; it decides the real timing (at least 15 minutes). */
const REFRESH_MINUTES = 30;

export async function remindersOn(): Promise<boolean> {
  return (await SecureStore.getItemAsync(ON_KEY)) === '1';
}

/** "Remind me every few hours", or null when off. Kept on this phone only. */
export async function getRepeat(): Promise<Repeat | null> {
  try {
    const saved = await SecureStore.getItemAsync(REPEAT_KEY);
    return saved ? (JSON.parse(saved) as Repeat) : null;
  } catch {
    return null;
  }
}

export async function setRepeat(repeat: Repeat | null): Promise<void> {
  if (repeat) await SecureStore.setItemAsync(REPEAT_KEY, JSON.stringify(repeat));
  else await SecureStore.deleteItemAsync(REPEAT_KEY);
}

async function cancelAll(): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => n.identifier.startsWith(ID_PREFIX))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

/** Replaces the scheduled reminders with a new plan. */
export async function schedule(planned: PlannedReminder[]): Promise<void> {
  await cancelAll();
  for (const reminder of planned) {
    await Notifications.scheduleNotificationAsync({
      identifier: reminder.id,
      content: { title: reminder.title, body: reminder.body, sound: 'default' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: reminder.at, channelId: 'reminders' },
    });
  }
}

/**
 * Asks the server about today and schedules the reminders again. Does nothing when
 * reminders are off; keeps the old plan when the server cannot be reached.
 */
export async function refreshReminders(session: Session | null): Promise<void> {
  if (!session || !(await remindersOn())) return;
  try {
    const [me, today, repeat] = await Promise.all([getMe(session), fetchToday(session), getRepeat()]);
    await schedule(planReminders(me, today, new Date(), repeat));
  } catch {
    // Offline or signed out: the reminders already scheduled stay as they are.
  }
}

/** Turns phone reminders on (after permission was given) or off. */
export async function setRemindersOn(on: boolean, session: Session | null): Promise<void> {
  if (on) {
    await SecureStore.setItemAsync(ON_KEY, '1');
    await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: REFRESH_MINUTES }).catch(() => undefined);
    await refreshReminders(session);
  } else {
    await SecureStore.deleteItemAsync(ON_KEY);
    await BackgroundTask.unregisterTaskAsync(TASK).catch(() => undefined);
    await cancelAll();
  }
}

// Runs in the background while the app is closed, when Android allows it.
TaskManager.defineTask(TASK, async () => {
  try {
    await refreshReminders(await loadSession());
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});
