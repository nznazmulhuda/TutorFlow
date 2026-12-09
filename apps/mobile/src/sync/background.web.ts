export const backgroundSyncSupported = false;
export const getBackgroundSyncEnabled: (tutorId: string) => Promise<boolean> = async () => false;
export const setBackgroundSyncEnabled: (
  tutorId: string,
  enabled: boolean,
) => Promise<void> = async () => {};
