import { expect, test } from '@playwright/test';

test('a new vault is empty, and a swatch leads to a saved pattern', async ({ page }) => {
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
  await page.goto('/');
  await expect(page.getByText('Count every stitch before you cast on')).toBeVisible();
  await page.getByRole('button', { name: 'Stash' }).click();
  await expect(page.getByText('No yarn saved yet.')).toBeVisible();

  await page.keyboard.press('Control+3');
  for (const [field, value] of [['stitches', '24'], ['spanMm', '101'], ['rows', '32'], ['rowSpanMm', '100']]) {
    await page.locator(`[data-swatch=${field}]`).fill(value);
  }
  await expect(page.locator('[data-gauge]')).toContainText('23.76');
  await page.getByRole('button', { name: 'Start a pattern' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Harbour Hat');
  await page.getByLabel('Start stitches').fill('96');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('[data-toast]')).toContainText('Saved Harbour Hat, revision 1.');

  await page.reload();
  await expect(page.getByText('Harbour Hat')).toBeVisible();
  expect(problems).toEqual([]);
});

test('the work area keeps nine tenths of the height, and the preview keeps the draft', async ({ page }) => {
  await page.goto('/');
  const header = await page.locator('header').first().boundingBox();
  expect(header.height).toBeLessThanOrEqual(56);
  await page.getByRole('button', { name: 'New pattern' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Half typed');
  await page.getByRole('button', { name: 'Mobile APK Frame Preview' }).click();
  await expect(page.getByText('Preview - no native permissions are granted here.')).toBeVisible();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Half typed');
  await page.keyboard.press('Control+.');
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Half typed');
});

test('nothing is cut off on a 360 px phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/');
  const outside = () => page.evaluate(() => [...document.querySelectorAll('button, select, h1, h2, p, li')]
    .filter((element) => element.checkVisibility() && !element.closest('.visually-hidden, .scrim'))
    .filter((element) => { const { left, right } = element.getBoundingClientRect(); return left < 0 || right > 360 || element.scrollWidth > element.clientWidth + 1; })
    .map((element) => element.textContent.trim()));
  for (const name of ['Patterns', 'Chart Studio', 'Gauge Lab', 'Stash', 'Inspector']) {
    await page.locator('nav').getByRole('button', { name, exact: true }).click();
    expect(await outside()).toEqual([]);
  }
  await page.getByRole('button', { name: 'Open menu' }).click();
  for (const name of ['Patterns', 'Settings', 'Backup', 'Sync', 'Help']) {
    await page.locator('[data-drawer]').getByRole('button', { name, exact: true }).click();
    await expect(page.locator('[data-drawer] h1')).toHaveText(name);
    await expect.poll(outside).toEqual([]);
  }
});
