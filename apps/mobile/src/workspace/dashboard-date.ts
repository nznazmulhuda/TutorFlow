export function formatDashboardDate(date: Date, timezone: string) {
  try {
    return new Intl.DateTimeFormat('en-BD', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: timezone,
    }).format(date);
  } catch {
    // An older device may not support every locale/time-zone option. Do not
    // display a device-local date as the tutor's configured date.
    return '';
  }
}
