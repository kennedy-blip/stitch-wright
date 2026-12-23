import { expect, test } from '@playwright/test';

test('an estimate becomes a plan, and using it changes the stash', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Stash' }).click();
  for (const [colourway, dyeLot, metres] of [['Slate', 'A', '700'], ['Slate', 'B', '600']]) {
    await page.getByRole('button', { name: 'Add yarn' }).click();
    await page.locator('[name=colourway]').fill(colourway);
    await page.locator('[name=dyeLot]').fill(dyeLot);
    await page.locator('[name=metresTotal]').fill(metres);
    await page.getByRole('button', { name: 'Save lot' }).click();
    await expect(page.locator('[data-yarn-form]')).toHaveCount(0);
  }
  await page.locator('[data-estimate=total]').fill('18000');
  await expect(page.locator('[data-estimate-result]')).toHaveText('515 m');
  await expect(page.locator('[data-factor-table]')).toBeVisible();
  await page.getByRole('button', { name: 'Plan with 515 m' }).click();
  await expect(page.locator('[data-plan=OK_SINGLE_LOT]')).toBeVisible();

  await page.locator('[data-need]').fill('2000');
  await expect(page.locator('[data-shortage]')).toHaveText('700 m');
  await page.locator('[data-need]').fill('1100');
  await page.locator('[data-plan=OK_MIXED_DYE_LOTS]').getByRole('button', { name: 'Use these metres' }).click();
  await expect(page.getByText('2 lots')).toContainText('200 m left');
  await page.reload();
  await page.getByRole('button', { name: 'Stash' }).click();
  await expect(page.getByText('2 lots')).toContainText('200 m left');
});
