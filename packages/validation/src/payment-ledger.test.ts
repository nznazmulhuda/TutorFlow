import { expect, test } from 'vitest';
import type { IssuedInvoice } from './billing.ts';
import { ledgerStatement, nextLedgerEvent, type LedgerCommand } from './payment-ledger.ts';

const invoice: IssuedInvoice = {
  key: 'plan:01',
  studentId: 'student1',
  versionId: 'plan',
  amountMinor: 50_000,
  opensOn: '2026-11-01',
  closesOn: '2026-11-30',
  dueOn: '2026-12-01',
  sessionIds: [],
};
const payment = {
  kind: 'payment',
  id: 'receipt1',
  studentId: 'student1',
  amountMinor: 40_001,
  method: 'bKash',
  on: '2026-12-02',
  allocations: [{ invoiceKey: invoice.key, amountMinor: 30_000 }],
} satisfies LedgerCommand;

test('derives partial, overdue, and advance balances without mutating the invoice', () => {
  const entry = nextLedgerEvent(payment, [invoice], [])!;
  const statement = ledgerStatement('student1', [invoice], [entry], '2026-12-03');
  expect(statement.advanceMinor).toBe(10_001);
  expect(statement.invoices[0]).toMatchObject({
    balanceMinor: 20_000,
    paidMinor: 30_000,
    paymentStatus: 'partial',
    dueStatus: 'overdue',
  });
  expect(invoice.amountMinor).toBe(50_000);
});

test('retry is idempotent and cannot overwrite an existing payment', () => {
  const entry = nextLedgerEvent(payment, [invoice], [])!;
  expect(nextLedgerEvent(payment, [invoice], [entry])).toBeNull();
  expect(() => nextLedgerEvent({ ...payment, amountMinor: 41_000 }, [invoice], [entry])).toThrow(
    /different/,
  );
});

test('rejects cross-student, duplicate, and excessive allocations', () => {
  expect(() => nextLedgerEvent({ ...payment, studentId: 'student2' }, [invoice], [])).toThrow(
    /not available/,
  );
  expect(() =>
    nextLedgerEvent(
      { ...payment, allocations: [...payment.allocations, ...payment.allocations] },
      [invoice],
      [],
    ),
  ).toThrow(/only once/);
  expect(() =>
    nextLedgerEvent(
      {
        ...payment,
        allocations: [{ invoiceKey: invoice.key, amountMinor: 45_000 }],
      },
      [invoice],
      [],
    ),
  ).toThrow(/payment amount/);
  const prior = nextLedgerEvent(payment, [invoice], [])!;
  expect(() => nextLedgerEvent({ ...payment, id: 'receipt2' }, [invoice], [prior])).toThrow(
    /outstanding/,
  );
});

test('reversal reopens the invoice and removes advance without deleting the original event', () => {
  const original = nextLedgerEvent(payment, [invoice], [])!;
  const command = {
    kind: 'reversal',
    id: 'reverse1',
    studentId: 'student1',
    paymentId: payment.id,
    on: '2026-12-03',
    reason: 'Duplicate offline receipt',
  } satisfies LedgerCommand;
  expect(() => nextLedgerEvent({ ...command, on: '2026-12-01' }, [invoice], [original])).toThrow(
    /before/,
  );
  const reversal = nextLedgerEvent(command, [invoice], [original])!;
  const stored = [original, reversal];
  const statement = ledgerStatement('student1', [invoice], stored, '2026-12-04');
  expect(statement.advanceMinor).toBe(0);
  expect(statement.invoices[0]?.balanceMinor).toBe(50_000);
  expect(stored[0]?.kind).toBe('payment');
  expect(nextLedgerEvent(command, [invoice], stored)).toBeNull();
  expect(() => nextLedgerEvent({ ...command, id: 'reverse2' }, [invoice], stored)).toThrow(
    /already reversed/,
  );
});

