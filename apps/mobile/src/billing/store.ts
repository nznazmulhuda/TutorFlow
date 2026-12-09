import { appSchema, Database, Model, Q, tableSchema } from '@nozbe/watermelondb';
import { createTable, schemaMigrations } from '@nozbe/watermelondb/Schema/migrations';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import {
  billingPlan,
  expenseEvent,
  nextExpense,
  type ExpenseEvent,
  type ExpenseInput,
  invoicesThrough,
  issuedInvoice,
  ledgerCommand,
  ledgerStatement,
  nextLedgerEvent,
  type LedgerCommand,
  type LedgerEvent,
  type BillingPlan,
  type IssuedInvoice,
} from '@tutorflow/validation';

type Session = { id: string; on: string };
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
  ],
});

// Local-only account data uses the same tutor lease as Students and Schedule.
// It deliberately does not expand the existing network sync allowlist.
export function createBillingStore(name: string, reportIssue: (message: string) => void) {
  let issue: string | undefined;
  const fail = (message: string) => {
    issue = message;
    reportIssue(message);
  };
  const db = new Database({
    adapter: new LokiJSAdapter({
      dbName: name + '-billing',
      schema: appSchema({
        version: 3,
        tables: [table(PlanRecord.table), table(InvoiceRecord.table), ledgerTable, expenseTable],
      }),
      migrations,
      useWebWorker: false,
      useIncrementalIndexedDB: true,
      extraLokiOptions: { autosaveInterval: 300 },
      onSetUpError: () => fail('Billing storage could not open. Reload TutorFlow.'),
      onQuotaExceededError: () =>
        fail('Browser storage is full. Recent billing changes may not be saved.'),
      extraIncrementalIDBOptions: {
        onDidOverwrite: () =>
          fail('Billing storage changed in another tab. Reload before editing.'),
        onversionchange: () => fail('Billing storage changed. Reload before editing.'),
      },
    }),
    modelClasses: [PlanRecord, InvoiceRecord, LedgerRecord, ExpenseRecord],
  });
  const plans = db.get<PlanRecord>(PlanRecord.table);
  const invoices = db.get<InvoiceRecord>(InvoiceRecord.table);
  const ledger = db.get<LedgerRecord>(LedgerRecord.table);
  const expenses = db.get<ExpenseRecord>(ExpenseRecord.table);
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
  return {
    listPlans: studentPlans,
    listExpenses,
    async appendExpense(input: ExpenseInput, today: string) {
      return db.write(async () => {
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
      return db.write(async () => {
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
      return db.write(async () => {
        if (issue) throw new Error(issue);
        const previous = await studentPlans(studentId);
        const issued = await studentInvoices(studentId);
        if (previous.some((row) => row.versionId === plan.versionId))
          throw new Error('This billing plan version already exists.');
        if (previous[0] && previous[0].startsOn >= plan.startsOn)
          throw new Error('Choose an effective date after the latest plan.');
        if (issued[0] && issued[0].closesOn >= plan.startsOn)
          throw new Error('This date overlaps an issued invoice.');
        await plans.create((draft) => draft.write(studentId, plan));
        return plan;
      });
    },
    async catchUp(studentId: string, sessions: readonly Session[], through: string) {
      return db.write(async () => {
        if (issue) throw new Error(issue);
        const existing = await studentInvoices(studentId);
        const versions = await studentPlans(studentId);
        const pending = invoicesThrough(studentId, versions, existing, sessions, through);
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
        return [...existing, ...pending].sort((a, b) => b.closesOn.localeCompare(a.closesOn));
      });
    },
  };
}
