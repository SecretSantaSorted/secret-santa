import { test, expect, fit, capture } from './site.mjs';

const button = (page, name) => page.getByRole('button', { name, exact: true });

test('fictional demo: protect a purchase, block a dropout, then undo and repair privately', async ({ page, site }, info) => {
  await page.goto(site + '/exchange/?demo=1');
  await expect(page.getByRole('heading', { name: 'The Winter Circle' })).toBeVisible();
  await expect(button(page, 'Reveal my match')).toBeVisible();
  await expect(page.getByText('A small sketchbook')).toHaveCount(0);
  await fit(page);
  await capture(page, info, 'sealed-demo');
  await button(page, 'Reveal my match').click();
  await expect(page.getByRole('heading', { name: 'Dev', exact: true })).toBeVisible();
  await expect(page.getByText('A small sketchbook')).toBeVisible();
  await expect(page.getByText('No leather covers, please.')).toBeVisible();
  await button(page, 'I’ve bought the gift').click();
  const dialog = page.getByRole('dialog');
  await button(dialog, 'Protect my gift').click();
  await expect(button(page, 'Undo purchase')).toBeVisible();
  await button(page, 'People').click();
  await expect(page.getByText('A small sketchbook')).toHaveCount(0);
  await button(page, 'Preview removal').click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Nobody has been removed');
  await expect(dialog).toHaveCount(0);
  await fit(page);

  await button(page, 'My match').click();
  await button(page, 'Undo purchase').click();
  await button(dialog, 'Undo protection').click();
  await expect(page.getByText('Purchase protection removed.')).toBeVisible();
  await button(page, 'People').click();
  await button(page, 'Preview removal').click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('2 changed');
  await expect(dialog).toContainText('3 kept');
  await fit(page);
  await button(dialog, 'Remove participant').click();
  await expect(page.getByText(/Draw repaired. 2 changed, 3 kept/)).toBeVisible();
  await page.getByRole('button', { name: /^My match/ }).click();
  await expect(page.getByRole('heading', { name: 'A fresh envelope' })).toBeVisible();
  await button(page, 'Reveal my match').click();
  await expect(button(page, 'Hide my match')).toBeVisible();
  await expect(page.getByText('A small sketchbook')).toHaveCount(0);
  await expect(page.getByText('Single-origin coffee')).toHaveCount(0); // Aanya and Mira are excluded
  await fit(page);

  // This host owns only an ephemeral, fictional fixture. Test the complete
  // opt-out, privacy cleanup and typed deletion path against that fixture.
  await button(page, 'Settings').click();
  await button(page, 'Stop playing').click();
  await button(dialog, 'Stop playing').click();
  await expect(page.getByText(/You are now organising only/)).toBeVisible();
  await expect(page.getByRole('button', { name: /^My match/ })).toHaveCount(0);
  await expect(button(page, 'My wishlist')).toHaveCount(0);
  await button(page, 'Close exchange').click();
  await button(dialog, 'Close exchange').click();
  await expect(page.getByText(/Private wishes and matches were cleared/)).toBeVisible();
  await button(page, 'Settings').click();
  await button(page, 'Delete exchange').click();
  await expect(button(dialog, 'Delete exchange')).toBeDisabled();
  await dialog.getByLabel('Type DELETE to confirm').fill('DELETE');
  await button(dialog, 'Delete exchange').click();
  await expect(page.getByText('Exchange deleted.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No letters yet.' })).toBeVisible();
  await fit(page);
});
