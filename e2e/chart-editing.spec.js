import { expect, test } from '@playwright/test';

const ROWS = 6;
const CELL = 28;

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Presentation role').selectOption('pro');
  await page.getByRole('button', { name: 'Chart Studio' }).click();
  await page.getByLabel('Chart name').fill('Harbour cable');
  await page.getByLabel('Stitches (columns)').fill('10');
  await page.getByLabel('Rows', { exact: true }).fill(String(ROWS));
  await page.getByRole('button', { name: 'Create chart' }).click();
  await expect(page.locator('[data-chart-grid]')).toBeVisible();
  await page.waitForTimeout(400);
});

// Row and column count from 1, as on the chart.
const point = async (page, row, column) => {
  const box = await page.locator('[data-chart-grid]').boundingBox();
  return [box.x + 112 + (column - 0.5) * CELL, box.y + 22 + (ROWS - row + 0.5) * CELL];
};
const firstLine = (page) => page.locator('[data-written] li, [data-written] p').first();

test('dragging paints one undo step and updates the ledger and the written row', async ({ page }) => {
  await page.locator('[data-symbol=P]').click();
  await page.mouse.move(...(await point(page, 1, 3)));
  await page.mouse.down();
  await page.mouse.move(...(await point(page, 1, 6)), { steps: 2 });
  await page.mouse.up();
  await expect(firstLine(page)).toContainText('Row 1 (RS): k4, p4, k2.');
  await page.keyboard.press('Control+z');
  await expect(firstLine(page)).toContainText('Row 1 (RS): k10.');
  await page.keyboard.press('Control+Shift+Z');
  await expect(firstLine(page)).toContainText('k4, p4, k2.');

  await page.locator('[data-symbol=K2T]').click();
  await page.mouse.click(...(await point(page, 2, 1)));
  await expect(page.locator('[data-problems]')).not.toHaveText('0 problems');
});

test('the keyboard paints, a cable that does not fit is refused, and saving survives a reload', async ({ page }) => {
  await page.locator('.scroller').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('y');
  await page.keyboard.press('Space');
  await expect(page.locator('[data-announcer]')).toHaveText('Painted yarn over. Row 1, column 3: knit');
  await expect(firstLine(page)).toContainText('Row 1 (RS): k8, yo, k1.');

  await page.locator('[data-symbol=C4L]').click();
  await page.mouse.click(...(await point(page, 3, 9)));
  await expect(page.locator('[data-toast]')).toContainText('cable 4 left needs 4 cells, and only 2 are left in this row.');
  await page.mouse.click(...(await point(page, 3, 4)));
  await expect(page.locator('[data-written]')).toContainText('Row 3 (RS): k3, c4l, k3.');

  await page.keyboard.press('Control+s');
  await expect(page.locator('[data-toast]').last()).toContainText('Saved Harbour cable, revision 2.');
  await page.reload();
  await page.getByRole('button', { name: 'Chart Studio' }).click();
  await page.getByText('Harbour cable').click();
  await expect(page.locator('[data-written]')).toContainText('c4l');
});

test('Chart Focus gives the chart nine tenths of the work area', async ({ page }) => {
  await page.getByLabel('Assist preset').selectOption('chartFocus');
  await expect(page.locator('[data-panel="pattern-side"]')).toHaveCount(0);
  await page.waitForTimeout(400);
  const { width, height } = await page.locator('.scroller').boundingBox();
  expect((width * height) / (1280 * 800)).toBeGreaterThanOrEqual(0.9);
});
