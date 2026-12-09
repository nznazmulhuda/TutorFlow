import { expect, test, type Page } from '@playwright/test';

async function storedLabels(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const name = 'tutorflow-poc-v1';
    const stores = await indexedDB.databases();
    if (!stores.some((item) => item.name === name)) return [];
    return new Promise<string[]>((resolve, reject) => {
      const open = indexedDB.open(name, 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const database = open.result;
        const tx = database.transaction('LokiIncrementalData', 'readonly');
        const read = tx.objectStore('LokiIncrementalData').getAll();
        tx.oncomplete = () => {
          database.close();
          const rows = read.result
            .filter((item) => item.key.startsWith('probe_events.chunk.'))
            .flatMap((item) => JSON.parse(item.value));
          resolve(rows.filter((row) => row._status !== 'deleted').map((row) => row.label));
        };
        tx.onerror = () => {
          database.close();
          reject(tx.error);
        };
      };
    });
  });
}

test('offline browser CRUD survives reload after IndexedDB commits', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'TutorFlow' })).toBeVisible();
  await expect(page.getByText('Saved samples: 0')).toBeVisible();

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Save test sample' }).click();
  await expect(page.getByText('Compatibility sample')).toBeVisible();
  await page.getByRole('button', { name: 'Rename sample' }).click();
  await expect(page.getByText('Renamed sample', { exact: true })).toBeVisible();
  await expect.poll(() => storedLabels(page)).toEqual(['Renamed sample']);
  await context.setOffline(false);
  await page.reload();
  await expect(page.getByText('Renamed sample', { exact: true })).toBeVisible();

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Delete sample' }).click();
  await expect(page.getByText('Saved samples: 0')).toBeVisible();
  await expect.poll(() => storedLabels(page)).toEqual([]);
  await context.setOffline(false);
  await page.reload();
  await expect(page.getByText('Saved samples: 0')).toBeVisible();
});
