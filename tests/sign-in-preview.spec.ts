import { expect, test } from '@playwright/test';

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`sign-in preview fails closed without Firebase at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const accessRequests: string[] = [];
    page.on('request', (request) => {
      if (/googleapis\.com|firebaseapp\.com/.test(request.url())) {
        accessRequests.push(request.method());
      }
    });

    await page.goto('/');
    await page.getByRole('link', { name: 'Preview sign-in' }).click();
    await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('Firebase test project is not connected');
    await expect(page.getByRole('textbox', { name: 'Email address' })).toHaveCount(0);
    expect(accessRequests).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    );
    await page.screenshot({ path: test.info().outputPath('sign-in.png') });
  });
}
