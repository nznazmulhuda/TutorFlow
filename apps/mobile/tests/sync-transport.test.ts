import {
  atomicPushBody,
  createSyncTransport,
  retryDelay,
  SyncRequestError,
} from '../src/sync/transport';

const changes = {
  students: { created: [], updated: [], deleted: [] },
  guardians: { created: [], updated: [], deleted: [] },
  student_guardians: { created: [], updated: [], deleted: [] },
};
const origin = 'https://fixture.example';

test('refreshes one expired bearer and refuses a decreasing checkpoint', async () => {
  const request = jest
    .fn()
    .mockResolvedValueOnce({ ok: false, status: 401 })
    .mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ timestamp: 3, changes }),
    });
  const getToken = jest.fn().mockResolvedValueOnce('old').mockResolvedValueOnce('fresh');
  const transport = createSyncTransport(origin, getToken, new AbortController().signal, request)!;
  await expect(
    transport.pullChanges({ lastPulledAt: 4, schemaVersion: 2, migration: null }),
  ).rejects.toMatchObject({ status: 422 });
  expect(getToken.mock.calls).toEqual([[false], [true]]);
  expect(request).toHaveBeenLastCalledWith(
    expect.stringContaining('/api/v1/sync/pull?'),
    expect.objectContaining({
      headers: { Authorization: 'Bearer fresh' },
      redirect: 'error',
      credentials: 'omit',
    }),
  );
});

test('bounds retries and does not retry authorization or malformed-input errors', () => {
  expect(retryDelay(1, new SyncRequestError(409, 'conflict'), () => 0.5)).toBe(1500);
  expect(retryDelay(3, new Error('network'), () => 0.5)).toBe(6000);
  expect(retryDelay(4, new Error('network'))).toBeNull();
  expect(retryDelay(1, new SyncRequestError(403, 'forbidden'))).toBeNull();
});

test('aborts a native-compatible sync before requesting a token', async () => {
  const abort = new AbortController();
  abort.abort();
  const token = jest.fn();
  const request = jest.fn();
  const sync = createSyncTransport(origin, token, abort.signal, request)!;
  await expect(
    sync.pullChanges({ lastPulledAt: undefined, schemaVersion: 2, migration: null }),
  ).rejects.toMatchObject({ name: 'AbortError' });
  expect(token).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});

test('aggregate upload preflight measures serialized UTF-8 rather than string length', () => {
  const allowed = { notes: 'বাংলা 📚' };
  expect(atomicPushBody(allowed)).toBe(JSON.stringify(allowed));
  const overByteLimit = { notes: '📚'.repeat(1048576) };
  expect(JSON.stringify(overByteLimit).length).toBeLessThan(4 * 1024 * 1024);
  expect(() => atomicPushBody(overByteLimit)).toThrow('Sync batch exceeds the byte limit');
});
