import { appSchema, Database, Model, Q, tableSchema } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import {
  billingPlan,
  invoicesThrough,
  issuedInvoice,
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
        version: 1,
        tables: [table(PlanRecord.table), table(InvoiceRecord.table)],
      }),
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
    modelClasses: [PlanRecord, InvoiceRecord],
  });
  const plans = db.get<PlanRecord>(PlanRecord.table);
  const invoices = db.get<InvoiceRecord>(InvoiceRecord.table);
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
