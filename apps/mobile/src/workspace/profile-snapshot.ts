import { tutorProfileInput, type TutorProfile } from '@tutorflow/validation';

const maxAgeMs = 7 * 24 * 60 * 60 * 1000;

export function readProfileSnapshot(raw: string | null, now = Date.now()): TutorProfile | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || !value || !('checkedAt' in value) || !('profile' in value))
      return null;
    const { checkedAt, profile } = value;
    if (
      typeof checkedAt !== 'number' ||
      !Number.isSafeInteger(checkedAt) ||
      checkedAt > now ||
      now - checkedAt > maxAgeMs
    )
      return null;
    const result = tutorProfileInput.required().safeParse(profile);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
