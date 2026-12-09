import { getTableConfig } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { guardians, studentGuardians, students, userSettings } from './schema.ts';

describe('TutorFlow tenant schema', () => {
  it('uses tutor-scoped primary keys for client-generated record IDs', () => {
    for (const table of [students, guardians, studentGuardians]) {
      const [key] = getTableConfig(table).primaryKeys;
      expect(key.columns.map((column) => column.name)).toEqual(['tutor_id', 'id']);
    }
  });

  it('pairs every relationship with the same tutor ID and restricts deletion', () => {
    const relations = getTableConfig(studentGuardians)
      .foreignKeys.filter((key) => key.reference().columns.length > 1)
      .map((key) => ({
        from: key.reference().columns.map((column) => column.name),
        to: key.reference().foreignColumns.map((column) => column.name),
        onDelete: key.onDelete,
      }));
    expect(relations).toEqual([
      { from: ['tutor_id', 'student_id'], to: ['tutor_id', 'id'], onDelete: 'restrict' },
      { from: ['tutor_id', 'guardian_id'], to: ['tutor_id', 'id'], onDelete: 'restrict' },
    ]);
  });

  it('starts with Bangladesh timezone and currency defaults', () => {
    expect(userSettings.timezone.default).toBe('Asia/Dhaka');
    expect(userSettings.currency.default).toBe('BDT');
  });
});
