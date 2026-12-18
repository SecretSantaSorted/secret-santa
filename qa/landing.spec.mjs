import { test, expect, capture, fit } from './site.mjs';

test('landing page: sample letter, three dropout cases, FAQs and sign-in links', async ({ page, site }, info) => {
  await page.goto(site + '/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Keep a secret');
  await fit(page);
  await capture(page, info, 'landing');
  const sample = page.getByRole('button', { name: /Open a sample envelope/ });
  await sample.click();
  await expect(page.getByRole('status')).toContainText('Mira Chen');
  await page.getByRole('button', { name: /Seal it again/ }).click();
  await expect(sample).toHaveAttribute('aria-expanded', 'false');
  for (const [name, text] of [
    ['Simple exit', '4 stay the same. 1 changes.'],
    ['Gift bought', 'The repair pauses.'],
    ['Blocked pair', '3 stay the same. 2 change.'],
  ]) {
    await page.getByRole('button', { name }).click();
    await expect(page.getByRole('heading', { name: text })).toBeVisible();
    await fit(page);
  }
  await page.getByText('Who can read my wishlist?', { exact: true }).click();
  await expect(page.getByText(/You and your current Santa/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Join with a code' }).first()).toHaveAttribute('href', '/exchange/?start=join');
  await expect(page.getByRole('link', { name: 'Sign in' }).first()).toHaveAttribute('href', '/exchange/');
  await page.getByRole('link', { name: 'Create an exchange' }).first().click();
  await expect(page.getByLabel(/Password/i).first()).toBeVisible();
  await fit(page);
});
