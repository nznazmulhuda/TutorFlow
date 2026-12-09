import AsyncStorage from '@react-native-async-storage/async-storage';
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { openStudentStore } from '../students/store';

const channel = 'tutorflow-reminders-v1';
const marker = 'tutorflow-local-v1';
const testMarker = 'tutorflow-test-local-v1';
export const reminderTestDelaySeconds = 60;
let tail = Promise.resolve<unknown>(undefined);

function runSerial<T>(action: () => Promise<T>) {
  const work = tail.catch(() => {}).then(action);
  tail = work;
  return work;
}
const key = (owner: string) => 'tutorflow.reminders.enabled.' + owner;
const ownerKey = (owner: string) => digestStringAsync(CryptoDigestAlgorithm.SHA256, owner);

if (Platform.OS === 'android') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

async function readyChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(channel, {
    name: 'TutorFlow reminders',
    importance: Notifications.AndroidImportance.HIGH,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    // Omission selects the OS default; Expo treats a channel string as a filename.
  });
}

export async function remindersEnabled(tutorId: string) {
  return (
    Platform.OS === 'android' && (await AsyncStorage.getItem(key(await ownerKey(tutorId)))) === '1'
  );
}

export function clearLocalReminders(tutorId: string) {
  return runSerial(async () => {
    if (Platform.OS !== 'android') return;
    const owner = await ownerKey(tutorId);
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter(
          (entry) =>
            entry.content.data?.owner === owner &&
            (entry.content.data?.source === marker || entry.content.data?.source === testMarker),
        )
        .map((entry) => Notifications.cancelScheduledNotificationAsync(entry.identifier)),
    );
  });
}

export function scheduleTestReminder(tutorId: string) {
  return runSerial(async () => {
    if (Platform.OS !== 'android' || !(await remindersEnabled(tutorId))) {
      throw new Error('Turn on Android reminders first.');
    }
    await readyChannel();
    if (!(await Notifications.getPermissionsAsync()).granted) {
      throw new Error('Allow TutorFlow notifications in Android settings first.');
    }
    const owner = await ownerKey(tutorId);
    const identifier = 'tutorflow-reminder-test-' + owner;
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    if (scheduled.some((entry) => entry.identifier === identifier)) {
      await Notifications.cancelScheduledNotificationAsync(identifier);
    }
    const at = Date.now() + reminderTestDelaySeconds * 1000;
    await Notifications.scheduleNotificationAsync({
      identifier,
      content: {
        title: 'TutorFlow: Test reminder',
        body: 'Your phone delivered this local test notification.',
        sound: 'default',
        data: { source: testMarker, owner, at },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(at),
        channelId: channel,
      },
    });
    // An accepted request is not proof Android displayed the notification.
    return at;
  });
}

export async function setRemindersEnabled(tutorId: string, enabled: boolean) {
  if (Platform.OS !== 'android') return false;
  if (enabled) {
    await readyChannel();
    const permission = await Notifications.requestPermissionsAsync();
    if (!permission.granted) return false;
  }
  await AsyncStorage.setItem(key(await ownerKey(tutorId)), enabled ? '1' : '0');
  if (!enabled) await clearLocalReminders(tutorId);
  return true;
}

export function refreshLocalReminders(tutorId: string, timezone: string, stillActive = () => true) {
  return runSerial(async () => {
    if (!stillActive() || !(await remindersEnabled(tutorId))) return;
    if (!(await Notifications.getPermissionsAsync()).granted) return;
    await readyChannel();
    const owner = await ownerKey(tutorId);
    const store = await openStudentStore(tutorId);
    const plan = await store.readLocalReminders(Date.now(), timezone);
    if (!stillActive()) return;
    const wanted = new Map(plan.map((entry) => [entry.key, entry]));
    const existing = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of existing) {
      if (!stillActive()) return;
      const data = item.content.data;
      if (data?.source !== marker) continue;
      const next = typeof data.key === 'string' ? wanted.get(data.key) : undefined;
      if (
        data.owner === owner &&
        next &&
        next.at === data.at &&
        next.title === item.content.title &&
        next.body === item.content.body
      ) {
        wanted.delete(next.key);
      } else {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }
    for (const row of wanted.values()) {
      if (!stillActive()) return;
      if (row.at <= Date.now() + 1000) continue;
      await Notifications.scheduleNotificationAsync({
        content: {
          title: row.title,
          body: row.body,
          sound: 'default',
          data: { source: marker, owner, key: row.key, at: row.at },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(row.at),
          channelId: channel,
        },
      });
    }
  });
}
