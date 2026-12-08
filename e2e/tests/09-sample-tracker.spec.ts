import { expect, test } from '@playwright/test';
import { api, signUp } from './helpers';

test('TC-DEMO-TRACKER Dinh Dieu data populates the tracker and repeat loading does not duplicate it', async ({ page }) => {
  await signUp(page, { open: '/applications' });
  await page.getByRole('button', { name: 'Load demo tracker — Dinh Dieu', exact: true }).click();
  await expect(page.getByText(/10 demo applications across every stage/)).toBeVisible();
  const apps = await api(page, 'get', '/api/applications');
  expect(apps).toHaveLength(10);
  // Open applications sit on the board; closed ones are listed under it.
  await expect(page.locator('article')).toHaveCount(apps.filter((a: { stage: string }) => a.stage !== 'closed').length);
  const first = apps[0];
  await page.goto(`/applications/${first.id}`);
  await expect(page.getByRole('heading', { name: 'Timeline', exact: true })).toBeVisible();
  await expect(page.getByText('Fictional demo tracker created for Dinh Dieu.')).toBeVisible();
  await page.goto('/applications');
  await page.getByRole('button', { name: 'Load demo tracker — Dinh Dieu', exact: true }).click();
  expect(await api(page, 'get', '/api/applications')).toHaveLength(10);
});
