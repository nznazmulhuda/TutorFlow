import { checkAborted } from '../workspace/abort.ts';
import { tutorProfileInput } from '@tutorflow/validation';
import type { TutorProfile } from '@tutorflow/validation';

export function parseApiOrigin(input?: string): string | null {
  if (!input?.trim()) return null;
  try {
    const url = new URL(input.trim());
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (
      !(url.protocol === 'https:' || (url.protocol === 'http:' && loopback)) ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    )
      return null;
    return url.origin;
  } catch {
    return null;
  }
}

type GetToken = (forceRefresh?: boolean) => Promise<string>;

export class ProfileServiceError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

export class ProfileNetworkError extends Error {}

function fail(status: number): never {
  if (status === 401)
    throw new ProfileServiceError('Your session expired. Sign out and sign in again.', status);
  if (status === 403)
    throw new ProfileServiceError(
      'Confirm your email or check that this site can reach the profile service.',
      status,
    );
  if (status === 400) throw new ProfileServiceError('Check your profile details and try again.');
  throw new ProfileServiceError(
    'Could not connect to your profile. Try again when you are online.',
  );
}

export function makeProfileClient(input: string | undefined, getToken: GetToken, request = fetch) {
  const origin = parseApiOrigin(input);
  if (!origin) return null;
  const url = new URL('/api/v1/users/me', origin).toString();

  async function send(method: 'GET' | 'PUT', signal?: AbortSignal, profile?: TutorProfile) {
    async function sendOnce(refresh: boolean) {
      checkAborted(signal);
      let token: string;
      try {
        token = await getToken(refresh);
      } catch (error) {
        checkAborted(signal);
        if (
          error &&
          typeof error === 'object' &&
          'code' in error &&
          error.code === 'auth/network-request-failed'
        )
          throw new ProfileNetworkError('Could not refresh the session while offline.');
        throw error;
      }
      checkAborted(signal);
      try {
        return await request(url, {
          method,
          signal,
          redirect: 'error',
          credentials: 'omit',
          cache: 'no-store',
          headers: {
            Authorization: 'Bearer ' + token,
            ...(profile ? { 'Content-Type': 'application/json' } : {}),
          },
          body: profile ? JSON.stringify(profile) : undefined,
        });
      } catch (error) {
        checkAborted(signal);
        if (error instanceof TypeError)
          throw new ProfileNetworkError('Could not reach the profile service.');
        throw error;
      }
    }

    const first = await sendOnce(false);
    // The auth listener can render the profile as soon as reload() sees
    // email verification, before Firebase has issued the updated ID token.
    const forbidden = first.status === 403 ? await first.json().catch(() => null) : null;
    const unverifiedToken =
      forbidden !== null &&
      typeof forbidden === 'object' &&
      'error' in forbidden &&
      forbidden.error === 'EMAIL_VERIFICATION_REQUIRED';
    const response = first.status === 401 || unverifiedToken ? await sendOnce(true) : first;
    if (method === 'GET' && response.status === 404) {
      const problem: unknown = await response.json().catch(() => null);
      if (
        typeof problem === 'object' &&
        problem !== null &&
        'error' in problem &&
        problem.error === 'PROFILE_NOT_FOUND'
      )
        return null;
    }
    if (!response.ok) fail(response.status);
    const data: unknown = await response.json();
    const parsed = tutorProfileInput.required().safeParse(data);
    if (!parsed.success)
      throw new ProfileServiceError(
        'The profile service sent an invalid response. Try again later.',
      );
    return parsed.data;
  }

  return {
    load: (signal?: AbortSignal) => send('GET', signal),
    async save(profile: TutorProfile, signal?: AbortSignal) {
      const saved = await send('PUT', signal, tutorProfileInput.parse(profile));
      if (!saved) throw new ProfileServiceError('Could not save your profile.');
      return saved;
    },
  };
}
