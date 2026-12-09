import { printToFileAsync } from 'expo-print';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import type { PrintableFinance } from './finance-print.types';

const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? '',
  );

function money(value: number) {
  const n = BigInt(value);
  const abs = n < 0n ? -n : n;
  return (n < 0n ? '-' : '') + 'BDT ' + abs / 100n + '.' + String(abs % 100n).padStart(2, '0');
}
function table(title: string, labels: string[], rows: string[][]) {
  const headings = labels.map((label) => '<th scope="col">' + escape(label) + '</th>').join('');
  const cells = rows
    .map((row) => '<tr>' + row.map((value) => '<td>' + escape(value) + '</td>').join('') + '</tr>')
    .join('');
  return (
    '<h2>' +
    escape(title) +
    '</h2>' +
    (rows.length
      ? '<table><thead><tr>' + headings + '</tr></thead><tbody>' + cells + '</tbody></table>'
      : '<p>No records.</p>')
  );
}

export async function printFinanceReport({
  month,
  today,
  names,
  report,
  outstanding,
}: PrintableFinance) {
  if (!(await isAvailableAsync())) throw new Error('Android sharing is unavailable.');
  const name = (id: string) => names.get(id) ?? 'Former student';
  // The print renderer receives only fixed markup and escaped text; no external resources.
  const html =
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>' +
    'body{color:#142b25;font:14px sans-serif;margin:24px}h2{break-after:avoid;margin-top:24px}table{width:100%;border-collapse:collapse}thead{display:table-header-group}tr{break-inside:avoid}th,td{padding:6px;text-align:left;border-bottom:1px solid #c5ddd5;overflow-wrap:anywhere}' +
    '</style></head><body><h1>TutorFlow monthly finances</h1><p>Report month: ' +
    escape(month) +
    '</p>' +
    table(
      'Summary',
      ['Item', 'Amount'],
      [
        ['Payments received', money(report.incomeMinor)],
        ['Expenses recorded', money(report.expenseMinor)],
        ['Net received', money(report.netMinor)],
      ],
    ) +
    table(
      'Payments by student',
      ['Student', 'Amount'],
      report.students.map((entry) => [name(entry.studentId), money(entry.amountMinor)]),
    ) +
    table(
      'Expenses by category',
      ['Category', 'Amount'],
      report.categories.map((entry) => [entry.category, money(entry.amountMinor)]),
    ) +
    table(
      'Outstanding issued invoices as of ' + today,
      ['Student', 'Total', 'Overdue', 'Due today', 'Upcoming'],
      outstanding.map((entry) => [
        name(entry.studentId),
        money(entry.totalMinor),
        money(entry.overdueMinor),
        money(entry.dueMinor),
        money(entry.upcomingMinor),
      ]),
    ) +
    '</body></html>';
  const file = await printToFileAsync({ html });
  await shareAsync(file.uri, {
    mimeType: 'application/pdf',
    dialogTitle: 'Export TutorFlow financial report',
  });
}
