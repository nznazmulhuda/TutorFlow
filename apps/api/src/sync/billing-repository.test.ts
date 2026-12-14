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
      | 'local_billing_plans'
      | 'local_billing_pauses'
      | 'local_billing_invoices'
      | 'local_payment_ledger',
      ReturnType<typeof empty>
    >
  > = {},
) {
  return {
    lastPulledAt,
    changes: {
      local_billing_plans: empty(),
      local_billing_pauses: empty(),
      local_payment_ledger: empty(),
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

test('an issued class invoice survives an earlier class recorded later, but never bills a class twice', async () => {
  const rule = {
    title: 'Late entry',
    weekdays: [2],
    startTime: '09:00',
    durationMinutes: 60,
    travelBufferMinutes: 0,
    startsOn: '2026-05-05',
    endsOn: null,
  };
  const zone = 'Asia/Dhaka';
  const slots = weeklyOccurrences(
    { studentId: 's2', ...rule },
    '2026-05-05',
    '2026-05-19',
    zone,
  ).occurrences;
  await scheduleRepo.push('owner', {
    lastPulledAt: await cursor(),
    changes: {
      weekly_schedules: {
        ...empty(),
        created: [{ id: 'late', student_id: 's2', timezone: zone, rule: JSON.stringify(rule) }],
      },
      class_attendance: {
        ...empty(),
        created: slots.map((slot) => ({
          id: 'late-' + slot.localDate,
          occurrence_key: 'late:' + slot.localDate,
          starts_at: slot.startsAt,
          snapshot: JSON.stringify({
            scheduleId: 'late',
            studentId: 's2',
            studentName: 'Classes',
            title: rule.title,
            timezone: zone,
            localDate: slot.localDate,
            startsAt: slot.startsAt,
            endsAt: slot.endsAt,
            recordedAt: slot.endsAt,
            outcome: { status: 'completed', actualDurationMinutes: 60 },
          }),
        })),
      },
    },
  });
  const plan: BillingPlan = {
    ...month,
    kind: 'class-based',
    startsOn: rule.startsOn,
    versionId: 'pair',
    enrollmentId: 'late-tuition',
    classesPerCycle: 2,
  };
  // The phone issued this before the class of 5 May was recorded.
  const known = slots
    .slice(1)
    .map((slot) => ({ id: 'late_' + slot.localDate, on: slot.localDate }));
  const [invoice] = invoicesThrough('s2', [plan], [], known, '2026-07-31');
  const before = await cursor();
  await repo.push(
    'owner',
    batch(before, {
      local_billing_plans: created(wire('pair-plan', 's2', plan)),
      local_billing_invoices: created(wire('s2:' + invoice!.key, 's2', invoice)),
    }),
  );
  const all = slots.map((slot) => ({ id: 'late_' + slot.localDate, on: slot.localDate }));
  const [again] = invoicesThrough('s2', [plan], [], all, '2026-07-31');
  await expect(
    repo.push(
      'owner',
      batch(await cursor(), {
        local_billing_invoices: created(wire('s2:' + again!.key, 's2', again)),
      }),
    ),
  ).rejects.toThrow('BILLING_INVOICE_NOT_DERIVED');
});

const invoiceKey = 'monthly:calendar-month:2026-02-01';
const ledgerRow = (id: string, input: object, studentId = 's1') =>
  wire('ledger:' + studentId + ':' + id, studentId, { id, studentId, on: '2026-03-01', ...input });
const payment = (id: string, amountMinor: number) =>
  ledgerRow(id, {
    kind: 'payment',
    amountMinor,
    method: 'Cash',
    note: '',
    allocations: [{ invoiceKey, amountMinor }],
  });
const ledgerBatch = (lastPulledAt: number, ...rows: BillingWire[]) =>
  batch(lastPulledAt, { local_payment_ledger: created(...rows) });

test('payment, dependent advance allocation and reversal share one checkpoint and cannot rewrite history', async () => {
  const before = await cursor();
  const source = ledgerRow('advance', {
    kind: 'payment',
    amountMinor: 50000,
    method: 'bKash',
    note: '',
    allocations: [],
  });
  const allocation = ledgerRow('allocation', {
    kind: 'advance-allocation',
    paymentId: 'advance',
    invoiceKey,
    amountMinor: 10000,
  });
  const reversal = ledgerRow('original-reversal', {
    kind: 'reversal',
    paymentId: 'advance',
    reason: 'Fixture refund',
  });
  const wrong = ledgerRow('wrong', {
    kind: 'advance-allocation',
    paymentId: 'advance',
    invoiceKey,
    amountMinor: 50001,
  });
  await expect(repo.push('owner', ledgerBatch(before, source, wrong))).rejects.toThrow(
    'BILLING_LEDGER_CONFLICT',
  );
  expect((await repo.pull('owner', before)).changes.local_payment_ledger.created).toEqual([]);
  const request = ledgerBatch(before, source, allocation, reversal);
  await repo.push('owner', request);
  await repo.push('owner', request);
  const result = await repo.pull('owner', before);
  expect(result.timestamp).toBe(before + 1);
  expect(result.changes.local_payment_ledger.created).toEqual([source, allocation, reversal]);
  const repeat = ledgerRow('second-reversal', {
    kind: 'reversal',
    paymentId: 'advance',
    reason: 'Cannot reverse twice',
  });
  await expect(repo.push('owner', ledgerBatch(result.timestamp, repeat))).rejects.toThrow(
    'BILLING_LEDGER_CONFLICT',
  );
  const rewritten = ledgerRow('original-reversal', {
    kind: 'reversal',
    paymentId: 'advance',
    reason: 'Changed audit history',
  });
  await expect(repo.push('owner', ledgerBatch(result.timestamp, rewritten))).rejects.toThrow(
    'BILLING_RECORD_IMMUTABLE',
  );
});

test('serialized devices cannot allocate the same invoice balance twice', async () => {
  const before = await cursor();
  const results = await Promise.allSettled([
    repo.push('owner', ledgerBatch(before, payment('device-a', 300000))),
    repo.push('owner', ledgerBatch(before, payment('device-b', 300000))),
  ]);
  expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
  const result = await repo.pull('owner', before);
  expect(result.timestamp).toBe(before + 1);
  expect(result.changes.local_payment_ledger.created).toHaveLength(1);
  const foreign = ledgerRow(
    'foreign-reversal',
    { kind: 'reversal', paymentId: 'advance', reason: 'Not owned' },
    'other-student',
  );
  await expect(repo.push('other', ledgerBatch(await cursor('other'), foreign))).rejects.toThrow(
    'BILLING_LEDGER_CONFLICT',
  );
  expect((await repo.pull('other', 0)).changes.local_payment_ledger.created).toEqual([]);
});

const expense = (id: string, record: object) => ({
  id: 'expense:' + id,
  snapshot: JSON.stringify({ id, on: '2026-03-10', ...record }),
});
function expenseBatch(lastPulledAt: number, ...rows: ReturnType<typeof expense>[]) {
  const request = batch(lastPulledAt);
  return {
    ...request,
    changes: {
      ...request.changes,
      local_tutor_expenses: {
        created: rows,
        updated: [],
        deleted: [],
      },
    },
  };
}

test('expenses are tutor-scoped without a student; corrections commit as an atomic, replayable pair', async () => {
  const before = await cursor();
  const source = expense('source-expense', {
    kind: 'expense',
    category: 'travel',
    amountMinor: 25000,
    note: 'Fixture',
  });
  const undo = expense('fix_undo', {
    kind: 'reversal',
    expenseId: 'source-expense',
    reason: 'Corrected receipt',
  });
  const replacement = expense('fix_new', {
    kind: 'expense',
    category: 'travel',
    amountMinor: 5000,
    note: 'Corrected amount',
  });
  await expect(repo.push('owner', expenseBatch(before, source, undo))).rejects.toThrow(
    'EXPENSE_CORRECTION_INCOMPLETE',
  );
  expect((await repo.pull('owner', before)).changes.local_tutor_expenses.created).toEqual([]);
  const payload = expenseBatch(before, replacement, undo, source);
  await repo.push('owner', payload);
  await repo.push('owner', payload);
  const latest = await repo.pull('owner', before);
  expect(latest.timestamp).toBe(before + 1);
  expect(latest.changes.local_tutor_expenses.created).toEqual([source, undo, replacement]);
  expect((await repo.pull('other', 0)).changes.local_tutor_expenses.created).toEqual([]);
  const other = await cursor('other');
  await expect(repo.push('other', expenseBatch(other, undo, replacement))).rejects.toThrow(
    'EXPENSE_SOURCE_UNAVAILABLE',
  );
  expect(await cursor('other')).toBe(other);
  await expect(
    repo.push(
      'owner',
      expenseBatch(
        latest.timestamp,
        expense('source-expense', {
          kind: 'expense',
          category: 'travel',
          amountMinor: 10000,
          note: 'Rewrite',
        }),
      ),
    ),
  ).rejects.toThrow('EXPENSE_IMMUTABLE');
});

test('two devices cannot reverse the same expense twice; future records are rejected', async () => {
  const before = await cursor();
  const source = expense('other-expense', {
    kind: 'expense',
    category: 'other',
    amountMinor: 12300,
    note: '',
  });
  await repo.push('owner', expenseBatch(before, source));
  const same = await cursor();
  const outcomes = await Promise.allSettled(
    ['undo-a', 'undo-b'].map((id) =>
      repo.push(
        'owner',
        expenseBatch(
          same,
          expense(id, {
            kind: 'reversal',
            expenseId: 'other-expense',
            reason: 'Duplicate prevention',
          }),
        ),
      ),
    ),
  );
  expect(outcomes.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
  const latest = await repo.pull('owner', same);
  expect(latest.changes.local_tutor_expenses.created).toHaveLength(1);
  await expect(
    repo.push(
      'owner',
      expenseBatch(
        latest.timestamp,
        expense('future-expense', {
          kind: 'expense',
          on: '2026-08-02',
          category: 'materials',
          amountMinor: 5000,
          note: '',
        }),
      ),
    ),
  ).rejects.toThrow('EXPENSE_CONFLICT');
  expect(await cursor()).toBe(latest.timestamp);
});

test('a >250 expense backlog with a correction is atomic even when a late row is invalid', async () => {
  const before = await cursor();
  const rows = Array.from({ length: 251 }, (_, index) =>
    expense('large-expense-' + index, {
      kind: 'expense',
      category: 'travel',
      amountMinor: 1,
      note: '',
    }),
  );
  const undo = expense('large-fix_undo', {
    kind: 'reversal',
    expenseId: 'large-expense-0',
    reason: 'Fixture correction',
  });
  const replacement = expense('large-fix_new', {
    kind: 'expense',
    category: 'travel',
    amountMinor: 2,
    note: '',
  });
  const future = expense('large-future', {
    kind: 'expense',
    on: '2026-12-01',
    category: 'travel',
    amountMinor: 1,
    note: '',
  });
  await expect(
    repo.push('owner', expenseBatch(before, ...rows, undo, replacement, future)),
  ).rejects.toThrow('EXPENSE_CONFLICT');
  expect((await repo.pull('owner', before)).changes.local_tutor_expenses.created).toEqual([]);
  const valid = expenseBatch(before, ...rows, undo, replacement);
  await repo.push('owner', valid);
  await repo.push('owner', valid);
  const result = await repo.pull('owner', before);
  expect(result.timestamp).toBe(before + 1);
  expect(result.changes.local_tutor_expenses.created).toEqual([...rows, undo, replacement]);
});
