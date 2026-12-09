import type { ServiceAccount } from 'firebase-admin/app';

const invalid = () => new Error('Invalid hosted Firebase Admin configuration.');

export function parseHostedFirebaseServiceAccount(
  raw: string,
  expectedProjectId: string,
): ServiceAccount {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    // Never propagate JSON parser errors, which may include credential contents.
    throw invalid();
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const fields = value as Record<string, unknown>;
  const { project_id, private_key, client_email, type } = fields;
  if (
    type !== 'service_account' ||
    !expectedProjectId ||
    project_id !== expectedProjectId ||
    typeof client_email !== 'string' ||
    !/^[^\s@]+@[^\s@]+\.gserviceaccount\.com$/.test(client_email) ||
    typeof private_key !== 'string' ||
    !private_key.startsWith('-----BEGIN PRIVATE KEY-----\n') ||
    !private_key.trimEnd().endsWith('-----END PRIVATE KEY-----')
  ) {
    throw invalid();
  }
  return { projectId: expectedProjectId, clientEmail: client_email, privateKey: private_key };
}
