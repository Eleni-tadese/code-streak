/**
 * Phone reminders. The server decides when to remind (the user's reminder
 * times, only while the goal is open) and sends them through Expo's push
 * service; the phone only gives the server its push address.
 */
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

// A reminder that arrives while the app is open still shows at the top.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export type PushResult = { token: string } | { problem: string };

/** Why reminders cannot work here, or '' if they can. */
export function pushUnavailable(): string {
  if (!Device.isDevice) return 'Reminders need a real phone, not an emulator.';
  if (Platform.OS === 'android' && Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return 'Reminders do not work in Expo Go on Android. Install the Code Streak app build to get them.';
  }
  if (!projectId()) return 'This build has no Expo project id yet, so reminders are off.';
  return '';
}

function projectId(): string | undefined {
  return (Constants.expoConfig?.extra?.eas?.projectId as string | undefined) ?? Constants.easConfig?.projectId;
}

/** Asks for permission and returns this phone's push address. */
export async function getPushAddress(): Promise<PushResult> {
  const problem = pushUnavailable();
  if (problem) return { problem };

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('reminders', {
      name: 'Daily reminders',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }

  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return { problem: 'Notifications are turned off for Code Streak in the phone settings.' };

  try {
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId: projectId() });
    return { token: data };
  } catch {
    return { problem: 'Could not get a push address. Check the internet connection and try again.' };
  }
}
