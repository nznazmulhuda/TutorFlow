import { formatClock, formatTimeInput, splitClock, to24Hour } from '../src/ui/time-input';

test.each([
  ['', ''],
  ['1', '1'],
  ['10', '10'],
  ['4', '04'],
  ['430', '04:30'],
  ['13', '01:3'],
  ['130', '01:30'],
  ['1230', '12:30'],
  ['09:00', '09:00'],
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

test.each([
  ['12:00', 'AM', '00:00'],
  ['12:15', 'PM', '12:15'],
  ['04:30', 'PM', '16:30'],
  ['09:00', 'AM', '09:00'],
  ['4:3', 'PM', ''],
  ['13:00', 'PM', ''],
] as const)('stores %p %s as %p', (text, period, expected) => {
  expect(to24Hour(text, period)).toBe(expected);
});

test('reads a stored time back into the 12-hour entry', () => {
  expect(splitClock('16:05')).toEqual({ text: '04:05', period: 'PM' });
  expect(splitClock('')).toEqual({ text: '', period: 'PM' });
});
