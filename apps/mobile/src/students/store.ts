import type { AcademicCollection } from '@tutorflow/validation';
import {
  addCalendarDays,
  createWallClock,
  dashboardAgenda,
  occurrencesConflict,
  weeklyOccurrences,
  planLocalReminders,
} from '@tutorflow/validation';
import { withWorkspaceLease } from '../db/workspace-lease';
import { Database, Model, Q, appSchema, tableSchema } from '@nozbe/watermelondb';
import { createTable, schemaMigrations } from '@nozbe/watermelondb/Schema/migrations';
import { hasUnsyncedChanges, type SyncTableChangeSet } from '@nozbe/watermelondb/sync';
import { protectStudentSync, type StudentSyncConflict } from '../sync/student-conflicts';
import { readPendingChanges } from '../sync/pending-changes';
import type { SyncTransport } from '../sync/transport';
import { createScheduleStore } from '../scheduling/store';
import { createExamStore } from '../academics/exam-store';
import { createSyllabusStore } from '../academics/syllabus-store';
import { createHomeworkStore } from '../academics/homework-store';
import { createBillingStore } from '../billing/store';
import { workspaceAdapter } from '../db/workspace-adapter';
import { createBatchStore, type BatchMember } from '../batches/store';
import type { TeacherDetails } from '../workspace/teacher-details';
import { randomUUID } from 'expo-crypto';
import {
  batchInput,
  classProgress,
  countsAsClass,
  planFromTerms,
  scheduleFromTerms,
  teachingTerms,
  type BatchInput,
  type TeachingTerms,
  guardianCreate,
  studentCreate,
  studentStatuses,
  studentProgress,
  type AttendanceInput,
  type BillingPlan,
  type BillingPause,
  type ExpenseInput,
  type ExpenseCorrection,
  type ExamInput,
  type ExamResult,
  type GuardianCreate,
  type HomeworkInput,
  type HomeworkStatus,
  type LedgerCommand,
  type ReplacementInput,
  type StudentCreate,
  type SyllabusInput,
  type SyllabusStatus,
  type WeeklySchedule,
} from '@tutorflow/validation';

export type Enrollment =
  | { batchId: string; joinedOn: string; discountMinor?: number }
  | { terms: TeachingTerms; title: string; startsOn: string; endsOn: string | null };

export type Tuition = BatchMember & { terms: TeachingTerms };

type Status = (typeof studentStatuses)[number];
type Input = ReturnType<typeof studentCreate.parse>;

export type LocalStudent = {
  id: string;
  fullName: string;
  phone: string | null;
  institution: string | null;
  grade: string | null;
  address: string | null;
  enrollmentDate: string | null;
  monthlyFeeMinor: number | null;
  notes: string | null;
  status: Status;
};

const fields = {
  fullName: 'full_name',
  phone: 'phone',
  institution: 'institution',
  grade: 'grade',
  address: 'address',
  enrollmentDate: 'enrollment_date',
  monthlyFeeMinor: 'monthly_fee_minor',
  notes: 'notes',
} as const;

const entries = Object.entries(fields) as [keyof Input, (typeof fields)[keyof Input]][];
const guardianTable = tableSchema({
  name: 'guardians',
  columns: [
    { name: 'full_name', type: 'string' },
    { name: 'phone', type: 'string', isOptional: true },
  ],
});
const guardianLinkTable = tableSchema({
  name: 'student_guardians',
  columns: [
    { name: 'student_id', type: 'string', isIndexed: true },
    { name: 'guardian_id', type: 'string', isIndexed: true },
    { name: 'relationship', type: 'string', isOptional: true },
  ],
});

const schema = appSchema({
  version: 2,
  tables: [
    tableSchema({
      name: 'students',
      columns: [
        ...entries.map(([field, name]) => ({
          name,
          type: field === 'monthlyFeeMinor' ? ('number' as const) : ('string' as const),
          isOptional: field !== 'fullName',
        })),
        { name: 'status', type: 'string', isIndexed: true },
      ],
    }),
    guardianTable,
    guardianLinkTable,
  ],
});

const migrations = schemaMigrations({
  migrations: [
    {
      toVersion: 2,
      steps: [
        createTable({ name: guardianTable.name, columns: guardianTable.columnArray }),
        createTable({ name: guardianLinkTable.name, columns: guardianLinkTable.columnArray }),
      ],
    },
  ],
});

type GuardianInput = ReturnType<typeof guardianCreate.parse>;
export type LocalGuardian = {
  id: string;
  fullName: string;
  phone: string | null;
  relationship: string | null;
};

