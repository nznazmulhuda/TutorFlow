import { expect, test } from '@playwright/test';

const fixtureOrigin = 'http://127.0.0.1:4174';
const profileOrigin = 'http://127.0.0.1:4175';
const email = 'tutor@example.test';
const uid = 'profile-fixture';
const toJwtPart = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

test('verified tutor saves their profile and sees it again after reloading', async ({ page }) => {
  const now = Math.floor(Date.now() / 1000);
  const token = [
    toJwtPart({ alg: 'RS256', typ: 'JWT' }),
    toJwtPart({ sub: uid, iat: now, exp: now + 3600, auth_time: now }),
    'fixture-signature',
  ].join('.');
  let stored: Record<string, unknown> | undefined;
  let saves = 0;
  const outbound: string[] = [];
  const cors = {
    'Access-Control-Allow-Origin': fixtureOrigin,
    'Access-Control-Allow-Methods': 'GET, PUT',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  };
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === fixtureOrigin) return route.continue();
    if (url.origin === 'https://identitytoolkit.googleapis.com') {
      if (url.pathname === '/v1/accounts:signInWithPassword') {
        expect(request.postDataJSON().email).toBe(email);
        return route.fulfill({
          json: {
            localId: uid,
            email,
            idToken: token,
            refreshToken: 'fixture-refresh',
            expiresIn: '3600',
          },
        });
      }
      if (url.pathname === '/v1/accounts:lookup') {
        return route.fulfill({
          json: { users: [{ localId: uid, email, emailVerified: true, passwordHash: 'fixture' }] },
        });
      }
    }
    if (url.origin === profileOrigin && url.pathname === '/api/v1/users/me') {
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      expect(request.headers().authorization).toBe('Bearer ' + token);
      if (request.method() === 'PUT') {
        saves++;
        stored = request.postDataJSON();
        return route.fulfill({ headers: cors, json: stored });
      }
      return stored
        ? route.fulfill({ headers: cors, json: stored })
        : route.fulfill({ status: 404, headers: cors, json: { error: 'PROFILE_NOT_FOUND' } });
    }
    outbound.push(url.hostname);
    return route.abort();
  });

  await page.goto('/workspace');
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

  await page.goto('/');
  await page.getByRole('link', { name: 'Preview sign-in' }).click();
  await page.getByRole('textbox', { name: 'Email address' }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('fixture-only-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  await page.getByRole('textbox', { name: 'Display name' }).waitFor();
  await page.goto('/workspace/more');
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.getByRole('textbox', { name: 'Display name' }).fill('Fixture Tutor');
  await expect(page.getByRole('textbox', { name: 'Time zone' })).toHaveValue('Asia/Dhaka');
  await page.getByRole('button', { name: 'Save tutor profile' }).click();
  await expect(page.getByText('Your tutor profile is ready.')).toBeVisible();
  expect(stored).toEqual({ displayName: 'Fixture Tutor', timezone: 'Asia/Dhaka', currency: 'BDT' });

  await page.goto('/');
  await page.getByRole('link', { name: 'Preview sign-in' }).click();
  await expect(page.getByRole('heading', { name: 'Fixture Tutor' })).toBeVisible();
  expect(saves).toBe(1);
  expect(outbound).toEqual([]);
  await page.getByRole('link', { name: 'Open workspace' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, Fixture Tutor' })).toBeVisible();

  await page.getByText('More', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();
  await page.getByRole('radio', { name: 'Light', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Light', exact: true })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Light', exact: true })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.screenshot({ path: test.info().outputPath('workspace-appearance-desktop.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: test.info().outputPath('workspace-appearance-mobile.png') });

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.goto('/workspace/more');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByText('Fixture Tutor')).toHaveCount(0);
  expect(outbound).toEqual([]);
});
