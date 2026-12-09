import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  invoicesThrough,
  weeklyOccurrences,
  type BillingPlan,
  type BillingWire,
} from '@tutorflow/validation';
import { createBillingSyncRepository } from './billing-repository.ts';
import { createWeeklyScheduleSyncRepository } from './weekly-schedule-repository.ts';
import type { SyncConnection } from './repository.ts';

const pg = new PGlite();
const db = drizzle(pg);
const connection: SyncConnection = {
  transaction: (run) => db.transaction((tx) => run((query) => tx.execute(query))),
};
const repo = createBillingSyncRepository(connection, () => Date.parse('2026-08-01T02:00:00Z'));
const scheduleRepo = createWeeklyScheduleSyncRepository(connection);
const empty = () => ({
  created: [] as BillingWire[],
  updated: [] as BillingWire[],
  deleted: [] as string[],
});
type Collection = keyof ReturnType<typeof batch>['changes'];
function batch(
  lastPulledAt: number,
  changes: Partial<
    Record<
      'local_billing_plans' | 'local_billing_pauses' | 'local_billing_invoices',
      ReturnType<typeof empty>
    >
  > = {},
) {
  return {
    lastPulledAt,
    changes: {
      local_billing_plans: empty(),
      local_billing_pauses: empty(),
      local_billing_invoices: empty(),
      ...changes,
    },
  };
}
const wire = (id: string, student_id: string, body: unknown) => ({
  id,
  student_id,
  snapshot: JSON.stringify(body),
});
const created = (...rows: BillingWire[]) => ({ ...empty(), created: rows });
const month: BillingPlan = {
  versionId: 'monthly',
  kind: 'calendar-month',
  startsOn: '2026-02-01',
  amountMinor: 358051,
  dueAfterDays: 3,
};
async function cursor(tutor = 'owner') {
  return (await repo.pull(tutor, 0)).timestamp;
}

beforeAll(async () => {
  await migrate(db, {
    migrationsFolder: fileURLToPath(new URL('../../drizzle/', import.meta.url)),
  });
  await pg.exec(`
    INSERT INTO users(id, display_name) VALUES ('owner','One'),('other','Two');
    INSERT INTO students(tutor_id,id,full_name) VALUES
      ('owner','s1','Fixture'),('owner','s2','Classes'),('other','other-student','Other student');
  `);
}, 30_000);
afterAll(() => pg.close());

test('canonical invoice is exact and the same retry cannot issue or advance twice', async () => {
  const before = await cursor();
  const plan = wire('plan-row', 's1', month);
  const invoice = invoicesThrough('s1', [month], [], [], '2026-02-28')[0]!;
  const id = 's1:' + invoice.key;
  const valid = wire(id, 's1', invoice);
  await expect(
    repo.push(
      'owner',
      batch(before, {
        local_billing_plans: created(plan),
        local_billing_invoices: created(
          wire(id, 's1', { ...invoice, amountMinor: invoice.amountMinor + 1 }),
        ),
      }),
    ),
  ).rejects.toThrow('BILLING_INVOICE_NOT_DERIVED');
  expect((await repo.pull('owner', before)).changes.local_billing_plans.created).toEqual([]);
  const request = batch(before, {
    local_billing_plans: created(plan),
    local_billing_invoices: created(valid),
  });
  await repo.push('owner', request);
  await repo.push('owner', request);
  const result = await repo.pull('owner', before);
  expect(result.timestamp).toBe(before + 1);
  expect(result.changes.local_billing_invoices.created).toEqual([valid]);
  expect((await repo.pull('other', 0)).changes.local_billing_invoices.created).toEqual([]);
  await expect(
    repo.push(
      'owner',
      batch(result.timestamp, {
        local_billing_plans: created(wire('another-device', 's1', month)),
      }),
    ),
  ).rejects.toThrow('BILLING_DUPLICATE_KEY');
  await expect(
    repo.push(
      'owner',
      batch(result.timestamp, {
        local_billing_invoices: { ...created(), deleted: [id] },
      }),
    ),
  ).rejects.toThrow('SYNC_INPUT_INVALID');
});

