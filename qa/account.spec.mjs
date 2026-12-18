import { test, expect, fit } from './site.mjs';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const newAccount = async (page, address, name) => {
  await page.goto(address);
  await page.getByLabel('Email', { exact: true }).fill(name + '@example.test');
  await page.getByLabel('Password', { exact: true }).fill('Only-local-tests!123');
  await button(page, 'Create account').click();
};
const person = async (page, name, city) => {
  await page.getByLabel('Your display name').fill(name);
  await page.getByLabel('City (optional)').fill(city);
  await fit(page);
};

test('three independent players: fragment and pasted invitations, private wish, directed rule and draw', async ({ site, context, page }) => {
  const title = 'December book club';
  await newAccount(page, site + '/exchange/?start=create', 'nora');
  await page.getByLabel('Exchange name').fill(title);
  await page.getByLabel('Gift budget').fill('1400');
  await person(page, 'Nora', 'Patna');
  await button(page, 'Create exchange').click();
  const invitation = await page.getByLabel('Invite link', { exact: true }).inputValue();
  const invite = new URLSearchParams(new URL(invitation).hash.slice(1)).get('invite');
  expect(invitation).toBe(site + '/exchange/#invite=' + invite);
  expect(invite).toMatch(/^[\w-]{16}\.[\w-]{32}$/);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await fit(page);

  // New tabs have no opener: a local login must not be shared via localStorage.
  const jin = await context.newPage();
  await newAccount(jin, invitation, 'jin');
  await expect(jin.getByLabel('Invitation link or code')).toHaveValue(invite);
  expect(new URL(jin.url()).hash).toBe('');
  await person(jin, 'Jin', 'Mumbai');
  await button(jin, 'Join exchange').click();
  await expect(jin.getByRole('heading', { name: title })).toBeVisible();
  await expect(button(jin, 'Draw names')).toHaveCount(0);
  await button(jin, 'My wishlist').click();
  await jin.getByLabel('Gift idea').fill('Handmade amber tea mug');
  await button(jin, 'Save wishlist').click();
  await expect(jin.getByText('Your private wishlist has been saved.')).toBeVisible();
  await fit(jin);
  await button(jin, 'Rules').click();
  await expect(jin.getByRole('heading', { name: 'Keep a pair apart' })).toHaveCount(0);

  const maya = await context.newPage();
  await newAccount(maya, site + '/exchange/?start=join', 'maya');
  await maya.getByLabel('Invitation link or code').fill(invite);
  await person(maya, 'Maya', 'Kolkata');
  await button(maya, 'Join exchange').click();
  await expect(maya.getByRole('heading', { name: title })).toBeVisible();
  await button(maya, 'Sign out').click();
  await expect(maya.getByLabel('Password', { exact: true })).toBeVisible();

  await page.bringToFront();
  await page.reload();
  await button(page, 'Rules').click();
  await expect(page.getByRole('heading', { name: 'Keep a pair apart' })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Maya' }).check();
  await button(page, 'Save private exclusions').click();
  await expect(page.getByText('Your private exclusions are saved.')).toBeVisible();
  await expect(page.getByText('Handmade amber tea mug')).toHaveCount(0);
  await button(page, 'Draw names').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: /draw/i }).click();
  await button(page, 'Reveal my match').click();
  await expect(page.getByText('Handmade amber tea mug')).toBeVisible();
  await fit(page);
  await button(page, 'Hide my match').click();
  await expect(page.getByText('Handmade amber tea mug')).toHaveCount(0);
  await button(page, 'Sign out').click();
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
  await expect(page.getByText(title)).toHaveCount(0);
});
