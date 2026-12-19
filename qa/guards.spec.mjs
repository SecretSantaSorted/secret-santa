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
};

test('unsaved-changes guards protect Wishlist and Rules edits, and past-deadline disables edits cleanly', async ({ site, context, page }) => {
  const title = 'Guard check exchange';
  await newAccount(page, site + '/exchange/?start=create', 'host');
  await page.getByLabel('Exchange name').fill(title);
  await page.getByLabel('Gift budget').fill('1000');
  await person(page, 'Tara', 'Delhi');
  await button(page, 'Create exchange').click();
  const invitation = await page.getByLabel('Invite link', { exact: true }).inputValue();
  const invite = new URLSearchParams(new URL(invitation).hash.slice(1)).get('invite');

  const second = await context.newPage();
  await newAccount(second, site + '/exchange/?start=join', 'guest');
  await second.getByLabel('Invitation link or code').fill(invite);
  await person(second, 'Rohan', 'Pune');
  await button(second, 'Join exchange').click();
  await expect(second.getByRole('heading', { name: title })).toBeVisible();
  await second.close();

  await page.reload();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();

  // Wishlist unsaved guard: cancel keeps draft, saving clears badge, empty list shows hint.
  await button(page, 'My wishlist').click();
  await page.getByLabel('Gift idea').fill('Ceramic pour-over');
  await expect(page.getByText('Unsaved changes')).toBeVisible();
  await fit(page);
  await button(page, 'Rules').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('your wishlist');
  await button(dialog, 'Cancel').click();
  await expect(page.getByLabel('Gift idea')).toHaveValue('Ceramic pour-over');

  await button(page, 'My exchanges').click();
  await expect(dialog).toContainText('your wishlist');
  await button(dialog, 'Cancel').click();
  await expect(page.getByLabel('Gift idea')).toHaveValue('Ceramic pour-over');

  await button(page, 'Save wishlist').click();
  await expect(page.getByText('Your private wishlist has been saved.')).toBeVisible();
  await expect(page.getByText('Unsaved changes')).toHaveCount(0);

  // Removing all draft wishes shows a helpful empty state.
  await page.getByRole('button', { name: 'Remove wish 1' }).click();
  await expect(page.getByText('No wishes listed.')).toBeVisible();
  await expect(page.getByText('Unsaved changes')).toBeVisible();
  await button(page, 'Rules').click();
  await expect(dialog).toContainText('your wishlist');
  await button(dialog, 'Discard changes').click();

  // Rules personal exclusions guard.
  await expect(page.getByRole('heading', { name: 'Keep a pair apart' })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Rohan' }).check();
  await expect(page.getByText('Unsaved changes')).toBeVisible();
  await button(page, 'People').click();
  await expect(dialog).toContainText('your private exclusions');
  await button(dialog, 'Discard changes').click();

  // Rules pair exclusion guard + duplicate pair filtering.
  await button(page, 'Rules').click();
  await page.getByLabel('First person').selectOption({ label: 'Tara' });
  await expect(page.getByText('Unsaved selection')).toBeVisible();
  await page.getByLabel('Second person').selectOption({ label: 'Rohan' });
  await button(page, 'Exclude pair').click();
  await expect(page.getByText('Pair excluded in both directions.')).toBeVisible();
  await expect(page.getByText('Unsaved selection')).toHaveCount(0);

  await page.getByLabel('First person').selectOption({ label: 'Tara' });
  await expect(page.getByLabel('Second person')).toBeDisabled();
  await expect(page.getByLabel('Second person')).toContainText('No remaining pairs');
  await button(page, 'People').click();
  await expect(dialog).toContainText('your pending pair rule');
  await button(dialog, 'Discard changes').click();

  // Past-deadline parity: simulate an expired exchange response and verify read-only UI.
  await page.route('**/api/exchanges/*', async route => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const json = await response.json();
    if (json?.exchange) json.exchange.deadline = '2020-01-01';
    await route.fulfill({ response, json });
  });
  await button(page, 'Refresh').click();
  await expect(button(page, 'Create a new link')).toBeDisabled();
  await expect(page.getByText('Gift day has passed. New invitations are disabled.')).toBeVisible();
  await button(page, 'My wishlist').click();
  await expect(page.getByText('Gift day has passed. Your wishlist is now read-only.')).toBeVisible();
  await button(page, 'Rules').click();
  await expect(page.getByText('Gift day has passed. Rules are now read-only.')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Rohan' })).toBeDisabled();
  await button(page, 'Settings').click();
  await expect(page.getByText('Gift day has passed. Name and city details are now read-only.')).toBeVisible();
  await fit(page);
});
