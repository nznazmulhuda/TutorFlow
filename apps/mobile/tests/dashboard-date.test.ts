import { formatDashboardDate } from '../src/workspace/dashboard-date';

test('the dashboard date follows the configured timezone without dateStyle', () => {
  const formatter = jest.spyOn(Intl, 'DateTimeFormat');
  try {
    const nearMidnight = new Date('2026-12-09T19:30:00Z');
    expect(formatDashboardDate(nearMidnight, 'Asia/Dhaka')).toMatch(
      /Thursday.*10|Thursday.*December.*10/,
    );
    expect(formatter).toHaveBeenCalledWith(
      'en-BD',
      expect.objectContaining({ timeZone: 'Asia/Dhaka', day: 'numeric' }),
    );
    expect(formatter.mock.calls[0][1]).not.toHaveProperty('dateStyle');
  } finally {
    formatter.mockRestore();
  }
});

test('an unsupported timezone formatter does not crash the dashboard header', () => {
  expect(formatDashboardDate(new Date(), 'Invalid/Zone')).toBe('');
});
