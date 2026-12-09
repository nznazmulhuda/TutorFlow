import type { LedgerEvent } from './payment-ledger.ts';
import { minorUnits } from './common.ts';

type Payment = Extract<LedgerEvent, { kind: 'payment' }>;
type ExportInvoice = {
  studentId: string;
  key: string;
  opensOn: string;
  closesOn: string;
  dueOn: string;
  totalMinor: number;
  balanceMinor: number;
  paymentStatus: string;
  dueStatus: string;
};

export function decimalBdt(value: number) {
  const minor = BigInt(minorUnits.parse(value));
  return String(minor / 100n) + '.' + String(minor % 100n).padStart(2, '0');
}

export function receiptDetails(payment: Payment, events: readonly LedgerEvent[]) {
  const reversal = events.find(
    (entry) =>
      entry.kind === 'reversal' &&
      entry.studentId === payment.studentId &&
      entry.paymentId === payment.id,
  );
  const allocatedMinor = payment.allocations.reduce((sum, row) => sum + row.amountMinor, 0);
  return {
    payment,
    reference: 'TF-' + payment.id,
    reversal,
    allocatedMinor,
    advanceMinor: payment.amountMinor - allocatedMinor,
  };
}

function csvCell(value: string) {
  // RFC-style quoting keeps commas and quotes within their field.
  // A leading apostrophe makes spreadsheet formula-like text display as data.
  const safe = /^(?:[\t\r\n]|[\s\uFEFF]*[=+\-@＝＋－＠])/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function encodeBillingCsv(rows: readonly (readonly (string | number)[])[]) {
  return (
    rows
      .map((row) =>
        row.map((cell) => (typeof cell === 'number' ? String(cell) : csvCell(cell))).join(','),
      )
      .join('\r\n') + '\r\n'
  );
}

export function studentBillingCsv(
  student: { id: string; name: string },
  invoices: readonly ExportInvoice[],
  events: readonly LedgerEvent[],
) {
  const rows = [
    [
      'Record type',
      'Student',
      'Reference',
      'Date',
      'Period start',
      'Period end',
      'Due date',
      'Currency',
      'Amount',
      'Balance remaining',
      'Method',
      'Status',
      'Related reference',
    ],
  ];
  for (const invoice of invoices.filter((row) => row.studentId === student.id))
    rows.push([
      'Invoice',
      student.name,
      invoice.key,
      '',
      invoice.opensOn,
      invoice.closesOn,
      invoice.dueOn,
      'BDT',
      decimalBdt(invoice.totalMinor),
      decimalBdt(invoice.balanceMinor),
      '',
      invoice.paymentStatus + '/' + invoice.dueStatus,
      '',
    ]);
  const reversed = new Set(
    events.flatMap((event) =>
      event.kind === 'reversal' && event.studentId === student.id ? [event.paymentId] : [],
    ),
  );
  for (const event of events) {
    if (event.studentId !== student.id) continue;
    if (event.kind === 'payment') {
      rows.push([
        'Payment',
        student.name,
        'TF-' + event.id,
        event.on,
        '',
        '',
        '',
        'BDT',
        decimalBdt(event.amountMinor),
        '',
        event.method,
        reversed.has(event.id) ? 'reversed' : 'recorded',
        '',
      ]);
    } else if (event.kind === 'advance-allocation') {
      rows.push([
        'Advance allocation',
        student.name,
        'TF-' + event.id,
        event.on,
        '',
        '',
        '',
        'BDT',
        decimalBdt(event.amountMinor),
        '',
        '',
        reversed.has(event.paymentId) ? 'source reversed' : 'applied',
        'TF-' + event.paymentId + ' / ' + event.invoiceKey,
      ]);
    } else if (event.kind === 'adjustment') {
      rows.push([
        'Adjustment',
        student.name,
        'TF-' + event.id,
        event.on,
        '',
        '',
        '',
        'BDT',
        decimalBdt(event.amountMinor),
        '',
        '',
        event.adjustmentType,
        event.invoiceKey,
      ]);
    } else {
      rows.push([
        'Reversal',
        student.name,
        'TF-' + event.id,
        event.on,
        '',
        '',
        '',
        'BDT',
        '',
        '',
        '',
        'reversal',
        'TF-' + event.paymentId,
      ]);
    }
  }
  return encodeBillingCsv(rows);
}
