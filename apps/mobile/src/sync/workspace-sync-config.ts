// Expo substitutes these exact environment references during bundling.
export const baseEnabled = process.env.EXPO_PUBLIC_TUTORFLOW_SYNC_ENABLED === '1';
export const academicEnabled =
  baseEnabled && process.env.EXPO_PUBLIC_TUTORFLOW_ACADEMIC_SYNC_ENABLED === '1';
export const schedulingEnabled =
  baseEnabled && process.env.EXPO_PUBLIC_TUTORFLOW_SCHEDULING_SYNC_ENABLED === '1';
export const billingEnabled =
  schedulingEnabled && process.env.EXPO_PUBLIC_TUTORFLOW_BILLING_SYNC_ENABLED === '1';
export const origin = process.env.EXPO_PUBLIC_TUTORFLOW_API_ORIGIN;
