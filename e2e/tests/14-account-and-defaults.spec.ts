import { expect, test } from '@playwright/test';
import { api, PASSWORD, signUp } from './helpers';

test.describe('Account, defaults and CV copies', () => {
  test('TC-ACC-01 rename the account and change the password (wrong current password is rejected)', async ({ page }) => {
    const { email } = await signUp(page, { name: 'Old Name', open: '/settings' });
    const account = page.getByRole('region', { name: 'Account' });
    const name = account.getByLabel('Display name');
    await expect(name).toHaveValue('Old Name');
    await name.fill('Linh Pham');
    await name.press('Enter');
    await expect(account.getByText('Name saved')).toBeVisible();
    expect((await api<{ user: { displayName: string } }>(page, 'get', '/api/auth/me')).user.displayName).toBe('Linh Pham');

    await account.getByRole('button', { name: 'Change password' }).click();
    await account.getByLabel('Current password').fill('not my password');
    await account.getByLabel('New password', { exact: true }).fill('a brand new secret');
    await account.getByLabel('Repeat new password').fill('a brand new secret');
    await account.getByRole('button', { name: 'Update password' }).click();
    await expect(account.getByRole('alert')).toHaveText('Your current password is incorrect');

    await account.getByLabel('Current password').fill(PASSWORD);
    await account.getByRole('button', { name: 'Update password' }).click();
    await expect(account.getByText('Changed. Other devices were signed out.')).toBeVisible();

    await page.request.post('/api/auth/logout');
    expect((await page.request.post('/api/auth/login', { data: { email, password: PASSWORD } })).status()).toBe(401);
    expect((await page.request.post('/api/auth/login', { data: { email, password: 'a brand new secret' } })).ok()).toBeTruthy();
  });

  test('TC-ACC-02 learning format and recording defaults are saved and used', async ({ page }) => {
    await signUp(page, { sample: true, open: '/settings' });
    const learn = page.getByRole('region', { name: 'Learning and interviews' });
    await learn.getByRole('radiogroup', { name: 'Preferred learning format' }).getByRole('radio', { name: 'YouTube videos' }).click();
    await expect(learn.getByRole('radio', { name: 'YouTube videos' })).toHaveAttribute('aria-checked', 'true');
    await learn.getByRole('radiogroup', { name: 'Interview recording' }).getByRole('radio', { name: 'Audio only' }).click();
    await page.reload();
    await expect(page.getByRole('radio', { name: 'YouTube videos' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('radio', { name: 'Audio only' })).toHaveAttribute('aria-checked', 'true');
    expect((await api<{ profile: { learningStyle: string } }>(page, 'get', '/api/profile')).profile.learningStyle).toBe('video');
  });

  test('TC-CV-08 duplicating a CV creates an editable copy with the same content', async ({ page }) => {
    await signUp(page, { sample: true });
    const made = await api<{ resume: { id: number; title: string } }>(page, 'post', '/api/resumes', { kind: 'master', language: 'en', template: 'classic' });
    await page.goto('/resume?all=1');
    await page.getByRole('button', { name: `Duplicate ${made.resume.title}` }).click();
    await expect(page).toHaveURL(/\/resume\/\d+/);
    expect(page.url()).not.toMatch(new RegExp(`/resume/${made.resume.id}(\\?|$)`));
    const list = await api<{ id: number; title: string }[]>(page, 'get', '/api/resumes');
    expect(list.map((r) => r.title)).toContain(`${made.resume.title} (copy)`);
  });
});
