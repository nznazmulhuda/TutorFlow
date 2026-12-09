import { expect, test } from 'vitest';
import { decimalBdt, receiptDetails, studentBillingCsv } from './billing-export.ts';
import type { LedgerEvent } from './payment-ledger.ts';

const payment = {
  kind: 'payment',
  id: 'pay1',
  studentId: 's1',
  amountMinor: 80_001,
  method: 'Cash',
  on: '2026-12-09',
  note: 'private note',
  allocations: [{ invoiceKey: 'invoice1', amountMinor: 70_000 }],
} satisfies LedgerEvent;
const reversal = {
  kind: 'reversal',
  id: 'reverse1',
  studentId: 's1',
  paymentId: 'pay1',
  on: '2026-12-10',
  reason: 'private reason',
} satisfies LedgerEvent;

test('receipts retain exact amounts, stable ID and own reversal', () => {
  const receipt = receiptDetails(payment, [{ ...reversal, studentId: 's2' }, reversal]);
  expect(receipt).toMatchObject({
    reference: 'TF-pay1',
    reversal,
    allocatedMinor: 70_000,
    advanceMinor: 10_001,
  });
  expect(decimalBdt(receipt.advanceMinor)).toBe('100.01');
  expect(decimalBdt(Number.MAX_SAFE_INTEGER)).toBe('90071992547409.91');
});

test('statement is student-scoped, quotes names and escapes formula-like text', () => {
  const ownInvoice = {
    studentId: 's1',
    key: 'invoice1',
    opensOn: '2026-11-01',
    closesOn: '2026-11-30',
    dueOn: '2026-12-02',
    totalMinor: 70_000,
    balanceMinor: 70_000,
    paymentStatus: 'unpaid',
    dueStatus: 'overdue',
  };
  const csv = studentBillingCsv(
    { id: 's1', name: ' =HYPERLINK("example","name")' },
    [ownInvoice, { ...ownInvoice, studentId: 's2', key: 'private invoice' }],
    [payment, reversal, { ...payment, studentId: 's2', id: 'private_payment' }],
  );
  expect(csv).toContain('"\' =HYPERLINK(""example"",""name"")"');
  expect(csv).toContain('"800.01"');
  expect(csv).toContain('"reversed"');
  expect(csv).not.toContain('private');
  expect(csv.split('\r\n')).toHaveLength(5);
});
