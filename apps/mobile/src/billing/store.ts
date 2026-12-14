import { hasUnsyncedChanges } from '@nozbe/watermelondb/sync';
import { appSchema, Database, Model, Q, tableSchema } from '@nozbe/watermelondb';
import { createTable, schemaMigrations } from '@nozbe/watermelondb/Schema/migrations';
import { auditedStoreSync } from '../sync/audited-store';
import type { SyncTransport } from '../sync/transport';
import { workspaceAdapter } from '../db/workspace-adapter';
import {
  billingPlan,
  monthlyFinancialReport,
  outstandingByStudent,
  billingPause,
  nextBillingPause,
  type BillingPause,
  expenseEvent,
  nextExpense,
  nextExpenseCorrection,
  type ExpenseCorrection,
  type ExpenseEvent,
  type ExpenseInput,
  invoicesThrough,
  issuedInvoice,
  ledgerCommand,
  ledgerStatement,
  nextLedgerEvent,
  summarizeInvoiceBalances,
  type LedgerCommand,
  type LedgerEvent,
  type BillingPlan,
  type IssuedInvoice,
} from '@tutorflow/validation';

type Session = { id: string; on: string; enrollmentId?: string };
const table = (name: string) =>
  tableSchema({
    name,
    columns: [
      { name: 'student_id', type: 'string', isIndexed: true },
      { name: 'snapshot', type: 'string' },
    ],
  });

class PlanRecord extends Model {
  static table = 'local_billing_plans';
  read() {
    return billingPlan.parse(JSON.parse(String(this._getRaw('snapshot'))));
  }
  write(studentId: string, value: BillingPlan) {
    this._setRaw('student_id', studentId);
    this._setRaw('snapshot', JSON.stringify(value));
  }
}

class InvoiceRecord extends Model {
  static table = 'local_billing_invoices';
  read() {
    return issuedInvoice.parse(JSON.parse(String(this._getRaw('snapshot'))));
  }
  write(value: IssuedInvoice) {
    this._setRaw('student_id', value.studentId);
    this._setRaw('snapshot', JSON.stringify(value));
  }
}

class LedgerRecord extends Model {
  static table = 'local_payment_ledger';
  read(): LedgerEvent {
    return ledgerCommand.parse(JSON.parse(String(this._getRaw('snapshot'))));
  }
  write(value: LedgerEvent) {
    this._setRaw('student_id', value.studentId);
    this._setRaw('snapshot', JSON.stringify(value));
  }
}

class ExpenseRecord extends Model {
  static table = 'local_tutor_expenses';
  read(): ExpenseEvent {
    return expenseEvent.parse(JSON.parse(String(this._getRaw('snapshot'))));
  }
  write(event: ExpenseEvent) {
    this._setRaw('snapshot', JSON.stringify(event));
  }
}

class BillingPauseRecord extends Model {
  static table = 'local_billing_pauses';
  read(): BillingPause {
    return billingPause.parse(JSON.parse(String(this._getRaw('snapshot'))));
  }
  write(value: BillingPause) {
    this._setRaw('student_id', value.studentId);
    this._setRaw('snapshot', JSON.stringify(value));
  }
}

const pauseTable = table(BillingPauseRecord.table);
const expenseTable = tableSchema({
  name: ExpenseRecord.table,
  columns: [{ name: 'snapshot', type: 'string' }],
});
const ledgerTable = table(LedgerRecord.table);
const migrations = schemaMigrations({
  migrations: [
    {
      toVersion: 2,
      steps: [createTable({ name: ledgerTable.name, columns: ledgerTable.columnArray })],
    },
    {
      toVersion: 3,
      steps: [createTable({ name: expenseTable.name, columns: expenseTable.columnArray })],
    },
    {
      toVersion: 4,
      steps: [createTable({ name: pauseTable.name, columns: pauseTable.columnArray })],
    },
  ],
});