test('existing invoices cannot be rewritten by a pause; foreign student rolls back entire push', async () => {
  const before = await cursor();
  const paused = {
    id: 'pause-a',
    studentId: 's1',
    startsOn: '2026-02-27',
    endsOn: '2026-03-02',
    reason: 'Fixture',
  };
  await expect(
    repo.push(
      'owner',
      batch(before, {
        local_billing_pauses: created(wire('pause:s1:pause-a', 's1', paused)),
      }),
    ),
  ).rejects.toThrow('BILLING_PAUSE_CONFLICT');
  const safe = { ...paused, id: 'safe', startsOn: '2026-04-01', endsOn: '2026-04-30' };
  await expect(
    repo.push(
      'owner',
      batch(before, {
        local_billing_plans: created(wire('cross-tenant', 'other-student', month)),
        local_billing_pauses: created(wire('pause:s1:safe', 's1', safe)),
      }),
    ),
  ).rejects.toMatchObject({ cause: { code: '23503' } });
  expect(await cursor()).toBe(before);
  await repo.push(
    'owner',
    batch(before, { local_billing_pauses: created(wire('pause:s1:safe', 's1', safe)) }),
  );
  const next = await cursor();
  const unpaused = invoicesThrough('s1', [month], [], [], '2026-04-30').at(-1)!;
  await expect(
    repo.push(
      'owner',
      batch(next, {
        local_billing_invoices: created(wire('s1:' + unpaused.key, 's1', unpaused)),
      }),
    ),
  ).rejects.toThrow('BILLING_INVOICE_NOT_DERIVED');
});

test('class billing counts finalized completed schedule occurrences, not absent or invented IDs', async () => {
  const today = '2026-07-31';
  const rule = {
    title: 'Class Fixture',
    weekdays: [1],
    startTime: '14:00',
    durationMinutes: 60,
    travelBufferMinutes: 0,
    startsOn: '2026-07-06',
    endsOn: null,
  };
  const zone = 'Asia/Dhaka';
  const eligibility = weeklyOccurrences(
    { studentId: 's2', ...rule },
    '2026-07-06',
    '2026-07-13',
    zone,
  ).occurrences;
  const parent = { id: 'rule', student_id: 's2', timezone: zone, rule: JSON.stringify(rule) };
  const classes = eligibility.map((slot, index) => ({
    id: 'result-' + index,
    occurrence_key: 'rule:' + slot.localDate,
    starts_at: slot.startsAt,
    snapshot: JSON.stringify({
      scheduleId: 'rule',
      studentId: 's2',
      studentName: 'Classes',
      title: rule.title,
      timezone: zone,
      localDate: slot.localDate,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
      recordedAt: slot.endsAt,
      outcome:
        index === 0 ? { status: 'completed', actualDurationMinutes: 60 } : { status: 'absent' },
    }),
  }));
  await scheduleRepo.push('owner', {
    lastPulledAt: await cursor(),
    changes: {
      weekly_schedules: createdSchedule(),
      class_attendance: { ...empty(), created: classes },
    },
  });
  function createdSchedule() {
    return { ...empty(), created: [parent] };
  }
  const plan: BillingPlan = {
    ...month,
    kind: 'class-based',
    startsOn: rule.startsOn,
    versionId: 'per-class',
    classesPerCycle: 1,
  };
  const [valid, invalid] = invoicesThrough(
    's2',
    [plan],
    [],
    eligibility.map((slot) => ({
      id: 'rule_' + slot.localDate,
      on: slot.localDate,
    })),
    today,
  );
  const before = await cursor();
  const planRow = wire('class-plan', 's2', plan);
  await expect(
    repo.push(
      'owner',
      batch(before, {
        local_billing_plans: created(planRow),
        local_billing_invoices: created(wire('s2:' + invalid!.key, 's2', invalid)),
      }),
    ),
  ).rejects.toThrow('BILLING_INVOICE_NOT_DERIVED');
  const submitted = wire('s2:' + valid!.key, 's2', valid);
  await repo.push(
    'owner',
    batch(before, {
      local_billing_plans: created(planRow),
      local_billing_invoices: created(submitted),
    }),
  );
  const collection: Collection = 'local_billing_invoices';
  expect((await repo.pull('owner', before)).changes[collection].created).toEqual([submitted]);
});
