import { readPendingChanges } from '../src/sync/pending-changes';

test('sign-out detects a pending change in any of the six stores without altering it', async () => {
  for (let pending = 0; pending < 6; pending += 1) {
    const rows = Array.from({ length: 6 }, (_, index) => ({ pending: index === pending }));
    const probes = rows.map((row) => () => Promise.resolve(row.pending));
    expect(await readPendingChanges(probes)).toBe('pending');
    expect(rows.filter((row) => row.pending)).toHaveLength(1);
  }
});

test('sign-out only reports no pending changes if every local store answered', async () => {
  const clear = async () => false;
  const fails = async () => {
    throw new Error('Fixture storage unavailable');
  };
  expect(await readPendingChanges([clear, clear, clear, clear, clear, clear])).toBe('clear');
  expect(await readPendingChanges([clear, fails])).toBe('unknown');
  expect(await readPendingChanges([clear, fails, async () => true])).toBe('pending');
  expect(await readPendingChanges([])).toBe('unknown');
});

test('a stalled store does not trap a user in the sign-out flow', async () => {
  const stalled = () => new Promise<boolean>(() => {});
  expect(await readPendingChanges([stalled, async () => true], 30)).toBe('pending');
  expect(await readPendingChanges([stalled], 10)).toBe('unknown');
});
