export const remindersEnabled: (tutorId: string) => Promise<boolean> = async () => false;
export const clearLocalReminders: (tutorId: string) => Promise<void> = async () => {};
export const setRemindersEnabled: (
  tutorId: string,
  enabled: boolean,
) => Promise<boolean> = async () => false;
export const refreshLocalReminders: (
  tutorId: string,
  timezone: string,
  stillActive?: () => boolean,
) => Promise<void> = async () => {};

export const reminderTestDelaySeconds = 60;
export const scheduleTestReminder: (tutorId: string) => Promise<number> = async () => {
  throw new Error('Test notifications are available on Android only.');
};
