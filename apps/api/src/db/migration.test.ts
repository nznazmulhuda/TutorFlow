import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe('TutorFlow PostgreSQL migration (isolated fixture)', () => {
  const fixture = new PGlite();

  beforeAll(async () => {
    await migrate(drizzle(fixture), {
      migrationsFolder: fileURLToPath(new URL('../../drizzle/', import.meta.url)),
    });
    await fixture.exec(`
      insert into users (id, display_name) values ('tutor-a', 'Tutor A'), ('tutor-b', 'Tutor B');
      insert into user_settings (tutor_id) values ('tutor-a');
      insert into students (id, tutor_id, full_name)
        values ('student-1', 'tutor-a', 'Student A'), ('student-1', 'tutor-b', 'Student B');
      insert into guardians (id, tutor_id, full_name)
        values ('guardian-a', 'tutor-a', 'Guardian A'), ('guardian-b', 'tutor-b', 'Guardian B');
    `);
  }, 30_000);

  afterAll(async () => {
    await fixture.close();
  });

  it('applies the migration to an empty PostgreSQL instance and sets local defaults', async () => {
    const { rows } = await fixture.query(
      "select timezone, currency from user_settings where tutor_id = 'tutor-a'",
    );
    expect(rows).toEqual([{ timezone: 'Asia/Dhaka', currency: 'BDT' }]);
  });

  it('allows a valid tenant link but rejects a different tenant and duplicate links', async () => {
    const sql =
      'insert into student_guardians (id, tutor_id, student_id, guardian_id) values ($1, $2, $3, $4)';
    await expect(
      fixture.query(sql, ['link-cross', 'tutor-a', 'student-1', 'guardian-b']),
    ).rejects.toMatchObject({ code: '23503' });
    await fixture.query(sql, ['link-valid', 'tutor-a', 'student-1', 'guardian-a']);
    await expect(
      fixture.query(sql, ['link-repeat', 'tutor-a', 'student-1', 'guardian-a']),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('rejects negative tuition in the database', async () => {
    await expect(
      fixture.query(
        "update students set monthly_fee_minor = -1 where id = 'student-1' and tutor_id = 'tutor-a'",
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });
});
