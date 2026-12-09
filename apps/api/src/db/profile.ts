import { sql, type SQL } from 'drizzle-orm';

export type TutorProfile = {
  displayName: string;
  timezone: string;
  currency: 'BDT';
};

export type TutorProfileRepository = {
  get(tutorId: string): Promise<TutorProfile | null>;
  save(tutorId: string, profile: TutorProfile): Promise<TutorProfile>;
};

type Row = Record<string, unknown>;

function profileRow(row: Row): TutorProfile {
  const { displayName, timezone, currency } = row;
  if (typeof displayName !== 'string' || typeof timezone !== 'string' || currency !== 'BDT') {
    throw new Error('PROFILE_DATA_INVALID');
  }
  return { displayName, timezone, currency };
}

export function tutorProfileRepository(
  execute: (query: SQL) => PromiseLike<{ rows: Row[] }>,
): TutorProfileRepository {
  return {
    async get(tutorId) {
      const { rows } = await execute(tutorProfileStatements.get(tutorId));
      return rows[0] ? profileRow(rows[0]) : null;
    },
    async save(tutorId, profile) {
      const { rows } = await execute(tutorProfileStatements.save(tutorId, profile));
      if (!rows[0]) throw new Error('PROFILE_WRITE_INCOMPLETE');
      return profileRow(rows[0]);
    },
  };
}

const tutorProfileStatements = {
  get(tutorId: string) {
    return sql`
      SELECT u.display_name AS "displayName", s.timezone, s.currency
      FROM users u INNER JOIN user_settings s ON s.tutor_id = u.id
      WHERE u.id = ${tutorId}
    `;
  },
  save(tutorId: string, profile: TutorProfile) {
    // Keep the profile and its settings atomic, including on the Neon HTTP driver.
    return sql`
      WITH owner AS (
        INSERT INTO users (id, display_name) VALUES (${tutorId}, ${profile.displayName})
        ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name
        RETURNING id, display_name
      ), preferences AS (
        INSERT INTO user_settings (tutor_id, timezone, currency)
        SELECT id, ${profile.timezone}, ${profile.currency} FROM owner
        ON CONFLICT (tutor_id) DO UPDATE SET
          timezone = EXCLUDED.timezone,
          currency = EXCLUDED.currency,
          updated_at = NOW()
        RETURNING tutor_id, timezone, currency
      )
      SELECT owner.display_name AS "displayName", preferences.timezone, preferences.currency
      FROM owner INNER JOIN preferences ON preferences.tutor_id = owner.id
    `;
  },
};
