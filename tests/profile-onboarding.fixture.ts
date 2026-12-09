import { expect, test } from '@playwright/test';

const fixtureOrigin = 'http://127.0.0.1:4174';
const profileOrigin = 'http://127.0.0.1:4175';
const email = 'tutor@example.test';
const uid = 'profile-fixture';
const otherEmail = 'other-tutor@example.test';
const otherUid = 'other-profile-fixture';
const toJwtPart = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

test('verified tutor saves their profile and sees it again after reloading', async ({ page }) => {
  const now = Math.floor(Date.now() / 1000);
  const tokenFor = (subject: string) =>
    [
      toJwtPart({ alg: 'RS256', typ: 'JWT' }),
      toJwtPart({ sub: subject, iat: now, exp: now + 3600, auth_time: now }),
      'fixture-signature',
    ].join('.');
  const token = tokenFor(uid);
  const otherToken = tokenFor(otherUid);
  let stored: Record<string, unknown> | undefined;
  let saves = 0;
  let cloudOffline = false;
  let offlineProfileCalls = 0;
  const syncFixture = process.env.TUTORFLOW_SYNC_FIXTURE === '1';
  let syncPushes = 0;
  let syncFailures = 0;
  const empty = () => ({ created: [], updated: [], deleted: [] });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('offline-fixture')) {
      Object.defineProperty(navigator, 'onLine', { value: false });
    }
  });
  let legacy = Boolean(process.env.TUTORFLOW_LEGACY_FIXTURE);
  const outbound: string[] = [];
  const cors = {
    'Access-Control-Allow-Origin': fixtureOrigin,
    'Access-Control-Allow-Methods': 'GET, PUT, POST',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  };
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === fixtureOrigin) {
      if (!legacy) return route.continue();
      return route.continue({ url: fixtureOrigin + '/__legacy' + url.pathname + url.search });
    }
    if (cloudOffline && url.origin === 'https://identitytoolkit.googleapis.com') {
      return route.abort('internetdisconnected');
    }
    if (cloudOffline && url.origin === profileOrigin) {
      offlineProfileCalls++;
      return route.abort('internetdisconnected');
    }
    if (url.origin === 'https://identitytoolkit.googleapis.com') {
      if (url.pathname === '/v1/accounts:signInWithPassword') {
        const suppliedEmail = request.postDataJSON().email;
        expect([email, otherEmail]).toContain(suppliedEmail);
        const other = suppliedEmail === otherEmail;
        return route.fulfill({
          json: {
            localId: other ? otherUid : uid,
            email: suppliedEmail,
            idToken: other ? otherToken : token,
            refreshToken: 'fixture-refresh',
            expiresIn: '3600',
          },
        });
      }
      if (url.pathname === '/v1/accounts:lookup') {
        const other = request.postDataJSON().idToken === otherToken;
        return route.fulfill({
          json: {
            users: [
              {
                localId: other ? otherUid : uid,
                email: other ? otherEmail : email,
                emailVerified: true,
                passwordHash: 'fixture',
              },
            ],
          },
        });
      }
    }
    if (syncFixture && url.origin === profileOrigin && url.pathname.startsWith('/api/v1/sync/')) {
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      expect([token, otherToken].map((value) => 'Bearer ' + value)).toContain(
        request.headers().authorization,
      );
      if (request.method() === 'POST') {
        syncPushes++;
        if (syncFailures === 0) {
          syncFailures++;
          return route.fulfill({ status: 503, headers: cors, json: { error: 'FIXTURE_RETRY' } });
        }
        return route.fulfill({ status: 204, headers: cors });
      }
      return route.fulfill({
        headers: cors,
        json: {
          timestamp: 1,
          changes: { students: empty(), guardians: empty(), student_guardians: empty() },
        },
      });
    }
    if (url.origin === profileOrigin && url.pathname === '/api/v1/users/me') {
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (
        request.headers().authorization === 'Bearer ' + otherToken &&
        request.method() === 'GET'
      ) {
        return route.fulfill({
          headers: cors,
          json: { displayName: 'Other Fixture Tutor', timezone: 'Asia/Dhaka', currency: 'BDT' },
        });
      }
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

  await page.getByRole('tab', { name: 'Students' }).click();
  await expect(page.getByText('No students yet.')).toBeVisible();
  if (syncFixture) await expect(page.getByText('Sync completed.')).toBeVisible();
  await page.context().setOffline(true);
  await page.getByRole('button', { name: 'Add student' }).click();
  await page.getByRole('textbox', { name: 'Full name' }).fill('Synthetic Student');
  await page.getByRole('textbox', { name: 'Phone' }).fill('01700 123456');
  await page.getByRole('textbox', { name: 'Monthly fee (BDT)' }).fill('2500.25');
  await page.getByRole('button', { name: 'Save student' }).click();
  await expect(page.getByRole('heading', { name: 'Synthetic Student' })).toBeVisible();
  await page.getByRole('button', { name: 'Edit Synthetic Student' }).click();
  await expect(page.getByRole('textbox', { name: 'Monthly fee (BDT)' })).toHaveValue('2500.25');
  await page.getByRole('textbox', { name: 'Full name' }).fill('Renamed Student');
  await page.getByRole('button', { name: 'Save student' }).click();
  await expect(page.getByRole('heading', { name: 'Renamed Student' })).toBeVisible();

  async function archivedOnDisk(status: string) {
    await expect
      .poll(() =>
        page.evaluate(async (expected) => {
          const databases = await indexedDB.databases();
          const name = databases.find(({ name }) =>
            name?.startsWith('tutorflow-students-v1-'),
          )?.name;
          if (!name) return false;
          return new Promise<boolean>((resolve, reject) => {
            const open = indexedDB.open(name, 1);
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
              const db = open.result;
              const tx = db.transaction('LokiIncrementalData', 'readonly');
              const read = tx.objectStore('LokiIncrementalData').getAll();
              tx.oncomplete = () => {
                db.close();
                const saved = read.result
                  .filter((item) => item.key.startsWith('students.chunk.'))
                  .flatMap((item) => JSON.parse(item.value));
                resolve(
                  saved.some(
                    (row) =>
                      row.full_name === 'Renamed Student' &&
                      row.monthly_fee_minor === 250025 &&
                      row.status === expected,
                  ),
                );
              };
              tx.onerror = () => {
                db.close();
                reject(tx.error);
              };
            };
          });
        }, status),
      )
      .toBe(true);
  }
  await archivedOnDisk('active');
  await page.getByRole('button', { name: 'Archive Renamed Student' }).click();
  await expect(page.getByText('No students yet.')).toBeVisible();
  await archivedOnDisk('archived');
  await page.context().setOffline(false);
  if (syncFixture) {
    await expect.poll(() => syncFailures).toBe(1);
    await expect.poll(() => syncPushes).toBeGreaterThanOrEqual(2);
    await expect(page.getByText('Sync completed.')).toBeVisible();
  }
  await page.reload();
  await page.getByRole('button', { name: 'Show archived students' }).click();
  await expect(page.getByRole('heading', { name: 'Renamed Student' })).toBeVisible();
  await page.getByRole('button', { name: 'Restore Renamed Student' }).click();
  await archivedOnDisk('active');
  await page.getByRole('button', { name: 'Show current students' }).click();
  await expect(page.getByRole('heading', { name: 'Renamed Student' })).toBeVisible();

  // In the optional migration test all records so far came from the actual v1 bundle.
  legacy = false;
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Renamed Student' })).toBeVisible();
  await page.context().setOffline(true);
  await page.getByRole('button', { name: 'Guardians for Renamed Student' }).click();
  await page.getByRole('button', { name: 'Add guardian' }).click();
  await page.getByRole('textbox', { name: 'Guardian name' }).fill('Synthetic Guardian');
  await page.getByRole('textbox', { name: 'Guardian phone' }).fill('01700 654321');
  await page.getByRole('textbox', { name: 'Relationship to student' }).fill('Parent');
  await page.getByRole('button', { name: 'Save guardian' }).click();
  await expect(page.getByText('Synthetic Guardian', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit Synthetic Guardian' }).click();
  await page.getByRole('textbox', { name: 'Guardian name' }).fill('Renamed Guardian');
  await page.getByRole('button', { name: 'Save guardian' }).click();
  await expect(page.getByText('Renamed Guardian', { exact: true })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const name = (await indexedDB.databases()).find(({ name }) =>
          name?.startsWith('tutorflow-students-v1-'),
        )?.name;
        if (!name) return false;
        return new Promise<boolean>((resolve, reject) => {
          const open = indexedDB.open(name, 1);
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction('LokiIncrementalData', 'readonly');
            const read = tx.objectStore('LokiIncrementalData').getAll();
            tx.oncomplete = () => {
              db.close();
              const chunk = (table: string) =>
                read.result
                  .filter((item) => item.key.startsWith(table + '.chunk.'))
                  .flatMap((item) => JSON.parse(item.value));
              const guardian = chunk('guardians').find(
                (row) => row.full_name === 'Renamed Guardian',
              );
              const student = chunk('students').find((row) => row.full_name === 'Renamed Student');
              resolve(
                !!guardian &&
                  !!student &&
                  chunk('student_guardians').some(
                    (row) =>
                      row.guardian_id === guardian.id &&
                      row.student_id === student.id &&
                      row.relationship === 'Parent',
                  ),
              );
            };
            tx.onerror = () => {
              db.close();
              reject(tx.error);
            };
          };
        });
      }),
    )
    .toBe(true);
  await page.context().setOffline(false);
  await page.reload();
  await page.getByRole('button', { name: 'Guardians for Renamed Student' }).click();
  await expect(page.getByText('Renamed Guardian', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Remove Renamed Guardian', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm guardian removal' }).click();
  await expect(page.getByText('No guardians linked.')).toBeVisible();
  await page.getByRole('button', { name: 'Back to student list' }).click();
  await expect(page.getByRole('heading', { name: 'Renamed Student' })).toBeVisible();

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

  // Keep the local app shell available while all cloud routes are disconnected.
  cloudOffline = true;
  await page.evaluate(() => sessionStorage.setItem('offline-fixture', '1'));
  await page.goto('/workspace/students');
  await expect(page.getByText('Offline view. Changes stay in this browser.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Renamed Student' })).toBeVisible();
  expect(offlineProfileCalls).toBe(0);
  await page.getByRole('tab', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(
    page.getByText('Unsynced student and guardian records stay in this browser.', { exact: false }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Stay signed in' }).click();
  await expect(page.getByRole('heading', { name: 'More' })).toBeVisible();

  await page.evaluate(() => sessionStorage.removeItem('offline-fixture'));
  cloudOffline = false;
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.getByRole('button', { name: 'Sign out and keep local records' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.goto('/workspace/more');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByText('Fixture Tutor')).toHaveCount(0);
  // Both tutors use the same browser origin and context, but not the same local database.
  await page.getByRole('textbox', { name: 'Email address' }).fill(otherEmail);
  await page.getByLabel('Password', { exact: true }).fill('fixture-only-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('link', { name: 'Open workspace' }).click();
  await page.getByRole('tab', { name: 'Students' }).click();
  await expect(page.getByText('No students yet.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Renamed Student' })).toHaveCount(0);
  expect(outbound).toEqual([]);
});
