import { readProfileSnapshot } from '../src/workspace/profile-snapshot';

const profile = { displayName: 'Fixture Tutor', timezone: 'Asia/Dhaka', currency: 'BDT' };
const now = 10 * 24 * 60 * 60 * 1000;

test('only accepts an intact, recent last-verified profile snapshot', () => {
  expect(readProfileSnapshot(JSON.stringify({ checkedAt: now - 100, profile }), now)).toEqual(
    profile,
  );
  expect(readProfileSnapshot(JSON.stringify({ checkedAt: now + 10, profile }), now)).toBeNull();
  expect(readProfileSnapshot(JSON.stringify({ checkedAt: 0, profile }), now)).toBeNull();
  expect(readProfileSnapshot(JSON.stringify({ checkedAt: now, profile: {} }), now)).toBeNull();
  expect(readProfileSnapshot('not JSON', now)).toBeNull();
});
