import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const written = (page) => page.locator('[data-written]');

test('mirror, tile, row tools and exports', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Chart Studio' }).click();
  await page.getByLabel('Chart name').fill('Fj\u00f6rd braid');
  await page.getByLabel('Stitches (columns)').fill('6');
  await page.getByLabel('Rows', { exact: true }).fill('1');
  await page.getByRole('button', { name: 'Create chart' }).click();
  await page.locator('.scroller').focus();
  for (const key of ['p', 'Space', 'o', 'Space']) await page.keyboard.press(key);
  const tool = (name) => page.getByRole('toolbar', { name: 'Chart tools' }).getByRole('button', { name, exact: true }).click();
  await expect(written(page)).toContainText('Row 1 (RS): k3, c2l, p1.');

  await tool('Mirror');
  await expect(written(page)).toContainText('Row 1 (RS): p1, c2r, k3.');
  await tool('Tile x2');
  await expect(written(page)).toContainText('Row 1 (RS): p1, c2r, k3, p1, c2r, k3.');
  await tool('Tile Vertical x2');
  await expect(written(page)).toContainText('Row 2 (WS): k3, c2r, p1, k3, c2r, p1.');
  for (let i = 0; i < 3; i += 1) await page.keyboard.press('Control+z');
  await expect(written(page)).toContainText('Row 1 (RS): k3, c2l, p1.');

  const files = {};
  for (const kind of ['text', 'SVG', 'JSON']) {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: `Export ${kind}` }).click()]);
    files[download.suggestedFilename()] = await readFile(await download.path(), 'latin1');
  }
  expect(Object.keys(files)).toEqual(['fjord-braid.txt', 'fjord-braid.svg', 'fjord-braid.json']);
  for (const text of Object.values(files)) expect(text).toMatch(/^[\n\x20-\x7e]*[^\n]\n$/);
  expect(files['fjord-braid.svg']).toContain('id="sw-r1-c2"');
});