// Billing has one opt-in sync checkpoint and shares the tutor workspace lease.
export function createBillingStore(name: string, reportIssue: (message: string) => void) {
  let issue: string | undefined;
  const fail = (message: string) => {
    issue = message;
    reportIssue(message);
  };
  const db = new Database({
    adapter: workspaceAdapter({
      dbName: name + '-billing',
      schema: appSchema({
        version: 4,
        tables: [
          table(PlanRecord.table),
          table(InvoiceRecord.table),
          ledgerTable,
          expenseTable,
          pauseTable,
        ],
      }),
      migrations,
      onSetUpError: () => fail('Billing storage could not open. Reload TutorFlow.'),
      onQuotaExceededError: () =>
        fail('Browser storage is full. Recent billing changes may not be saved.'),
      extraIncrementalIDBOptions: {
        onDidOverwrite: () =>
          fail('Billing storage changed in another tab. Reload before editing.'),
        onversionchange: () => fail('Billing storage changed. Reload before editing.'),
      },
    }),
    modelClasses: [PlanRecord, InvoiceRecord, LedgerRecord, ExpenseRecord, BillingPauseRecord],
  });
  const plans = db.get<PlanRecord>(PlanRecord.table);
  const invoices = db.get<InvoiceRecord>(InvoiceRecord.table);
  const ledger = db.get<LedgerRecord>(LedgerRecord.table);
  const expenses = db.get<ExpenseRecord>(ExpenseRecord.table);
  const pauses = db.get<BillingPauseRecord>(BillingPauseRecord.table);
  async function listPauses(studentId: string) {
    return (await pauses.query(Q.where('student_id', studentId)).fetch())
      .map((entry) => entry.read())
      .sort((a, b) => b.startsOn.localeCompare(a.startsOn));
  }
  async function listExpenses() {
    return (await expenses.query().fetch())
      .map((entry) => entry.read())
      .sort((a, b) => b.on.localeCompare(a.on));
  }
  async function studentEvents(studentId: string) {
    return (await ledger.query(Q.where('student_id', studentId)).fetch()).map((entry) =>
      entry.read(),
    );
  }
  async function studentPlans(studentId: string) {
    return (await plans.query(Q.where('student_id', studentId)).fetch())
      .map((row) => row.read())
      .sort((a, b) => b.startsOn.localeCompare(a.startsOn));
  }
  async function studentInvoices(studentId: string) {
    return (await invoices.query(Q.where('student_id', studentId)).fetch())
      .map((row) => row.read())
      .sort((a, b) => b.closesOn.localeCompare(a.closesOn));
  }
  async function issuedBalances(today: string) {
    return db.read(async () => {
      const [issued, entries] = await Promise.all([
        invoices.query().fetch(),
        ledger.query().fetch(),
      ]);
      const byStudent = new Map<string, IssuedInvoice[]>();
      const byLedgerStudent = new Map<string, LedgerEvent[]>();
      for (const record of issued) {
        const row = record.read();
        const group = byStudent.get(row.studentId) ?? [];
        group.push(row);
        byStudent.set(row.studentId, group);
      }
      for (const record of entries) {
        const row = record.read();
        const group = byLedgerStudent.get(row.studentId) ?? [];
        group.push(row);
        byLedgerStudent.set(row.studentId, group);
      }
      return [...byStudent].flatMap(
        ([id, rows]) => ledgerStatement(id, rows, byLedgerStudent.get(id) ?? [], today).invoices,
      );
    });
  }
  const audited = auditedStoreSync(db);
  return {
    hasPendingChanges() {
      if (issue) throw new Error(issue);
      return hasUnsyncedChanges({ database: db });
    },
    synchronize(transport: SyncTransport) {
      if (issue) throw new Error(issue);
      return audited.synchronize(transport);
    },
    listPlans: studentPlans,
    issuedBalances,
    onReminderInputsChanged(listener: () => void) {
      return db.experimentalSubscribe([InvoiceRecord.table, LedgerRecord.table], listener);
    },
    async readMonthlyFinancialReport(month: string) {
      return db.read(async () => {
        const [entries, costs] = await Promise.all([
          ledger.query().fetch(),
          expenses.query().fetch(),
        ]);
        return monthlyFinancialReport(
          month,
          entries.map((row) => row.read()),
          costs.map((row) => row.read()),
        );
      });
    },
    /** Several months from one read of the ledger, for the report trend. */
    async readMonthlyFinancialReports(months: readonly string[]) {
      return db.read(async () => {
        const [entries, costs] = await Promise.all([
          ledger.query().fetch(),
          expenses.query().fetch(),
        ]);
        const events = entries.map((row) => row.read());
        const spent = costs.map((row) => row.read());
        return months.map((month) => monthlyFinancialReport(month, events, spent));
      });
    },
    async dashboardBalances(today: string) {
      return summarizeInvoiceBalances(await issuedBalances(today));
    },
    async readOutstandingBalances(today: string) {
      return outstandingByStudent(await issuedBalances(today));
    },
    listPauses,
    async addPause(input: BillingPause) {
      return audited.write(async () => {
        if (issue) throw new Error(issue);
        const pause = nextBillingPause(
          input,
          await listPauses(input.studentId),
          await studentInvoices(input.studentId),
        );
        if (!pause) return false;
        await pauses.create((draft) => {
          draft._raw.id = 'pause:' + pause.studentId + ':' + pause.id;
          draft.write(pause);
        });
        return true;
      });
    },
    listExpenses,
    async correctExpense(input: ExpenseCorrection, today: string) {
      return audited.write(async () => {
        if (issue) throw new Error(issue);
        const correction = nextExpenseCorrection(input, await listExpenses(), today);
        if (!correction) return false;
        // One storage batch prevents a crash from leaving a reversal without its replacement.
        await db.batch(
          ...correction.map((event) =>
            expenses.prepareCreate((draft) => {
              draft._raw.id = 'expense:' + event.id;
              draft.write(event);
            }),
          ),
        );
        return true;
      });
    },
    async appendExpense(input: ExpenseInput, today: string) {
      return audited.write(async () => {
        if (issue) throw new Error(issue);
        const event = nextExpense(input, await listExpenses(), today);
        if (!event) return false;
        await expenses.create((record) => {
          record._raw.id = 'expense:' + event.id;
          record.write(event);
        });
        return true;
      });
    },
    async readStatement(studentId: string, today: string) {
      return db.read(async () => {
        const [invoices, events] = await Promise.all([
          studentInvoices(studentId),
          studentEvents(studentId),
        ]);
        return { ...ledgerStatement(studentId, invoices, events, today), events };
      });
    },
    async appendPayment(input: LedgerCommand) {
      const command = ledgerCommand.parse(input);
      return audited.write(async () => {
        if (issue) throw new Error(issue);
        const eventId = 'ledger:' + command.studentId + ':' + command.id;
        const [invoices, events] = await Promise.all([
          studentInvoices(command.studentId),
          studentEvents(command.studentId),
        ]);
        const event = nextLedgerEvent(command, invoices, events);
        if (!event) return false;
        await ledger.create((draft) => {
          draft._raw.id = eventId;
          draft.write(event);
        });
        return true;
      });
    },
    listInvoices: studentInvoices,
    async addPlan(studentId: string, input: BillingPlan) {
      const plan = billingPlan.parse(input);
      return audited.write(async () => {
        if (issue) throw new Error(issue);
        const all = await studentPlans(studentId);
        const previous = all.filter((row) => row.enrollmentId === plan.enrollmentId);
        const versions = new Set(previous.map((row) => row.versionId));
        const issued = (await studentInvoices(studentId)).filter((row) =>
          versions.has(row.versionId),
        );
        if (all.some((row) => row.versionId === plan.versionId))
          throw new Error('This billing plan version already exists.');
        if (previous[0] && previous[0].startsOn >= plan.startsOn)
          throw new Error('Choose an effective date after the latest plan.');
        if (issued[0] && issued[0].closesOn >= plan.startsOn)
          throw new Error('This date overlaps an issued invoice.');
        await plans.create((draft) => draft.write(studentId, plan));
        return plan;
      });
    },
    async catchUp(
      studentId: string,
      sessions: readonly Session[],
      through: string,
      ends: Readonly<Record<string, string>> = {},
    ) {
      return audited.write(async () => {
        if (issue) throw new Error(issue);
        const existing = await studentInvoices(studentId);
        const versions = await studentPlans(studentId);
        const pending = invoicesThrough(
          studentId,
          versions,
          existing,
          sessions,
          through,
          await listPauses(studentId),
          ends,
        );
        // Watermelon serializes this writer and the workspace lease excludes other tabs.
        // A deterministic primary ID additionally prevents accidental duplicate period insertion.
        if (pending.length)
          await db.batch(
            ...pending.map((invoice) =>
              invoices.prepareCreate((draft) => {
                draft._raw.id = studentId + ':' + invoice.key;
                draft.write(invoice);
              }),
            ),
          );
        return {
          created: pending.length,
          invoices: [...existing, ...pending].sort((a, b) => b.closesOn.localeCompare(a.closesOn)),
        };
      });
    },
  };
}
