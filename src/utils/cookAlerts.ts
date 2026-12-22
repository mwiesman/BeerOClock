/**
 * Hands the cook's alerts to the phone, which delivers them on time even with
 * the screen locked or the app closed. Nothing goes over the network.
 */
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { colors } from '../theme';
import { CookAlert, STEP_ALERT } from './cook';

const TIMER_CHANNEL = 'cook-timer';
const COLD_ONE_CHANNEL = 'cold-ones';

// With the app open, ring for a finished step. Cold Ones get an in-app message.
Notifications.setNotificationHandler({
  handleNotification: async ({ request }) => {
    const ring = request.identifier === STEP_ALERT;
    return { shouldShowBanner: ring, shouldShowList: ring, shouldPlaySound: ring, shouldSetBadge: false };
  },
});

/** Ask (the first time) to send notifications. Resolves with whether we may. */
export async function enableCookAlerts(): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      // Android 13 won't ask until a channel exists.
      await Notifications.setNotificationChannelAsync(TIMER_CHANNEL, {
        name: 'Cook timer', importance: Notifications.AndroidImportance.MAX, vibrationPattern: [0, 500, 200, 500],
      });
      await Notifications.setNotificationChannelAsync(COLD_ONE_CHANNEL, {
        name: 'Cold One reminders', importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

// Changes run one at a time and only the newest matters, so pausing right after
// starting can never leave a stray alert behind.
let queue: Promise<void> = Promise.resolve();
let newest = 0;

/** Replace every pending alert with these; pass [] to cancel them all. */
export function setCookAlerts(alerts: CookAlert[]): Promise<void> {
  const turn = ++newest;
  queue = queue.then(async () => {
    if (turn !== newest) return;
    await Notifications.cancelAllScheduledNotificationsAsync();
    for (const { id, at, title, body } of alerts) {
      if (turn !== newest) return;
      if (at <= Date.now()) continue;
      await Notifications.scheduleNotificationAsync({
        identifier: id,
        content: { title, body, sound: true, color: colors.amber },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: at,
          channelId: id === STEP_ALERT ? TIMER_CHANNEL : COLD_ONE_CHANNEL,
        },
      });
    }
  }).catch(() => {});
  return queue;
}

/** Tidy away delivered alerts once the app is back on screen. */
export function dismissCookAlerts(): void {
  Notifications.dismissAllNotificationsAsync().catch(() => {});
}
