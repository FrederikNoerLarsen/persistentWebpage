import { test, expect } from '@playwright/test';

test('home page renders and links work', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('link', { name: /apply/i }).first().click();
  await expect(page).toHaveURL(/\/apply$/);
  await expect(page.getByRole('heading', { name: /apply/i })).toBeVisible();
});

test('about and progression pages render', async ({ page }) => {
  await page.goto('/about');
  await expect(page.getByRole('heading', { name: /about persistent/i })).toBeVisible();
  await page.goto('/progression');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('admin is blocked when unauthenticated', async ({ page }) => {
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login/);
});

test('roster is blocked when unauthenticated', async ({ page }) => {
  await page.goto('/roster');
  await expect(page).toHaveURL(/\/login/);
});
