import { nextOccurrence } from './recurring';
import { localISO } from './dates';

const notificationId = (ruleId, date) => {
  const text = `${ruleId}:${date}`;
  let hash = 0;
  for (const character of text) hash = (Math.imul(hash, 31) + character.charCodeAt(0)) | 0;
  return hash >>> 1 || 1;
};

export async function remindersAvailable() {
  if (!window.Capacitor?.isNativePlatform?.()) return false;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const [notifications, exact] = await Promise.all([
    LocalNotifications.checkPermissions(),
    LocalNotifications.checkExactNotificationSetting(),
  ]);
  return notifications.display === 'granted' && exact.exact_alarm === 'granted';
}

export async function requestReminderPermission() {
  if (!window.Capacitor?.isNativePlatform?.())
    throw new Error('Device reminders are available in the Android app.');
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const permission = await LocalNotifications.requestPermissions();
  if (permission.display !== 'granted') {
    const error = new Error(
      'Notifications are off. Open Android settings to enable them, then return here.',
    );
    error.code = 'notifications-denied';
    throw error;
  }
  const exact = await LocalNotifications.checkExactNotificationSetting();
  if (exact.exact_alarm !== 'granted') {
    await LocalNotifications.changeExactNotificationSetting();
    throw new Error(
      'Allow alarms and reminders in Android settings, then return here. If the switch is unavailable, Android may restrict settings for apps installed from outside the Play Store.',
    );
  }
}

export function reminderDate(date) {
  const at = new Date(`${date}T09:00:00`);
  at.setDate(at.getDate() - 1);
  return at;
}

export async function syncRecurringReminders(rules) {
  if (!window.Capacitor?.isNativePlatform?.()) return;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  if (!(await remindersAvailable())) return;
  const pending = await LocalNotifications.getPending();
  const old = pending.notifications.filter((item) => item.extra?.kind === 'hisab-recurring');
  if (old.length) await LocalNotifications.cancel({ notifications: old.map(({ id }) => ({ id })) });
  const today = localISO();
  const notifications = rules
    .filter((rule) => rule.active && rule.reminder)
    .flatMap((rule) => {
      const dates = [];
      let cursor = today;
      for (let index = 0; index < 3; index += 1) {
        const date = nextOccurrence(rule, cursor);
        dates.push(date);
        const nextDay = new Date(`${date}T12:00:00`);
        nextDay.setDate(nextDay.getDate() + 1);
        cursor = localISO(nextDay);
      }
      return dates.map((date) => ({
        id: notificationId(rule.id, date),
        title: rule.type === 'income' ? 'Money expected tomorrow' : 'Payment due tomorrow',
        body: `${rule.description} · Rs. ${Number(rule.amount).toLocaleString('en-PK')}`,
        schedule: { at: reminderDate(date), allowWhileIdle: true },
        extra: { kind: 'hisab-recurring', ruleId: rule.id },
      }));
    })
    .filter((item) => item.schedule.at.getTime() > Date.now())
    .slice(0, 60);
  if (notifications.length) await LocalNotifications.schedule({ notifications });
}
