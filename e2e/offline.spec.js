import { expect, test } from '@playwright/test';

test('the installed app opens, saves and reopens with no network', async ({ page, context, baseURL }) => {
  const outside = [];
  context.on('request', (request) => { if (!/^(data|blob):/.test(request.url()) && !request.url().startsWith(baseURL)) outside.push(request.url()); });
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Chart Studio' }).click();
  await page.getByLabel('Chart name').fill('On the train');
  await page.getByLabel('Stitches (columns)').fill('8');
  await page.getByLabel('Rows', { exact: true }).fill('4');
  await page.getByRole('button', { name: 'Create chart' }).click();
  await expect(page.locator('[data-written]')).toContainText('Row 1 (RS): k8.');
  await page.reload();
  await page.getByRole('button', { name: 'Chart Studio' }).click();
  await expect(page.getByText('On the train')).toBeVisible();
  expect(outside).toEqual([]);
});
