import { formatClock, formatTimeInput } from '../src/ui/time-input';

test.each([
  ['', ''],
  ['1', '1'],
  ['16', '16'],
  ['160', '16:0'],
  ['1600', '16:00'],
  ['16:30', '16:30'],
  ['9', '09'],
  ['930', '09:30'],
  ['123456', '12:34'],
])('formats %p as %p', (input, expected) => {
  expect(formatTimeInput(input)).toBe(expected);
});

test.each([
  ['00:05', '12:05 AM'],
  ['12:00', '12:00 PM'],
  ['23:30', '11:30 PM'],
  ['bad', 'bad'],
])('shows %p as %p', (input, expected) => {
  expect(formatClock(input)).toBe(expected);
});
