import { makeProfileClient, parseApiOrigin, ProfileNetworkError } from '../src/auth/profile-client';

const data = { displayName: 'Test Tutor', timezone: 'Asia/Dhaka', currency: 'BDT' } as const;
const webApi = 'https://api.example.test';

test('accepts only HTTPS or loopback origins and never starts work when unset', () => {
  const getToken = jest.fn();
  expect(makeProfileClient(undefined, getToken)).toBeNull();
  expect(parseApiOrigin('http://api.example.test')).toBeNull();
  expect(parseApiOrigin('https://user:pass@api.example.test')).toBeNull();
  expect(parseApiOrigin('https://api.example.test/other')).toBeNull();
  expect(parseApiOrigin('http://127.0.0.1:4100/')).toBe('http://127.0.0.1:4100');
  expect(getToken).not.toHaveBeenCalled();
});

test('retries one unauthorized read with a fresh token and omits cookies and redirects', async () => {
  const getToken = jest
    .fn()
    .mockResolvedValueOnce('test-stale')
    .mockResolvedValueOnce('test-fresh');
  const request = jest
    .fn()
    .mockResolvedValueOnce({ status: 401, ok: false })
    .mockResolvedValueOnce({ status: 200, ok: true, json: async () => data });

  await expect(makeProfileClient(webApi, getToken, request)?.load()).resolves.toEqual(data);
  expect(getToken.mock.calls).toEqual([[false], [true]]);
  expect(request).toHaveBeenLastCalledWith(
    webApi + '/api/v1/users/me',
    expect.objectContaining({
      headers: { Authorization: 'Bearer test-fresh' },
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
    }),
  );
});

test('writes only validated fields and treats profile-not-found differently from failure', async () => {
  const getToken = async () => 'fixture-token';
  const request = jest
    .fn()
    .mockResolvedValueOnce({
      status: 404,
      ok: false,
      json: async () => ({ error: 'PROFILE_NOT_FOUND' }),
    })
    .mockResolvedValueOnce({ status: 200, ok: true, json: async () => data })
    .mockResolvedValueOnce({ status: 503, ok: false });
  const client = makeProfileClient(webApi, getToken, request)!;
  await expect(client.load()).resolves.toBeNull();
  await expect(client.save(data)).resolves.toEqual(data);
  expect(request).toHaveBeenLastCalledWith(
    webApi + '/api/v1/users/me',
    expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  );
  await expect(client.load()).rejects.toThrow('Could not connect to your profile');
});

test('refreshes a verification-stale token once but does not retry an origin denial', async () => {
  const getToken = jest.fn().mockResolvedValue('test-token');
  const request = jest
    .fn()
    .mockResolvedValueOnce({
      status: 403,
      json: async () => ({ error: 'EMAIL_VERIFICATION_REQUIRED' }),
    })
    .mockResolvedValueOnce({ status: 200, ok: true, json: async () => data })
    .mockResolvedValueOnce({ status: 403, json: async () => ({ error: 'ORIGIN_NOT_ALLOWED' }) });
  const client = makeProfileClient(webApi, getToken, request)!;

  await expect(client.load()).resolves.toEqual(data);
  await expect(client.load()).rejects.toMatchObject({ status: 403 });
  expect(getToken.mock.calls).toEqual([[false], [true], [false]]);
  expect(request).toHaveBeenCalledTimes(3);
});

test('an offline Firebase token refresh can use the cache but revoked credentials cannot', async () => {
  const revoked = Object.assign(new Error('Revoked'), { code: 'auth/user-token-expired' });
  const getToken = jest
    .fn()
    .mockRejectedValueOnce(
      Object.assign(new Error('Offline'), { code: 'auth/network-request-failed' }),
    )
    .mockRejectedValueOnce(revoked);
  const request = jest.fn();
  const client = makeProfileClient(webApi, getToken, request)!;

  await expect(client.load()).rejects.toBeInstanceOf(ProfileNetworkError);
  await expect(client.load()).rejects.toBe(revoked);
  expect(request).not.toHaveBeenCalled();
});
