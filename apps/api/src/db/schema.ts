import { studentStatuses } from '@tutorflow/validation';
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const studentStatus = pgEnum('student_status', studentStatuses);

export const users = pgTable('users', {
  id: text('id').primaryKey(), // UID from the verified Firebase token.
  displayName: text('display_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

function tutorId() {
  return text('tutor_id')
    .notNull()
    .references(() => users.id, { onDelete: 'restrict' });
}

function updatedAt() {
  return timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();
}

export const userSettings = pgTable(
  'user_settings',
  {
    tutorId: tutorId().primaryKey(),
    timezone: text('timezone').notNull().default('Asia/Dhaka'),
    currency: text('currency').notNull().default('BDT'),
    updatedAt: updatedAt(),
  },
  (row) => [check('user_settings_currency', sql`${row.currency} = 'BDT'`)],
);

export const students = pgTable(
  'students',
  {
    tutorId: tutorId(),
    id: text('id').notNull(),
    fullName: text('full_name').notNull(),
    phone: text('phone'),
    institution: text('institution'),
    grade: text('grade'),
    address: text('address'),
    enrollmentDate: date('enrollment_date'),
    monthlyFeeMinor: bigint('monthly_fee_minor', { mode: 'number' }),
    notes: text('notes'),
    status: studentStatus('status').notNull().default('active'),
    updatedAt: updatedAt(),
  },
  (row) => [
    primaryKey({ columns: [row.tutorId, row.id] }),
    index('students_status_by_tutor').on(row.tutorId, row.status),
    check('students_nonblank_name', sql`char_length(btrim(${row.fullName})) > 0`),
    check('students_safe_fee', sql`${row.monthlyFeeMinor} between 0 and 9007199254740991`),
  ],
);

export const guardians = pgTable(
  'guardians',
  {
    tutorId: tutorId(),
    id: text('id').notNull(),
    fullName: text('full_name').notNull(),
    phone: text('phone'),
    updatedAt: updatedAt(),
  },
  (row) => [
    primaryKey({ columns: [row.tutorId, row.id] }),
    check('guardians_nonblank_name', sql`char_length(btrim(${row.fullName})) > 0`),
  ],
);

export const studentGuardians = pgTable(
  'student_guardians',
  {
    tutorId: tutorId(),
    id: text('id').notNull(),
    studentId: text('student_id').notNull(),
    guardianId: text('guardian_id').notNull(),
    relationship: text('relationship'),
    updatedAt: updatedAt(),
  },
  (row) => [
    primaryKey({ columns: [row.tutorId, row.id] }),
    // Including tutor_id in both references prevents cross-tutor membership.
    foreignKey({
      name: 'student_guardians_student_tenant_fk',
      columns: [row.tutorId, row.studentId],
      foreignColumns: [students.tutorId, students.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'student_guardians_guardian_tenant_fk',
      columns: [row.tutorId, row.guardianId],
      foreignColumns: [guardians.tutorId, guardians.id],
    }).onDelete('restrict'),
    uniqueIndex('student_guardians_pair').on(row.tutorId, row.studentId, row.guardianId),
    index('student_guardians_by_guardian').on(row.tutorId, row.guardianId),
  ],
);

export const syncClocks = pgTable('sync_clocks', {
  tutorId: tutorId().primaryKey(),
  revision: bigint('revision', { mode: 'number' }).notNull().default(1),
});

export const syncRecordVersions = pgTable(
  'sync_record_versions',
  {
    tutorId: tutorId(),
    collection: text('collection').notNull(),
    recordId: text('record_id').notNull(),
    createdRevision: bigint('created_revision', { mode: 'number' }).notNull(),
    revision: bigint('revision', { mode: 'number' }).notNull(),
    deleted: boolean('deleted').notNull().default(false),
  },
  (row) => [
    primaryKey({ columns: [row.tutorId, row.collection, row.recordId] }),
    index('sync_versions_by_tutor_and_revision').on(row.tutorId, row.revision),
    check('sync_versions_revisions_ordered', sql`${row.createdRevision} <= ${row.revision}`),
  ],
);

export const syncReceipts = pgTable(
  'sync_receipts',
  {
    tutorId: tutorId(),
    hash: text('hash').notNull(),
  },
  (row) => [primaryKey({ columns: [row.tutorId, row.hash] })],
);

export const academicSyncEntries = pgTable(
  'academic_sync_entries',
  {
    tutorId: tutorId(),
    collection: text('collection').notNull(),
    id: text('id').notNull(),
    studentId: text('student_id').notNull(),
    snapshot: jsonb('snapshot').notNull(),
  },
  (row) => [
    primaryKey({ columns: [row.tutorId, row.collection, row.id] }),
    foreignKey({
      name: 'academic_sync_entries_student_tenant_fk',
      columns: [row.tutorId, row.studentId],
      foreignColumns: [students.tutorId, students.id],
    }).onDelete('restrict'),
    index('academic_sync_entries_by_student').on(row.tutorId, row.studentId, row.collection),
    check(
      'academic_sync_entries_collection',
      sql`${row.collection} in ('local_homework', 'local_syllabus', 'local_exams')`,
    ),
  ],
);

export const weeklyScheduleSyncEntries = pgTable(
  'weekly_schedule_sync_entries',
  {
    tutorId: tutorId(),
    id: text('id').notNull(),
    studentId: text('student_id').notNull(),
    timezone: text('timezone').notNull(),
    rule: jsonb('rule').notNull(),
  },
  (row) => [
    primaryKey({ columns: [row.tutorId, row.id] }),
    foreignKey({
      name: 'weekly_schedule_sync_student_tenant_fk',
      columns: [row.tutorId, row.studentId],
      foreignColumns: [students.tutorId, students.id],
    }).onDelete('restrict'),
    index('weekly_schedule_sync_by_student').on(row.tutorId, row.studentId),
    check('weekly_schedule_sync_dhaka_only', sql`${row.timezone} = 'Asia/Dhaka'`),
  ],
);

export const scheduleOccurrenceSyncEntries = pgTable(
  'schedule_occurrence_sync_entries',
  {
    tutorId: tutorId(),
    collection: text('collection').notNull(),
    id: text('id').notNull(),
    scheduleId: text('schedule_id').notNull(),
    occurrenceKey: text('occurrence_key').notNull(),
    wire: jsonb('wire').notNull(),
  },
  (row) => [
    primaryKey({ columns: [row.tutorId, row.collection, row.id] }),
    foreignKey({
      name: 'schedule_occurrence_sync_schedule_tenant_fk',
      columns: [row.tutorId, row.scheduleId],
      foreignColumns: [weeklyScheduleSyncEntries.tutorId, weeklyScheduleSyncEntries.id],
    }).onDelete('restrict'),
    uniqueIndex('schedule_occurrence_sync_unique_origin').on(
      row.tutorId,
      row.collection,
      row.occurrenceKey,
    ),
    check(
      'schedule_occurrence_sync_collection',
      sql`${row.collection} in ('class_replacements', 'class_attendance')`,
    ),
  ],
);

export const billingSyncEntries = pgTable(
  'billing_sync_entries',
  {
    tutorId: tutorId(),
    collection: text('collection').notNull(),
    id: text('id').notNull(),
    studentId: text('student_id').notNull(),
    businessKey: text('business_key').notNull(),
    position: integer('position').notNull().default(0),
    snapshot: jsonb('snapshot').notNull(),
  },
  (row) => [
    primaryKey({ columns: [row.tutorId, row.collection, row.id] }),
    foreignKey({
      name: 'billing_sync_student_tenant_fk',
      columns: [row.tutorId, row.studentId],
      foreignColumns: [students.tutorId, students.id],
    }).onDelete('restrict'),
    uniqueIndex('billing_sync_unique_business_key').on(
      row.tutorId,
      row.collection,
      row.studentId,
      row.businessKey,
    ),
    check(
      'billing_sync_collection',
      sql`${row.collection} in ('local_billing_plans', 'local_billing_invoices', 'local_billing_pauses', 'local_payment_ledger')`,
    ),
  ],
);

export const billingExpenseSyncEntries = pgTable(
  'billing_expense_sync_entries',
  {
    tutorId: tutorId(),
    id: text('id').notNull(),
    position: integer('position').notNull(),
    reversalOf: text('reversal_of'),
    snapshot: jsonb('snapshot').notNull(),
  },
  (row) => [
    primaryKey({ columns: [row.tutorId, row.id] }),
    foreignKey({
      name: 'billing_expense_reversal_tenant_fk',
      columns: [row.tutorId, row.reversalOf],
      foreignColumns: [row.tutorId, row.id],
    }).onDelete('restrict'),
    uniqueIndex('billing_expense_reversed_once').on(row.tutorId, row.reversalOf),
  ],
);

/** Batches, batch members and the teacher's details: editable rows, one snapshot each. */
export const workspaceSyncEntries = pgTable(
  'workspace_sync_entries',
  {
    tutorId: tutorId(),
    collection: text('collection').notNull(),
    id: text('id').notNull(),
    snapshot: jsonb('snapshot').notNull(),
  },
  (row) => [
    primaryKey({ columns: [row.tutorId, row.collection, row.id] }),
    check(
      'workspace_sync_collection',
      sql`${row.collection} in ('batches', 'batch_members', 'teacher_details')`,
    ),
  ],
);
