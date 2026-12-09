import { SyncRequestError } from '../src/sync/transport';
import { runWorkspaceSync } from '../src/sync/workspace-sync-plan';

test('manual sync sends the tenant parent before enabled schedule and billing domains', async () => {
  const order: string[] = [];
  const append = (scope: string) => async () => {
    order.push(scope);
  };
  const result = await runWorkspaceSync(
    {
      billing: append('billing'),
      syllabus: append('syllabus'),
      students: append('students'),
      scheduling: append('scheduling'),
      homework: append('homework'),
    },
    new AbortController().signal,
  );
  expect(order).toEqual(['students', 'scheduling', 'billing', 'homework', 'syllabus']);
  expect(result).toEqual({
    students: 'synced',
    scheduling: 'synced',
    billing: 'synced',
    homework: 'synced',
    syllabus: 'synced',
  });
});

test('manual sync preserves dependency blocks and does not skip an independent academic domain', async () => {
  const billing = jest.fn();
  const result = await runWorkspaceSync(
    {
      students: async () => {},
      scheduling: async () => {
        throw new SyncRequestError(409, 'Different fixture record');
      },
      billing,
      homework: async () => {
        throw new SyncRequestError(413, 'Fixture too large');
      },
      syllabus: async () => {},
      exams: async () => {
        throw new SyncRequestError(503, 'Fixture unavailable');
      },
    },
    new AbortController().signal,
  );
  expect(billing).not.toHaveBeenCalled();
  expect(result).toEqual({
    students: 'synced',
    scheduling: 'conflict',
    billing: 'blocked',
    homework: 'large',
    syllabus: 'synced',
    exams: 'unavailable',
  });
});

test('manual sync stops when the user session changes; no downstream work runs', async () => {
  const session = new AbortController();
  const scheduling = jest.fn();
  await expect(
    runWorkspaceSync(
      {
        students: async () => {
          session.abort();
        },
        scheduling,
      },
      session.signal,
    ),
  ).rejects.toMatchObject({ name: 'AbortError' });
  expect(scheduling).not.toHaveBeenCalled();
});