class GuardianRecord extends Model {
  static table = 'guardians';
  get fullName() {
    return String(this._getRaw('full_name'));
  }
  get phone() {
    return this._getRaw('phone') as string | null;
  }
  setFields(input: GuardianInput) {
    this._setRaw('full_name', input.fullName);
    this._setRaw('phone', input.phone ?? null);
  }
}

class GuardianLink extends Model {
  static table = 'student_guardians';
  get studentId() {
    return String(this._getRaw('student_id'));
  }
  get guardianId() {
    return String(this._getRaw('guardian_id'));
  }
  get relationship() {
    return this._getRaw('relationship') as string | null;
  }
  setFields(student: string, guardian: string, relationship?: string | null) {
    this._setRaw('student_id', student);
    this._setRaw('guardian_id', guardian);
    this._setRaw('relationship', relationship ?? null);
  }
}

class StudentRecord extends Model {
  static table = 'students';

  toStudent(): LocalStudent {
    const text = (key: string) => {
      const value: unknown = this._getRaw(key);
      return typeof value === 'string' ? value : null;
    };
    const fee: unknown = this._getRaw('monthly_fee_minor');
    const status = studentStatuses.find((candidate) => candidate === this._getRaw('status'));
    return {
      id: this.id,
      fullName: text('full_name') ?? '',
      phone: text('phone'),
      institution: text('institution'),
      grade: text('grade'),
      address: text('address'),
      enrollmentDate: text('enrollment_date'),
      monthlyFeeMinor: typeof fee === 'number' ? fee : null,
      notes: text('notes'),
      status: status ?? 'active',
    };
  }

  setFields(input: Input) {
    for (const [key, column] of entries) this._setRaw(column, input[key] ?? null);
  }

  setStatus(status: Status) {
    this._setRaw('status', status);
  }

  setFee(amountMinor: number | null, startsOn: string) {
    this._setRaw('monthly_fee_minor', amountMinor);
    if (!this._getRaw('enrollment_date')) this._setRaw('enrollment_date', startsOn);
  }
}

function weeklyRulesClash(a: WeeklySchedule, b: WeeklySchedule, timezone: string) {
  const from = a.startsOn > b.startsOn ? a.startsOn : b.startsOn;
  const slots = (rule: WeeklySchedule) =>
    weeklyOccurrences(rule, from, addCalendarDays(from, 13), timezone).occurrences;
  const other = slots(b);
  return slots(a).some((slot) => other.some((item) => occurrencesConflict(slot, item)));
}

type StudentStore = ReturnType<typeof createStudentStore>;

