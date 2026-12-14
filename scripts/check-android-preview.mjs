import { isIP } from 'node:net';
import { pathToFileURL } from 'node:url';

const firebase = [
  ['EXPO_PUBLIC_FIREBASE_API_KEY', /^[A-Za-z0-9_-]{20,}$/],
  ['EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN', /^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/i],
  ['EXPO_PUBLIC_FIREBASE_PROJECT_ID', /^[a-z][a-z0-9-]{4,62}$/],
  ['EXPO_PUBLIC_FIREBASE_APP_ID', /^1:\d+:(?:web|android):[a-f\d]+$/i],
];

function urlOrNull(value) {
  try {
    const url = new URL(value?.trim());
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return url;
  } catch {
    return null;
  }
}

export function validateAndroidPreviewConfig(env, { usb = false } = {}) {
  const errors = [];
  for (const [name, pattern] of firebase) {
    if (!pattern.test(env[name]?.trim() ?? '')) errors.push(name + ' is missing or malformed.');
  }
  if (
    Object.keys(env).some(
      (name) =>
        name.startsWith('EXPO_PUBLIC_') &&
        /PRIVATE_KEY|ADMIN|SERVICE_ACCOUNT|DATABASE_URL|SECRET/.test(name) &&
        env[name],
    )
  )
    errors.push('Remove server credentials from all EXPO_PUBLIC variables.');

  const origin = urlOrNull(env.EXPO_PUBLIC_TUTORFLOW_API_ORIGIN);
  if (!origin) errors.push('EXPO_PUBLIC_TUTORFLOW_API_ORIGIN must be a plain origin.');
  const loopback = ['127.0.0.1', 'localhost', '[::1]'];
  if (usb) {
    if (
      origin &&
      (origin.protocol !== 'http:' || !loopback.includes(origin.hostname) || !origin.port)
    ) {
      errors.push('USB-only mode requires an explicit HTTP loopback origin with a port.');
    }
  } else {
    if (
      origin &&
      (origin.protocol !== 'https:' ||
        !origin.hostname.includes('.') ||
        loopback.includes(origin.hostname) ||
        isIP(origin.hostname.replace(/^\[|\]$/g, '')) ||
        /\.(localhost|local|internal|lan|test|invalid)$/.test(origin.hostname))
    )
      errors.push('A standalone preview requires a reachable HTTPS dev hostname.');
    const expectedDev = urlOrNull(env.TUTORFLOW_ANDROID_TEST_API_ORIGIN);
    if (!expectedDev || !origin || expectedDev.origin !== origin.origin) {
      errors.push(
        'TUTORFLOW_ANDROID_TEST_API_ORIGIN must match the approved HTTPS test API origin.',
      );
    }
  }
  const flags = ['', 'ACADEMIC_', 'SCHEDULING_', 'BILLING_'].map(
    (part) => env['EXPO_PUBLIC_TUTORFLOW_' + part + 'SYNC_ENABLED']?.trim() || '0',
  );
  const sync = flags.every((flag) => flag === '1');
  if (!sync && flags.some((flag) => flag !== '0'))
    errors.push('Set all four EXPO_PUBLIC_TUTORFLOW_*SYNC_ENABLED flags to 1, or all to 0.');
  return { errors, sync, origin: errors.length === 0 ? origin?.origin : undefined };
}

export async function verifyDevApi(origin, request = fetch, sync = false) {
  try {
    const response = await request(new URL('/api/v1/health', origin), {
      redirect: 'error',
      credentials: 'omit',
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return false;
    const body = await response.json();
    return (
      body?.status === 'ok' && body?.service === 'tutorflow-api' && (!sync || body.sync === true)
    );
  } catch {
    return false;
  }
}

async function main(args) {
  if (args.some((flag) => flag !== '--usb') || args.length > 1) {
    process.stderr.write('Usage: node scripts/check-android-preview.mjs [--usb]\n');
    process.exitCode = 1;
    return;
  }
  const usb = args.includes('--usb');
  const { errors, origin, sync } = validateAndroidPreviewConfig(process.env, { usb });
  if (errors.length) {
    process.stderr.write(errors.join('\n') + '\n');
    process.exitCode = 1;
    return;
  }
  if (!usb && !(await verifyDevApi(origin, fetch, sync))) {
    process.stderr.write(
      sync
        ? 'The HTTPS dev API is unreachable or does not have every sync flag on.\n'
        : 'The configured HTTPS dev API failed its unauthenticated health check.\n',
    );
    process.exitCode = 1;
    return;
  }
  process.stdout.write(
    usb
      ? 'USB-only configuration passed. Phone connection and cleartext support remain unverified.\n'
      : 'Preview configuration and HTTPS dev health check passed. EAS and phone sign-in are separate checks.\n',
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2));
}
