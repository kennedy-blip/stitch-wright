import { expect, test } from '@playwright/test';

const openBackup = async (page) => {
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.locator('[data-drawer]').getByRole('button', { name: 'Backup', exact: true }).click();
};

test('export, reset, then restore an encrypted backup', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Presentation role').selectOption('admin');
  await page.getByRole('button', { name: 'New pattern' }).click();
  for (const [label, value] of [['Name', 'Moss Cowl'], ['Start stitches', '120'], ['Stitches per 10 cm', '18'], ['Rows per 10 cm', '26']]) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('[data-toast]')).toContainText('Saved Moss Cowl');

  await openBackup(page);
  await page.getByLabel('Encrypt with a passphrase').check();
  await page.locator('[data-backup-pass]').fill('fair isle');
  await page.locator('[data-backup-repeat]').fill('fair isle');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export backup' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^stitch-wright-\d{4}-\d\d-\d\d\.swbackup$/);

  const reset = page.getByRole('button', { name: 'Reset vault' });
  await page.locator('[data-reset-phrase]').fill('reset stitch-wright');
  await expect(reset).toBeDisabled();
  await page.locator('[data-reset-phrase]').fill('RESET STITCH-WRIGHT');
  await reset.click();
  await page.locator('[data-confirm]').click();
  await expect(page.getByText('Moss Cowl')).toHaveCount(0);

  await openBackup(page);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Choose a backup file' }).click()]);
  await chooser.setFiles(await download.path());
  await page.locator('[data-restore-pass]').fill('wrong');
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.locator('[data-restore-problem]')).toContainText('The passphrase is wrong');
  await page.locator('[data-restore-pass]').fill('fair isle');
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.locator('[data-restore-report]')).toContainText('Every file matches its checksum.');
  await page.getByRole('button', { name: 'Merge backup' }).click();
  await expect(page.locator('[data-toast]').last()).toContainText('Restore finished');
  await page.reload();
  await expect(page.getByText('Moss Cowl')).toBeVisible();
});
