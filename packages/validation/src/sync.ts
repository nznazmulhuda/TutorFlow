import { z } from 'zod';
import { enrollmentDate, minorUnits } from './common.ts';
import { guardianCreate, studentCreate, studentStatuses } from './students.ts';

export const syncCollections = ['students', 'guardians', 'student_guardians'] as const;
export const syncRecordId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
export const syncCursor = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const name = z.string().trim().min(1).max(120);
const studentWire = z
  .strictObject({
    id: syncRecordId,
    full_name: name,
    phone: studentCreate.shape.phone,
    institution: studentCreate.shape.institution,
    grade: studentCreate.shape.grade,
    address: studentCreate.shape.address,
    enrollment_date: enrollmentDate.nullable(),
    monthly_fee_minor: minorUnits.nullable(),
    notes: studentCreate.shape.notes,
    status: z.enum(studentStatuses),
  })
  .required();
const guardianWire = z
  .strictObject({
    id: syncRecordId,
    full_name: name,
    phone: guardianCreate.shape.phone,
  })
  .required();
const guardianLinkWire = z
  .strictObject({
    id: syncRecordId,
    student_id: syncRecordId,
    guardian_id: syncRecordId,
    relationship: guardianCreate.shape.relationship,
  })
  .required();

function changesFor<T extends z.ZodType<{ id: string }>>(record: T) {
  const wire = z.preprocess((input) => {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) return input;
    // Native Watermelon metadata is not editable domain data and is never persisted by the server.
    const fields = { ...input };
    Reflect.deleteProperty(fields, '_status');
    Reflect.deleteProperty(fields, '_changed');
    return fields;
  }, record);
  return z
    .strictObject({
      created: z.array(wire).max(250),
      updated: z.array(wire).max(250),
      deleted: z.array(syncRecordId).max(250),
    })
    .refine(({ created, updated, deleted }) => {
      const ids = [
        ...created.map((value) => value.id),
        ...updated.map((value) => value.id),
        ...deleted,
      ];
      return new Set(ids).size === ids.length;
    }, 'The batch has duplicate record IDs');
}

export const syncPushInput = z.strictObject({
  lastPulledAt: syncCursor.min(1),
  changes: z.strictObject({
    students: changesFor(studentWire),
    guardians: changesFor(guardianWire),
    student_guardians: changesFor(guardianLinkWire),
  }),
});

export const syncMigration = z
  .strictObject({
    from: z.literal(1),
    tables: z.array(z.enum(['guardians', 'student_guardians'])).max(2),
    columns: z.tuple([]),
  })
  .refine((value) => new Set(value.tables).size === value.tables.length);

export type SyncPush = z.output<typeof syncPushInput>;
export type StudentWire = z.output<typeof studentWire>;
export type GuardianWire = z.output<typeof guardianWire>;
export type GuardianLinkWire = z.output<typeof guardianLinkWire>;

export const syncPullQuery = z.strictObject({
  lastPulledAt: z
    .string()
    .max(16)
    .regex(/^[0-9]+$/)
    .transform(Number)
    .pipe(syncCursor)
    .optional(),
  schemaVersion: z.literal('2'),
  migration: z
    .string()
    .max(1024)
    .transform((value) => {
      try {
        const parsed: unknown = JSON.parse(value);
        return parsed;
      } catch {
        return value;
      }
    })
    .pipe(syncMigration.nullable())
    .optional(),
});

export const syncPullOutput = z.strictObject({
  timestamp: syncCursor.min(1),
  changes: z.strictObject({
    students: z.strictObject({
      created: z.array(studentWire),
      updated: z.array(studentWire),
      deleted: z.array(syncRecordId),
    }),
    guardians: z.strictObject({
      created: z.array(guardianWire),
      updated: z.array(guardianWire),
      deleted: z.array(syncRecordId),
    }),
    student_guardians: z.strictObject({
      created: z.array(guardianLinkWire),
      updated: z.array(guardianLinkWire),
      deleted: z.array(syncRecordId),
    }),
  }),
});
