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
