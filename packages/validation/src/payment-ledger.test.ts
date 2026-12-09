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
