/** Turns digits from a number pad into 24-hour HH:MM as they are typed. */
export function formatTimeInput(value: string) {
  let digits = value.replace(/\D/g, '');
  // "9" can only mean 09, so the colon lands in the right place.
  if (digits && digits[0]! > '2') digits = '0' + digits;
  digits = digits.slice(0, 4);
  return digits.length > 2 ? digits.slice(0, 2) + ':' + digits.slice(2) : digits;
}

/** "16:00" as "4:00 PM", matching the times shown on Home and in reminders. */
export function formatClock(time: string) {
  const [hour, minute] = time.split(':').map(Number);
  if (hour === undefined || minute === undefined || Number.isNaN(hour + minute)) return time;
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}