test('invoice adjustments are scoped, audited, and cannot reduce a cash allocation', () => {
  const paid = nextLedgerEvent(payment, [invoice], [])!;
  const adjustment = {
    kind: 'adjustment',
    id: 'discount1',
    studentId: 'student1',
    on: '2026-12-03',
    invoiceKey: invoice.key,
    adjustmentType: 'discount',
    amountMinor: 20_000,
    reason: 'Agreed fee reduction',
  } satisfies LedgerCommand;
  const entry = nextLedgerEvent(adjustment, [invoice], [paid])!;
  expect(
    ledgerStatement('student1', [invoice], [paid, entry], adjustment.on).invoices[0],
  ).toMatchObject({
    amountMinor: 50_000,
    totalMinor: 30_000,
    paidMinor: 30_000,
    balanceMinor: 0,
    adjustmentMinor: -20_000,
  });
  expect(nextLedgerEvent(adjustment, [invoice], [paid, entry])).toBeNull();
  expect(() => nextLedgerEvent({ ...adjustment, amountMinor: 20_001 }, [invoice], [paid])).toThrow(
    /outstanding/,
  );
  expect(() => nextLedgerEvent({ ...adjustment, studentId: 'other' }, [invoice], [])).toThrow(
    /not available/,
  );
  const debit = nextLedgerEvent(
    { ...adjustment, id: 'debit1', adjustmentType: 'debit', amountMinor: 5_000 },
    [invoice],
    [paid, entry],
  )!;
  expect(
    ledgerStatement('student1', [invoice], [paid, entry, debit], adjustment.on).invoices[0]
      ?.balanceMinor,
  ).toBe(5_000);
});

test('a full waiver is not shown as a cash payment', () => {
  const event = nextLedgerEvent(
    {
      kind: 'adjustment',
      id: 'waiver',
      studentId: invoice.studentId,
      on: '2026-12-03',
      invoiceKey: invoice.key,
      adjustmentType: 'credit',
      amountMinor: invoice.amountMinor,
      reason: 'Fee waived',
    },
    [invoice],
    [],
  )!;
  expect(
    ledgerStatement(invoice.studentId, [invoice], [event], '2026-12-03').invoices[0],
  ).toMatchObject({ paymentStatus: 'waived', dueStatus: 'settled', paidMinor: 0, balanceMinor: 0 });
});

test('allocates a specific advance without creating extra cash and reopens invoice when reversed', () => {
  const source = nextLedgerEvent({ ...payment, allocations: [] }, [invoice], [])!;
  const allocation = {
    kind: 'advance-allocation',
    id: 'allocation1',
    studentId: 'student1',
    paymentId: payment.id,
    on: '2026-12-04',
    invoiceKey: invoice.key,
    amountMinor: 30_000,
  } satisfies LedgerCommand;
  const applied = nextLedgerEvent(allocation, [invoice], [source])!;
  const allocated = ledgerStatement('student1', [invoice], [source, applied], allocation.on);
  expect(allocated.advanceMinor).toBe(10_001);
  expect(allocated.advanceSources[0]).toMatchObject({
    paymentId: payment.id,
    remainingMinor: 10_001,
  });
  expect(allocated.invoices[0]).toMatchObject({ balanceMinor: 20_000, paidMinor: 30_000 });
  expect(nextLedgerEvent(allocation, [invoice], [source, applied])).toBeNull();
  expect(() =>
    nextLedgerEvent(
      { ...allocation, id: 'second', amountMinor: 10_002 },
      [invoice],
      [source, applied],
    ),
  ).toThrow(/available advance/);
  expect(() => nextLedgerEvent({ ...allocation, studentId: 'other' }, [invoice], [source])).toThrow(
    /this student/,
  );
  expect(() =>
    nextLedgerEvent({ ...allocation, invoiceKey: 'another' }, [invoice], [source]),
  ).toThrow(/Invoice/);
  const reversal = nextLedgerEvent(
    {
      kind: 'reversal',
      id: 'r1',
      studentId: 'student1',
      paymentId: payment.id,
      on: '2026-12-05',
      reason: 'Incorrect',
    },
    [invoice],
    [source, applied],
  )!;
  const reversed = ledgerStatement(
    'student1',
    [invoice],
    [source, applied, reversal],
    '2026-12-05',
  );
  expect(reversed.advanceMinor).toBe(0);
  expect(reversed.invoices[0]?.balanceMinor).toBe(50_000);
});
