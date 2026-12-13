import { expect, test } from '@playwright/test';
import { signUp } from './helpers';

test.describe('Global search', () => {
  test('TC-SRCH-01 Ctrl K finds a role and opens it; "all jobs" opens the filtered job list', async ({ page }) => {
    await signUp(page, { sample: true, open: '/dashboard' });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog', { name: 'Search' });
    const box = dialog.getByRole('combobox', { name: 'Search roles, jobs and skills' });
    await expect(box).toBeFocused();

    await box.fill('backend');
    await dialog.getByRole('option', { name: /Backend Engineer/ }).first().click();
    await expect(page).toHaveURL(/\/atlas\/backend-engineer$/);
    await expect(dialog).toHaveCount(0);

    await page.keyboard.press('Control+k');
    await expect(box).toBeFocused();
    await box.fill('engineer');
    const all = dialog.getByRole('option', { name: /Search all jobs for “engineer”/ });
    await all.click();
    await expect(page).toHaveURL(/\/jobs\?q=engineer/);
  });

  test('TC-SRCH-02 Escape closes the search', async ({ page }) => {
    await signUp(page, { open: '/dashboard' });
    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog', { name: 'Search' });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
});
