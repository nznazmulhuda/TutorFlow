export type Period = 'AM' | 'PM';

/** Turns digits from a number pad into a 12-hour hh:mm as they are typed. */
export function formatTimeInput(value: string) {
  let digits = value.replace(/\D/g, '');
  // "4" can only mean 04, and "13..." can only mean 1:3x, so the colon lands in place.
  if (digits && (digits[0]! > '1' || Number(digits.slice(0, 2)) > 12)) digits = '0' + digits;
  digits = digits.slice(0, 4);
  return digits.length > 2 ? digits.slice(0, 2) + ':' + digits.slice(2) : digits;
}

/** The stored 24-hour time, or an empty string while the entry is incomplete. */
export function to24Hour(text: string, period: Period) {
  const match = /^(\d{2}):([0-5]\d)$/.exec(text);
  const hour = Number(match?.[1]);
  if (!match || hour < 1 || hour > 12) return '';
  return String((hour % 12) + (period === 'PM' ? 12 : 0)).padStart(2, '0') + ':' + match[2];
}

export function splitClock(time: string): { text: string; period: Period } {
  const [hour, minute] = time.split(':').map(Number);
  if (!time || hour === undefined || minute === undefined || Number.isNaN(hour + minute))
    return { text: '', period: 'PM' };
  return {
    text: String(hour % 12 || 12).padStart(2, '0') + ':' + String(minute).padStart(2, '0'),
    period: hour < 12 ? 'AM' : 'PM',
  };
}

/** "16:00" as "4:00 PM", matching the times shown on Home and in reminders. */
export function formatClock(time: string) {
  const [hour, minute] = time.split(':').map(Number);
  if (hour === undefined || minute === undefined || Number.isNaN(hour + minute)) return time;
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}
