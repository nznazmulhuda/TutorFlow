import { resolvePublicFirebaseOptions } from '../src/auth/config';

const options = {
  apiKey: ' fixture-key ',
  authDomain: 'example.test',
  projectId: 'fixture-project',
  appId: 'fixture-app',
};

test('does not initialize Firebase with partial or whitespace configuration', () => {
  expect(resolvePublicFirebaseOptions({})).toBeNull();
  expect(resolvePublicFirebaseOptions({ ...options, projectId: '  ' })).toBeNull();
});

test('accepts only public web configuration and normalizes incidental whitespace', () => {
  expect(resolvePublicFirebaseOptions(options)).toEqual({
    ...options,
    apiKey: 'fixture-key',
  });
});
