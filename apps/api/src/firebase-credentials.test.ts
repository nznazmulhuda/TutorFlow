import { expect, test } from 'vitest';
import { parseHostedFirebaseServiceAccount } from './firebase-credentials.ts';

const config = {
  type: 'service_account',
  project_id: 'fixture-dev',
  client_email: 'fixture@fixture-dev.iam.gserviceaccount.com',
  private_key: ['-----BEGIN PRIVATE KEY-----', 'placeholder', '-----END PRIVATE KEY-----', ''].join(
    '\n',
  ),
};
test('uses only the expected Firebase project and required service account fields', () => {
  expect(
    parseHostedFirebaseServiceAccount(
      JSON.stringify({ ...config, other: 'ignore' }),
      'fixture-dev',
    ),
  ).toEqual({
    projectId: 'fixture-dev',
    clientEmail: config.client_email,
    privateKey: config.private_key,
  });
  expect(() => parseHostedFirebaseServiceAccount(JSON.stringify(config), 'fixture-prod')).toThrow(
    'Invalid hosted Firebase Admin configuration.',
  );
});
test('rejects unexpected credential formats and never reveals supplied data in errors', () => {
  for (const raw of [
    '{"private_key":"synthetic-sensitive',
    JSON.stringify({ ...config, private_key: 'synthetic-sensitive' }),
    JSON.stringify({ ...config, type: 'authorized_user' }),
  ]) {
    expect(() => parseHostedFirebaseServiceAccount(raw, 'fixture-dev')).toThrow(
      /^Invalid hosted Firebase Admin configuration\.$/,
    );
  }
});
