import assert from 'node:assert/strict';
import test from 'node:test';
import { validateAndroidPreviewConfig, verifyDevApi } from './check-android-preview.mjs';

const valid = {
  EXPO_PUBLIC_FIREBASE_API_KEY: 'synthetic-public-key-00000',
  EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'fixture.firebaseapp.com',
  EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'fixture-android',
  EXPO_PUBLIC_FIREBASE_APP_ID: '1:1234:web:aabbcc',
  EXPO_PUBLIC_TUTORFLOW_API_ORIGIN: 'https://dev.example.com',
  TUTORFLOW_ANDROID_TEST_API_ORIGIN: 'https://dev.example.com',
  EXPO_PUBLIC_TUTORFLOW_SYNC_ENABLED: '0',
};
test('accepts matched HTTPS dev config and defaults to no live sync', () => {
  assert.deepEqual(validateAndroidPreviewConfig(valid), {
    errors: [],
    sync: false,
    origin: 'https://dev.example.com',
  });
});
test('rejects mismatched, local, private, credential-bearing or unsafe origins', () => {
  for (const value of [
    'https://production.example.com',
    'http://localhost:4100',
    'https://127.0.0.1',
    'https://dev.local',
    'https://user:private@dev.example.com',
    'https://dev.example.com/?token=private',
  ]) {
    const state = validateAndroidPreviewConfig({
      ...valid,
      EXPO_PUBLIC_TUTORFLOW_API_ORIGIN: value,
      TUTORFLOW_ANDROID_TEST_API_ORIGIN: 'https://dev.example.com',
    });
    assert.ok(state.errors.length);
    assert.equal(state.origin, undefined);
    assert.doesNotMatch(state.errors.join('\n'), /private@|token=|production\.example/);
  }
});
test('does not print private values or accept accidentally enabled sync', () => {
  const state = validateAndroidPreviewConfig({
    ...valid,
    EXPO_PUBLIC_FIREBASE_APP_ID: '',
    EXPO_PUBLIC_DATABASE_URL: 'secret-value',
    EXPO_PUBLIC_TUTORFLOW_SYNC_ENABLED: '1',
  });
  assert.equal(state.errors.length, 3);
  const all = validateAndroidPreviewConfig({
    ...valid,
    EXPO_PUBLIC_TUTORFLOW_SYNC_ENABLED: '1',
    EXPO_PUBLIC_TUTORFLOW_ACADEMIC_SYNC_ENABLED: '1',
    EXPO_PUBLIC_TUTORFLOW_SCHEDULING_SYNC_ENABLED: '1',
    EXPO_PUBLIC_TUTORFLOW_BILLING_SYNC_ENABLED: '1',
  });
  assert.deepEqual(all.errors, []);
  assert.equal(all.sync, true);
  assert.doesNotMatch(state.errors.join('\n'), /secret-value/);
});
test('requires explicit loopback HTTP when USB-only is selected', () => {
  assert.equal(
    validateAndroidPreviewConfig(
      { ...valid, EXPO_PUBLIC_TUTORFLOW_API_ORIGIN: 'http://127.0.0.1:4100' },
      { usb: true },
    ).errors.length,
    0,
  );
  assert.ok(validateAndroidPreviewConfig(valid, { usb: true }).errors.length);
});
test('health check needs the expected service response and passes no auth', async () => {
  assert.equal(
    await verifyDevApi('https://dev.example.com', async (url, options) => {
      assert.equal(url.pathname, '/api/v1/health');
      assert.equal(options.redirect, 'error');
      assert.equal(options.credentials, 'omit');
      assert.equal(options.headers, undefined);
      return { ok: true, json: async () => ({ status: 'ok', service: 'tutorflow-api' }) };
    }),
    true,
  );
  assert.equal(
    await verifyDevApi('https://dev.example.com', async () => ({
      ok: true,
      json: async () => ({ status: 'ok', service: 'other' }),
    })),
    false,
  );
  const syncOff = async () => ({
    ok: true,
    json: async () => ({ status: 'ok', service: 'tutorflow-api', sync: false }),
  });
  assert.equal(await verifyDevApi('https://dev.example.com', syncOff, true), false);
});
