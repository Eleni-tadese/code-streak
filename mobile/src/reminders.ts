/**
 * Notification permission and the Android channel for reminders. The reminders
 * themselves are scheduled on the phone (see localReminders.ts), so they come
 * even without internet.
 */
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

// A reminder that arrives while the app is open still shows at the top.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Asks for permission to show reminders. Returns why not, or '' when allowed. */
export async function allowNotifications(): Promise<string> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('reminders', {
      name: 'Daily reminders',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  return status === 'granted' ? '' : 'Notifications are turned off for Code Streak in the phone settings.';
}
