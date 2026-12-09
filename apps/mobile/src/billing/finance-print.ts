import type { monthlyFinancialReport, outstandingByStudent } from '@tutorflow/validation';

type PrintableFinance = {
  month: string;
  today: string;
  names: ReadonlyMap<string, string>;
  report: ReturnType<typeof monthlyFinancialReport>;
  outstanding: ReturnType<typeof outstandingByStudent>;
};

const css = `
@page { margin: 16mm; }
body { margin: 0; font: 11pt system-ui, sans-serif; color: #142b25; background: white; }
h1 { font-size: 24pt; margin: 0 0 8pt; }
h2 { font-size: 14pt; margin: 20pt 0 6pt; break-after: avoid; }
p { margin: 6pt 0; color: #40534d; }
table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { border-bottom: 1px solid #c5ddd5; text-align: left; padding: 5pt; overflow-wrap: anywhere; }
`;

function format(minor: number) {
  const n = BigInt(minor);
  const positive = n < 0n ? -n : n;
  const whole = new Intl.NumberFormat('en').format(positive / 100n);
  return (n < 0n ? '-' : '') + 'BDT ' + whole + '.' + String(positive % 100n).padStart(2, '0');
}

export function renderFinancePrint(
  doc: Document,
  { month, today, report, names, outstanding }: PrintableFinance,
) {
  function element(tag: string, parent: HTMLElement, value?: string) {
    const node = doc.createElement(tag);
    if (value !== undefined) node.textContent = value;
    parent.appendChild(node);
    return node;
  }
  function table(title: string, columns: string[], rows: string[][]) {
    element('h2', doc.body, title);
    if (!rows.length) {
      element('p', doc.body, 'No records.');
      return;
    }
    const node = element('table', doc.body);
    const heading = element('tr', element('thead', node));
    for (const column of columns) element('th', heading, column).setAttribute('scope', 'col');
    const body = element('tbody', node);
    for (const cells of rows) {
      const row = element('tr', body);
      for (const cell of cells) element('td', row, cell);
    }
  }

  const name = (id: string) => names.get(id) ?? 'Former student';
  doc.documentElement.lang = 'en';
  doc.title = 'TutorFlow monthly finances ' + month;
  element('style', doc.head, css);
  element('h1', doc.body, 'TutorFlow monthly finances');
  element('p', doc.body, 'Report month: ' + month);
  element(
    'p',
    doc.body,
    'Totals use recorded payment and expense dates. Corrections remove the original entry.',
  );
  table(
    'Summary',
    ['Item', 'Amount'],
    [
      ['Payments received', format(report.incomeMinor)],
      ['Expenses recorded', format(report.expenseMinor)],
      ['Net received', format(report.netMinor)],
    ],
  );
  table(
    'Payments by student',
    ['Student', 'Amount'],
    report.students.map((row) => [name(row.studentId), format(row.amountMinor)]),
  );
  table(
    'Expenses by category',
    ['Category', 'Amount'],
    report.categories.map((row) => [row.category, format(row.amountMinor)]),
  );
  table(
    'Outstanding issued invoices as of ' + today,
    ['Student', 'Total', 'Overdue', 'Due today', 'Upcoming'],
    outstanding.map((row) => [
      name(row.studentId),
      format(row.totalMinor),
      format(row.overdueMinor),
      format(row.dueMinor),
      format(row.upcomingMinor),
    ]),
  );
}

let activeFrame: HTMLIFrameElement | undefined;

export function printFinanceReport(data: PrintableFinance) {
  activeFrame?.remove();
  const frame = document.createElement('iframe');
  frame.title = 'TutorFlow print report';
  frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, {
    position: 'fixed',
    width: '1px',
    height: '1px',
    opacity: '0',
    border: '0',
    pointerEvents: 'none',
  });
  document.body.append(frame);
  activeFrame = frame;
  const remove = () => {
    frame.remove();
    if (activeFrame === frame) activeFrame = undefined;
  };
  try {
    const printDocument = frame.contentDocument;
    const printWindow = frame.contentWindow;
    if (!printDocument || !printWindow) throw new Error('Print document unavailable.');
    // Same-origin blank frame, no remote document and no user-provided HTML.
    renderFinancePrint(printDocument, data);
    printWindow.addEventListener('afterprint', remove, { once: true });
    printWindow.print();
  } catch (error) {
    remove();
    throw error;
  }
}
