import { z } from 'zod';
import { examSnapshot } from './exams.ts';
import { homeworkSnapshot } from './homework.ts';
import { syllabusSnapshot } from './syllabus.ts';
import { syncCursor, syncRecordId } from './sync.ts';

export const academicCollection = z.enum(['local_homework', 'local_syllabus', 'local_exams']);
export type AcademicCollection = z.infer<typeof academicCollection>;
const snapshots = {
  local_homework: homeworkSnapshot,
  local_syllabus: syllabusSnapshot,
  local_exams: examSnapshot,
};
const rawRow = z.preprocess(
  (value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    const fields = { ...value };
    Reflect.deleteProperty(fields, '_status');
    Reflect.deleteProperty(fields, '_changed');
    return fields;
  },
  z.strictObject({ id: syncRecordId, student_id: syncRecordId, snapshot: z.string().max(12_000) }),
);
export type AcademicWire = z.output<typeof rawRow>;

export function parseAcademicRow(
  collection: AcademicCollection,
  value: unknown,
): AcademicWire | null {
  const raw = rawRow.safeParse(value);
  if (!raw.success) return null;
  try {
    const snapshot = snapshots[collection].safeParse(JSON.parse(raw.data.snapshot));
    if (!snapshot.success || snapshot.data.studentId !== raw.data.student_id) return null;
    return { ...raw.data, snapshot: JSON.stringify(snapshot.data) };
  } catch {
    return null;
  }
}

const changeSchema = z.strictObject({
  created: z.array(rawRow).max(250),
  updated: z.array(rawRow).max(250),
  deleted: z.array(syncRecordId).max(250),
});
const feedback = z.strictObject({ timestamp: syncCursor.min(1), changes: changeSchema });
const push = z.strictObject({ lastPulledAt: syncCursor.min(1), changes: changeSchema });
export type AcademicChangeSet = z.output<typeof changeSchema>;
export type AcademicPush = z.output<typeof push>;
export type AcademicPullResult = z.output<typeof feedback>;

function normalize(
  collection: AcademicCollection,
  changes: AcademicChangeSet,
): AcademicChangeSet | null {
  const created: AcademicWire[] = [];
  const updated: AcademicWire[] = [];
  const ids = new Set<string>();
  for (const [group, output] of [
    [changes.created, created],
    [changes.updated, updated],
  ] as const) {
    for (const raw of group) {
      const clean = parseAcademicRow(collection, raw);
      if (!clean || ids.has(clean.id)) return null;
      ids.add(clean.id);
      output.push(clean);
    }
  }
  for (const id of changes.deleted) {
    if (ids.has(id)) return null;
    ids.add(id);
  }
  return { created, updated, deleted: changes.deleted };
}

export function parseAcademicPush(
  collection: AcademicCollection,
  value: unknown,
): AcademicPush | null {
  const input = push.safeParse(value);
  if (!input.success) return null;
  const changes = normalize(collection, input.data.changes);
  return changes ? { lastPulledAt: input.data.lastPulledAt, changes } : null;
}

export function parseAcademicPullResult(
  collection: AcademicCollection,
  value: unknown,
): AcademicPullResult | null {
  const output = feedback.safeParse(value);
  if (!output.success) return null;
  const changes = normalize(collection, output.data.changes);
  return changes ? { timestamp: output.data.timestamp, changes } : null;
}

export const academicPullQuery = z.strictObject({
  schemaVersion: z.literal('1'),
  lastPulledAt: z
    .string()
    .max(16)
    .regex(/^[0-9]+$/)
    .transform(Number)
    .pipe(syncCursor)
    .optional(),
});
