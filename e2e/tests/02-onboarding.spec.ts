import { expect, test } from '@playwright/test';
import { api, signUp } from './helpers';

test.describe('Getting-started guide', () => {
  test('TC-ONB-01 welcome page lists 15 steps in 5 phases with step 1 next', async ({ page }) => {
    await signUp(page, { open: '/welcome' });
    for (const phase of ['Set up your profile', 'Explore roles', 'Pick a job', 'Learn & verify', 'Apply']) {
      await expect(page.getByRole('tab', { name: new RegExp(phase) })).toBeVisible();
    }
    // The current phase is open with step 1 as the single next action.
    await expect(page.getByRole('heading', { name: 'Set up your profile' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Do it now' })).toBeVisible();
    await page.getByRole('tab', { name: /Apply/ }).click();
    await expect(page.getByText('Track the application and follow next actions')).toBeVisible();
  });

  test('TC-ONB-02 loading the sample profile completes step 1 and the journey moves on', async ({ page }) => {
    await signUp(page, { open: '/welcome' });
    await page.getByRole('button', { name: 'Load sample profile' }).click();
    await expect(page.getByText('Sample loaded — step 1 is done.')).toBeVisible();
    // Each step expands to explain what to do on its page.
    await page.getByRole('button', { name: /Complete a discovery or skill interview/ }).click();
    await expect(page.getByText('Click “Build blueprint”, then “Start interview”.')).toBeVisible();
    await page.goto('/atlas');
    const journey = page.getByRole('link', { name: /Your journey: 1 of 15/ });
    await expect(journey).toContainText('Next: Complete a discovery or skill interview');
    await page.goto('/dashboard');
    await page.getByRole('region', { name: 'Next step' }).getByRole('link', { name: 'Start interview' }).click();
    await expect(page).toHaveURL(/\/interviews\/new\?mode=discovery/);
  });

  test('TC-ONB-03 progress is derived from real activity (roles, matching, roadmap)', async ({ page }) => {
    await signUp(page, { sample: true });
    await page.goto('/atlas/ai-engineer');
    await expect(page.getByRole('heading', { name: 'AI Engineer', level: 1 })).toBeVisible();
    await page.goto('/atlas/cloud-engineer');
    await expect(page.getByRole('heading', { name: 'Cloud Engineer', level: 1 })).toBeVisible();
    await page.goto('/matching?role=ai-engineer');
    await expect(page.getByRole('region', { name: 'Match details' })).toBeVisible();
    await page.goto('/roadmap/ai-engineer');
    await expect(page.getByRole('group', { name: /roadmap chart/ })).toBeVisible();
    const ob = await api(page, 'get', '/api/onboarding');
    const done = Object.fromEntries(ob.steps.map((s: { key: string; done: boolean }) => [s.key, s.done]));
    expect(done).toMatchObject({ profile: true, roles: true, matching: true, roadmap: true, discovery: false });
  });

  test('TC-ONB-04 the sidebar journey card opens the guide', async ({ page }) => {
    await signUp(page, { open: '/jobs' });
    await page.getByRole('link', { name: /Your journey: 0 of 15/ }).click();
    await expect(page).toHaveURL(/\/welcome/);
  });

  test('TC-ONB-05 dashboard shows the next getting-started step', async ({ page }) => {
    await signUp(page, { sample: true, open: '/dashboard' });
    const next = page.getByRole('region', { name: 'Next step' });
    await expect(next).toContainText('Complete a discovery or skill interview');
    await expect(next.getByRole('img', { name: 'Journey progress 1 of 15' })).toBeVisible();
    await next.getByRole('button', { name: 'Later' }).click();
    await expect(next).toBeHidden();
  });
});