function createStudentStore(name: string) {
  let issue: string | undefined;
  const listeners = new Set<(message: string) => void>();
  function fail(message: string) {
    issue = message;
    for (const listener of listeners) listener(message);
  }
  function ensureWritable() {
    if (issue) throw new Error(issue);
  }
  const db = new Database({
    adapter: workspaceAdapter({
      dbName: name,
      schema,
      migrations,
      onSetUpError: () => fail('Student storage could not open. Try reloading TutorFlow.'),
      onQuotaExceededError: () =>
        fail('This browser is out of storage. Recent changes may not have reached disk.'),
      extraIncrementalIDBOptions: {
        onDidOverwrite: () =>
          fail('Another instance changed local storage. Reload before editing again.'),
        onversionchange: () =>
          fail('Local storage changed in another tab. Reload before editing again.'),
      },
    }),
    modelClasses: [StudentRecord, GuardianRecord, GuardianLink],
  });
  const studentSync = protectStudentSync(db);
  const records = db.get<StudentRecord>('students');
  const guardians = db.get<GuardianRecord>('guardians');
  const links = db.get<GuardianLink>('student_guardians');

  let scheduleStore: ReturnType<typeof createScheduleStore> | undefined;
  function schedules() {
    return (scheduleStore ??= createScheduleStore(name, fail));
  }

  let billingStore: ReturnType<typeof createBillingStore> | undefined;
  function billing() {
    return (billingStore ??= createBillingStore(name, fail));
  }

  let homeworkStore: ReturnType<typeof createHomeworkStore> | undefined;
  function homework() {
    return (homeworkStore ??= createHomeworkStore(name, fail));
  }

  let syllabusStore: ReturnType<typeof createSyllabusStore> | undefined;
  function syllabus() {
    return (syllabusStore ??= createSyllabusStore(name, fail));
  }

  let examStore: ReturnType<typeof createExamStore> | undefined;
  function exams() {
    return (examStore ??= createExamStore(name, fail));
  }

  let batchStore: ReturnType<typeof createBatchStore> | undefined;
  function batches() {
    return (batchStore ??= createBatchStore(name, fail));
  }

  async function requireEditable(studentId: string) {
    ensureWritable();
    const student = await records.find(studentId);
    if (student.toStudent().status === 'archived')
      throw new Error('Restore this student before making changes.');
  }

  async function tuitions(studentId?: string): Promise<Tuition[]> {
    const groups = new Map((await batches().list()).map((item) => [item.id, item]));
    return (await batches().listMembers())
      .filter((item) => !studentId || item.studentId === studentId)
      .flatMap((item) => {
        const batch = item.batchId ? groups.get(item.batchId) : undefined;
        const terms = batch?.terms ?? item.terms;
        return terms ? [{ ...item, title: item.title ?? batch?.name ?? 'Tuition', terms }] : [];
      });
  }

  async function countedClasses(studentId: string) {
    const owner = new Map(
      (await schedules().list(studentId)).map((rule) => [rule.id, rule.enrollmentId]),
    );
    return (await schedules().listStudentAttendance(studentId))
      .filter((row) => countsAsClass(row.outcome))
      .map((row) => {
        const enrollmentId = owner.get(row.scheduleId);
        return {
          // A replacement keeps the original identity, so one lesson is never billed twice.
          id: row.scheduleId + '_' + (row.originalLocalDate ?? row.localDate),
          on: row.localDate,
          ...(enrollmentId ? { enrollmentId } : {}),
        };
      });
  }

  async function linkedGuardian(studentId: string, linkId: string) {
    const link = await links.find(linkId);
    if (link.studentId !== studentId)
      throw new Error('That guardian is not linked to this student.');
    return { link, guardian: await guardians.find(link.guardianId) };
  }

  const academicChanges = new Set<() => void>();
  function notifyAcademicChange() {
    for (const callback of academicChanges) callback();
  }

  const scheduleChanges = new Set<() => void>();
  function notifySchedulingChange() {
    for (const callback of scheduleChanges) callback();
  }

  const billingChanges = new Set<() => void>();
  function notifyBillingChange() {
    for (const callback of billingChanges) callback();
  }

  // Screens reload when another device's records arrive.
  const remoteChanges = new Set<() => void>();
  function reportingRemote(transport: SyncTransport): SyncTransport {
    return {
      ...transport,
      async pullChanges(args) {
        const result = await transport.pullChanges(args);
        if (
          'changes' in result &&
          Object.values(result.changes as Record<string, SyncTableChangeSet>).some(
            (table) => table.created.length + table.updated.length + table.deleted.length > 0,
          )
        )
          received = true;
        return result;
      },
    };
  }
  let received = false;
  function afterSync() {
    if (!received) return;
    received = false;
    for (const callback of remoteChanges) callback();
  }

  return {
    onRemoteChange(callback: () => void) {
      remoteChanges.add(callback);
      return () => {
        remoteChanges.delete(callback);
      };
    },
    readTeacher() {
      return batches().readTeacher();
    },
    async saveTeacher(details: TeacherDetails) {
      ensureWritable();
      await batches().saveTeacher(details);
      notifyBillingChange();
    },
    async pendingSyncStatus() {
      if (issue) return 'unknown' as const;
      const status = await readPendingChanges([
        () => hasUnsyncedChanges({ database: db }),
        () => schedules().hasPendingChanges(),
        () => billing().hasPendingChanges(),
        () => homework().hasPendingChanges(),
        () => syllabus().hasPendingChanges(),
        () => exams().hasPendingChanges(),
        () => batches().hasPendingChanges(),
      ]);
      return issue && status !== 'pending' ? ('unknown' as const) : status;
    },
    synchronize(transport: SyncTransport) {
      ensureWritable();
      return studentSync.synchronize(reportingRemote(transport)).then(afterSync);
    },
    listStudentSyncConflicts: studentSync.list,
    observeStudentSyncConflicts: studentSync.observe,
    resolveStudentSyncConflict(conflict: StudentSyncConflict, choice: 'local' | 'cloud') {
      ensureWritable();
      return studentSync.resolve(conflict, choice);
    },
    onSchedulingChange(callback: () => void) {
      scheduleChanges.add(callback);
      return () => {
        scheduleChanges.delete(callback);
      };
    },
    async synchronizeScheduling(parent: SyncTransport, child: SyncTransport) {
      await this.synchronize(parent);
      await this.synchronizeScheduleRecords(child);
    },
    synchronizeScheduleRecords(transport: SyncTransport) {
      ensureWritable();
      return schedules().synchronize(reportingRemote(transport)).then(afterSync);
    },
    synchronizeBatchRecords(transport: SyncTransport) {
      ensureWritable();
      return batches().synchronize(reportingRemote(transport)).then(afterSync);
    },
    onBillingChange(callback: () => void) {
      billingChanges.add(callback);
      scheduleChanges.add(callback);
      return () => {
        billingChanges.delete(callback);
        scheduleChanges.delete(callback);
      };
    },
    async synchronizeBilling(
      parent: SyncTransport,
      scheduling: SyncTransport,
      batch: SyncTransport,
      child: SyncTransport,
    ) {
      await this.synchronizeScheduling(parent, scheduling);
      // A stopped tuition must be known before this device issues invoices from its plans.
      await this.synchronizeBatchRecords(batch);
      await this.synchronizeBillingRecords(child);
    },
    synchronizeBillingRecords(transport: SyncTransport) {
      ensureWritable();
      return billing().synchronize(reportingRemote(transport)).then(afterSync);
    },
    synchronizeAcademicRecords(collection: AcademicCollection, transport: SyncTransport) {
      ensureWritable();
      switch (collection) {
        case 'local_homework':
          return homework().synchronize(reportingRemote(transport)).then(afterSync);
        case 'local_syllabus':
          return syllabus().synchronize(reportingRemote(transport)).then(afterSync);
        case 'local_exams':
          return exams().synchronize(reportingRemote(transport)).then(afterSync);
      }
    },
    onAcademicChange(callback: () => void) {
      academicChanges.add(callback);
      return () => {
        academicChanges.delete(callback);
      };
    },
    async synchronizeAcademic(
      parent: SyncTransport,
      transportFor: (scope: AcademicCollection) => SyncTransport,
    ) {
      // The server checks academic rows against their owning student's parent record.
      await this.synchronize(parent);
      for (const collection of ['local_homework', 'local_syllabus', 'local_exams'] as const)
        await this.synchronizeAcademicRecords(collection, transportFor(collection));
    },
    onStorageIssue(listener: (message: string) => void) {
      listeners.add(listener);
      if (issue) listener(issue);
      return () => {
        listeners.delete(listener);
      };
    },
    async readStudentProgress(studentId: string) {
      await records.find(studentId);
      const [examRows, homeworkRows, syllabusRows] = await Promise.all([
        exams().list(studentId),
        homework().list(studentId),
        syllabus().list(studentId),
      ]);
      return studentProgress(studentId, {
        exams: examRows,
        homework: homeworkRows,
        syllabus: syllabusRows,
      });
    },
    async listExams(studentId: string) {
      await records.find(studentId);
      return exams().list(studentId);
    },
    async addExam(input: ExamInput) {
      await studentSync.write(async () => {
        await requireEditable(input.studentId);
        await exams().add(input);
      });
      notifyAcademicChange();
    },
    async recordExamMarks(studentId: string, examId: string, result: ExamResult) {
      await studentSync.write(async () => {
        await requireEditable(studentId);
        await exams().recordMarks(studentId, examId, result);
      });
      notifyAcademicChange();
    },
    async listSyllabus(studentId: string) {
      await records.find(studentId);
      return syllabus().list(studentId);
    },
    async addSyllabusTopic(input: SyllabusInput) {
      await studentSync.write(async () => {
        await requireEditable(input.studentId);
        await syllabus().add(input);
      });
      notifyAcademicChange();
    },
    async updateSyllabusStatus(
      studentId: string,
      id: string,
      expected: SyllabusStatus,
      target: SyllabusStatus,
    ) {
      await studentSync.write(async () => {
        await requireEditable(studentId);
        await syllabus().updateStatus(studentId, id, expected, target);
      });
      notifyAcademicChange();
    },
    async listHomework(studentId: string) {
      await records.find(studentId);
      return homework().list(studentId);
    },
    async addHomework(input: HomeworkInput) {
      await studentSync.write(async () => {
        await requireEditable(input.studentId);
        await homework().add(input);
      });
      notifyAcademicChange();
    },
    async advanceHomework(studentId: string, id: string, expected: HomeworkStatus) {
      await studentSync.write(async () => {
        await requireEditable(studentId);
        await homework().advance(studentId, id, expected);
      });
      notifyAcademicChange();
    },
    onReminderInputsChanged(listener: () => void) {
      const clearStudent = db.experimentalSubscribe(['students'], listener);
      const clearSchedule = schedules().onReminderInputsChanged(listener);
      const clearBilling = billing().onReminderInputsChanged(listener);
      return () => {
        clearStudent();
        clearSchedule();
        clearBilling();
      };
    },
    async readLocalReminders(now: number, timezone: string) {
      const today = createWallClock(timezone).dateAt(now);
      const noon = Date.parse(today + 'T12:00:00Z');
      const day = 86_400_000;
      const [students, rules, moves, results, invoiceBalances] = await Promise.all([
        records.query().fetch(),
        schedules().list(),
        schedules().listReplacements(),
        schedules().listAttendance(noon - 2 * day, noon + 8 * day),
        billing().issuedBalances(today),
      ]);
      const activeIds = new Set(
        students
          .map((row) => row.toStudent())
          .filter((row) => row.status === 'active')
          .map((row) => row.id),
      );
      const days = Array.from({ length: 7 }, (_, index) => {
        const on = addCalendarDays(today, index);
        return {
          on,
          classes: dashboardAgenda(rules, moves, results, on, timezone, now).filter((row) =>
            activeIds.has(row.studentId),
          ),
        };
      });
      return planLocalReminders({ now, timezone, days, invoices: invoiceBalances });
    },
    async readMonthlyFinancialReport(month: string) {
      return billing().readMonthlyFinancialReport(month);
    },
    async readMonthlyFinancialReports(months: readonly string[]) {
      return billing().readMonthlyFinancialReports(months);
    },
    async readOutstandingBalances(today: string) {
      await this.catchUpActive(today);
      return billing().readOutstandingBalances(today);
    },
    async dashboardBalances(today: string) {
      await this.catchUpActive(today);
      return billing().dashboardBalances(today);
    },
    /** Issues what is due for every student, so totals are right before anyone is opened. */
    async catchUpActive(today: string) {
      for (const student of await this.list()) {
        // Pausing a student does not pause billing; only an archived record is left alone.
        if (student.status === 'archived') continue;
        // One student's bad record must not hide everyone else's balance.
        await this.catchUpInvoices(student.id, today).catch(() => {});
      }
    },
    async listExpenses() {
      return billing().listExpenses();
    },
    async correctExpense(input: ExpenseCorrection, today: string) {
      ensureWritable();
      const saved = await billing().correctExpense(input, today);
      if (saved) notifyBillingChange();
      return saved;
    },
    async appendExpense(input: ExpenseInput, today: string) {
      ensureWritable();
      const saved = await billing().appendExpense(input, today);
      if (saved) notifyBillingChange();
      return saved;
    },
    async readBillingStatement(studentId: string, today: string) {
      await records.find(studentId);
      return billing().readStatement(studentId, today);
    },
    async appendPayment(input: LedgerCommand) {
      const result = await studentSync.write(async () => {
        ensureWritable();
        // Historic payments can be recorded/reversed after the student is archived.
        await records.find(input.studentId);
        return billing().appendPayment(input);
      });
      if (result) notifyBillingChange();
      return result;
    },
    async listBillingPauses(studentId: string) {
      return billing().listPauses(studentId);
    },
    async addBillingPause(input: BillingPause) {
      const result = await studentSync.write(async () => {
        await requireEditable(input.studentId);
        return billing().addPause(input);
      });
      if (result) notifyBillingChange();
      return result;
    },
    async listBillingPlans(studentId: string) {
      return billing().listPlans(studentId);
    },
    async listInvoices(studentId: string) {
      return billing().listInvoices(studentId);
    },
    async addBillingPlan(studentId: string, values: BillingPlan) {
      const result = await studentSync.write(async () => {
        await requireEditable(studentId);
        return billing().addPlan(studentId, values);
      });
      if (result) notifyBillingChange();
      return result;
    },
    async catchUpInvoices(studentId: string, today: string) {
      const result = await studentSync.write(async () => {
        await requireEditable(studentId);
        const eligible = await countedClasses(studentId);
        const ends: Record<string, string> = {};
        for (const item of await tuitions(studentId))
          if (item.endedOn) ends[item.id] = item.endedOn;
        return billing().catchUp(studentId, eligible, today, ends);
      });
      if (result.created) notifyBillingChange();
      return result.invoices;
    },
    async listAttendance(from: number, through: number) {
      return schedules().listAttendance(from, through);
    },
    async listReplacements() {
      return schedules().listReplacements();
    },
    async moveSchedule(scheduleId: string, date: string, input: ReplacementInput) {
      const result = await studentSync.write(async () => {
        ensureWritable();
        return schedules().move(scheduleId, date, input);
      });
      notifySchedulingChange();
      return result;
    },
    async recordAttendance(
      scheduleId: string,
      date: string,
      values: AttendanceInput,
      expectedStartsAt: number,
    ) {
      const result = await studentSync.write(async () => {
        ensureWritable();
        const rules = await schedules().list();
        const rule = rules.find((item) => item.id === scheduleId);
        if (!rule) throw new Error('This schedule no longer exists.');
        const student = (await records.find(rule.studentId)).toStudent();
        return schedules().recordAttendance(
          scheduleId,
          student.id,
          student.fullName,
          date,
          values,
          expectedStartsAt,
        );
      });
      notifySchedulingChange();
      return result;
    },
    async listSchedules(studentId?: string) {
      return schedules().list(studentId);
    },
    async createSchedule(values: WeeklySchedule, timezone: string) {
      // Serializes schedule creation against archiving the same student.
      const result = await studentSync.write(async () => {
        await requireEditable(values.studentId);
        if (values.enrollmentId) return schedules().create(values, timezone);
        const open = (await tuitions(values.studentId)).filter((item) => !item.endedOn);
        const match =
          open.find((item) => item.title === values.title) ??
          open.find((item) => item.terms.timing.type === 'flexible') ??
          (open.length === 1 ? open[0] : undefined);
        return schedules().create(
          match
            ? { ...values, enrollmentId: match.id, countAbsent: match.terms.countAbsent }
            : values,
          timezone,
        );
      });
      notifySchedulingChange();
      return result;
    },
    async listBatches() {
      return batches().list();
    },
    async listBatchMembers() {
      return batches().listMembers();
    },
    async createBatch(values: BatchInput, timezone: string) {
      ensureWritable();
      const batch = batchInput.parse(values);
      const id = randomUUID();
      const shared = scheduleFromTerms(batch.terms, {
        studentId: 'batch',
        title: batch.name,
        startsOn: batch.startsOn,
        endsOn: batch.endsOn,
        batchId: id,
      });
      if (shared) {
        await schedules().assertFree(shared, timezone);
        // A batch without students has no class yet, so compare the saved batches too.
        for (const other of await batches().list()) {
          const rule = scheduleFromTerms(other.terms, {
            studentId: 'batch',
            title: other.name,
            startsOn: other.startsOn,
            endsOn: other.endsOn,
          });
          if (rule && weeklyRulesClash(shared, rule, timezone))
            throw new Error('This time overlaps the batch ' + other.name + '.');
        }
      }
      const created = await batches().create(id, batch);
      notifyBillingChange();
      return created;
    },
    listTuitions: tuitions,
    /** Counted classes of each tuition that promises a number per month. */
    async readClassProgress(studentId: string, today: string) {
      const [all, counted] = await Promise.all([tuitions(studentId), countedClasses(studentId)]);
      return new Map(
        all.flatMap((item) => {
          const perMonth = item.terms.classesPerMonth;
          if (!perMonth) return [];
          const dates = counted
            .filter((row) => all.length === 1 || row.enrollmentId === item.id)
            .map((row) => row.on);
          return [[item.id, classProgress(perMonth, item.joinedOn, today, dates)] as const];
        }),
      );
    },
    /** Creates the student's billing plan and class routine from a batch or their own terms. */
    async enroll(studentId: string, choice: Enrollment, timezone: string) {
      const prepared = await this.prepareEnrollment(studentId, choice, timezone);
      await this.addBillingPlan(studentId, prepared.plan);
      if (prepared.schedule) await this.createSchedule(prepared.schedule, timezone);
      await batches().addMember(prepared.member);
      notifyBillingChange();
      await this.refreshFee(studentId, prepared.plan.startsOn);
    },
    /** Shows the sum of the monthly fees the student currently pays. */
    async refreshFee(studentId: string, startsOn: string) {
      const monthly = (await tuitions(studentId)).filter(
        (item) => !item.endedOn && item.terms.payment.kind !== 'class-based',
      );
      const total = monthly.reduce(
        (sum, item) => sum + item.terms.payment.amountMinor - (item.discountMinor ?? 0),
        0,
      );
      await studentSync.write(async () => {
        const model = await records.find(studentId);
        await model.update((draft) => draft.setFee(monthly.length ? total : null, startsOn));
      });
    },
    /** Checks everything that can fail before anything is written. */
    async prepareEnrollment(studentId: string, choice: Enrollment, timezone: string) {
      ensureWritable();
      const id = randomUUID();
      let terms: TeachingTerms;
      let shape: { title: string; startsOn: string; endsOn: string | null; batchId?: string };
      let member: BatchMember;
      if ('batchId' in choice) {
        const batch = (await batches().list()).find((item) => item.id === choice.batchId);
        if (!batch) throw new Error('Choose a batch.');
        const joined = (await batches().listMembers()).some(
          (item) => item.studentId === studentId && item.batchId === batch.id && !item.endedOn,
        );
        if (joined) throw new Error('This student is already in this batch.');
        const startsOn = choice.joinedOn > batch.startsOn ? choice.joinedOn : batch.startsOn;
        if (batch.endsOn && startsOn > batch.endsOn)
          throw new Error('This batch ends before the joining date.');
        terms = batch.terms;
        shape = { title: batch.name, startsOn, endsOn: batch.endsOn, batchId: batch.id };
        member = {
          id,
          studentId,
          batchId: batch.id,
          title: batch.name,
          joinedOn: startsOn,
          ...(choice.discountMinor ? { discountMinor: choice.discountMinor } : {}),
        };
      } else {
        terms = teachingTerms.parse(choice.terms);
        shape = { title: choice.title, startsOn: choice.startsOn, endsOn: choice.endsOn };
        member = { id, studentId, title: choice.title, joinedOn: choice.startsOn, terms };
      }
      if (shape.endsOn && shape.endsOn < shape.startsOn)
        throw new Error('The last date must be on or after the first date.');
      const plan = planFromTerms(terms, randomUUID(), shape.startsOn, shape.endsOn, {
        enrollmentId: id,
        discountMinor: member.discountMinor ?? 0,
      });
      const schedule = scheduleFromTerms(terms, { studentId, ...shape, enrollmentId: id });
      if (schedule) await schedules().assertFree(schedule, timezone);
      return { plan, schedule, member };
    },
    /** Stops a tuition: no class after the last day, and no billing cycle that starts later. */
    async endTuition(tuitionId: string, lastDay: string) {
      ensureWritable();
      const item = (await tuitions()).find((row) => row.id === tuitionId);
      if (!item) throw new Error('That tuition no longer exists.');
      if (lastDay < item.joinedOn) throw new Error('The last day is before the joining date.');
      await studentSync.write(async () => schedules().endRoutines(item.id, lastDay));
      const { terms, ...saved } = item;
      await batches().updateMember({
        ...saved,
        endedOn: lastDay,
        ...(item.batchId ? {} : { terms }),
      });
      await this.refreshFee(item.studentId, item.joinedOn);
      notifySchedulingChange();
    },
    /** A new discount applies from a date; issued invoices stay as they are. */
    async changeDiscount(tuitionId: string, discountMinor: number, from: string) {
      const item = (await tuitions()).find((row) => row.id === tuitionId);
      if (!item) throw new Error('That tuition no longer exists.');
      // The last day of the tuition carries over to the new version.
      const latest = (await billing().listPlans(item.studentId)).find(
        (row) => row.enrollmentId === item.id,
      );
      const plan = planFromTerms(item.terms, randomUUID(), from, latest?.endsOn ?? null, {
        enrollmentId: item.id,
        discountMinor,
      });
      await this.addBillingPlan(item.studentId, plan);
      const { terms, ...saved } = item;
      await batches().updateMember({
        ...saved,
        discountMinor,
        ...(item.batchId ? {} : { terms }),
      });
      await this.refreshFee(item.studentId, item.joinedOn);
      notifyBillingChange();
    },
    /** New fee or class time for a batch, applied to every current member from a date. */
    async updateBatch(batchId: string, values: TeachingTerms, from: string, timezone: string) {
      ensureWritable();
      const terms = teachingTerms.parse(values);
      const batch = (await batches().list()).find((item) => item.id === batchId);
      if (!batch) throw new Error('Choose a batch.');
      const moved = JSON.stringify(batch.terms.timing) !== JSON.stringify(terms.timing);
      const priced =
        JSON.stringify(batch.terms.payment) !== JSON.stringify(terms.payment) ||
        batch.terms.countAbsent !== terms.countAbsent;
      const members = (await tuitions()).filter(
        (item) => item.batchId === batchId && !item.endedOn,
      );
      const shape = (item: Tuition) => ({
        studentId: item.studentId,
        title: batch.name,
        startsOn: from > item.joinedOn ? from : item.joinedOn,
        endsOn: batch.endsOn,
        batchId,
        enrollmentId: item.id,
      });
      // Everything that can refuse is checked before the first record changes.
      for (const item of members) {
        const plans = (await billing().listPlans(item.studentId)).filter(
          (plan) => plan.enrollmentId === item.id,
        );
        if (priced && plans.some((plan) => plan.startsOn >= shape(item).startsOn))
          throw new Error('Choose a later date than the last change of this batch.');
        const next = moved ? scheduleFromTerms(terms, shape(item)) : null;
        if (next) await schedules().assertFree(next, timezone);
      }
      await batches().updateTerms(batchId, terms);
      for (const item of members) {
        const start = shape(item).startsOn;
        if (priced)
          await this.addBillingPlan(
            item.studentId,
            planFromTerms(terms, randomUUID(), start, batch.endsOn, {
              enrollmentId: item.id,
              discountMinor: item.discountMinor ?? 0,
            }),
          );
        if (moved) {
          await studentSync.write(async () =>
            schedules().endRoutines(item.id, addCalendarDays(start, -1)),
          );
          const next = scheduleFromTerms(terms, shape(item));
          if (next) await this.createSchedule(next, timezone);
        }
        await this.refreshFee(item.studentId, item.joinedOn);
      }
      notifyBillingChange();
    },
    async list() {
      const found = await records.query(Q.sortBy('full_name', Q.asc)).fetch();
      return found.map((model) => model.toStudent());
    },
    async create(values: StudentCreate) {
      const input = studentCreate.parse(values);
      return studentSync.write(async () => {
        ensureWritable();
        const model = await records.create((draft) => {
          draft.setFields(input);
          draft.setStatus('active');
        });
        return model.id;
      });
    },
    async update(id: string, values: StudentCreate) {
      const input = studentCreate.parse(values);
      await studentSync.write(async () => {
        ensureWritable();
        const model = await records.find(id);
        if (model.toStudent().status === 'archived')
          throw new Error('Restore this student before editing.');
        await model.update((draft) => draft.setFields(input));
      });
    },
    async listGuardians(studentId: string) {
      return db.read(async () => {
        await records.find(studentId);
        const found = await links.query(Q.where('student_id', studentId)).fetch();
        return Promise.all(
          found.map(async (link): Promise<LocalGuardian> => {
            const guardian = await guardians.find(link.guardianId);
            return {
              id: link.id,
              fullName: guardian.fullName,
              phone: guardian.phone,
              relationship: link.relationship,
            };
          }),
        );
      });
    },
    async saveGuardian(studentId: string, values: GuardianCreate, linkId?: string) {
      const input = guardianCreate.parse(values);
      await studentSync.write(async () => {
        await requireEditable(studentId);
        if (linkId) {
          const { link, guardian } = await linkedGuardian(studentId, linkId);
          await db.batch(
            guardian.prepareUpdate((draft) => draft.setFields(input)),
            link.prepareUpdate((draft) =>
              draft.setFields(studentId, guardian.id, input.relationship),
            ),
          );
        } else {
          const guardian = guardians.prepareCreate((draft) => draft.setFields(input));
          const link = links.prepareCreate((draft) =>
            draft.setFields(studentId, guardian.id, input.relationship),
          );
          await db.batch(guardian, link);
        }
      });
    },
    async removeGuardian(studentId: string, linkId: string) {
      await studentSync.write(async () => {
        await requireEditable(studentId);
        const { link, guardian } = await linkedGuardian(studentId, linkId);
        const linkCount = await links.query(Q.where('guardian_id', guardian.id)).fetchCount();
        await db.batch(
          link.prepareMarkAsDeleted(),
          ...(linkCount === 1 ? [guardian.prepareMarkAsDeleted()] : []),
        );
      });
    },
    async setStatus(id: string, status: Exclude<Status, 'archived'>) {
      await studentSync.write(async () => {
        await requireEditable(id);
        const model = await records.find(id);
        await model.update((draft) => draft.setStatus(status));
      });
    },
    async setArchived(id: string, archived: boolean) {
      await studentSync.write(async () => {
        ensureWritable();
        const model = await records.find(id);
        await model.update((draft) => draft.setStatus(archived ? 'archived' : 'active'));
      });
    },
  };
}

// A root document holds its own account's lease until the document closes. This
// avoids stale Loki instances when users visit another tab or switch accounts.
const stores = new Map<string, Promise<StudentStore>>();

export function openStudentStore(tutorId: string): Promise<StudentStore> {
  if (!tutorId) return Promise.reject(new Error('A tutor workspace is required.'));
  const cached = stores.get(tutorId);
  if (cached) return cached;
  const opened = withWorkspaceLease(tutorId, createStudentStore);
  stores.set(tutorId, opened);
  void opened.catch(() => stores.delete(tutorId));
  return opened;
}
