import { test, expect, fit } from './site.mjs';

test('a production export cannot enable local login, even on a demo link', async ({ page, site }) => {
  await page.goto(site + '/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Keep a secret');
  await expect(page.getByRole('link', { name: /Try the local demo/ })).toHaveCount(0);
  await page.getByRole('button', { name: /Open a sample envelope/ }).click();
  await expect(page.getByRole('status')).toContainText('Mira Chen');
  await page.goto(site + '/exchange/?demo=1');
  // Real Cognito would take the user away from this origin. Do not follow it.
  await expect(page.getByRole('heading', { name: /Sign-in isn’t set up yet|Sign in or join/ })).toBeVisible();
  await expect(page.getByLabel('Password', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Try the demo' })).toHaveCount(0);
  await expect(page.getByText('The Winter Circle')).toHaveCount(0);
  await fit(page);
});
