import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function login(page: Page, register = false) {
  if (register) await page.getByLabel('Your name', { exact: true }).fill('Alex');
  await page.getByLabel('Email address', { exact: true }).fill('alex@example.test');
  await page.getByLabel('Demo password', { exact: true }).fill('sample123');
  await page.getByRole('button', { name: register ? 'Create account' : 'Log in', exact: true }).click();
}
async function review(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(result.violations).toEqual([]);
}
for (const width of [320, 390, 768, 1440]) {
  test(`customer registration, ticket, cancellation and leave at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/demo');
    await review(page);
    await page.getByRole('link', { name: 'Join a queue', exact: true }).click();
    await page.getByRole('link', { name: 'Create an account', exact: true }).click();
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    await expect(page.getByLabel('Your name', { exact: true })).toBeFocused();
    await review(page);
    await login(page, true);
    await page.getByLabel('Queue code').fill('CAMPUS');
    await page.getByRole('button', { name: 'Find queue' }).click();
    await expect(page.getByRole('button', { name: 'Join queue', exact: true })).toBeVisible();
    await review(page);
    await page.getByRole('button', { name: 'Join queue', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Your ticket' })).toBeVisible();
    await review(page);
    await page.screenshot({ path: `test-results/ticket-${width}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Leave queue', exact: true }).click();
    await review(page);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.getByText('Your place in line', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Leave queue', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Leave queue', exact: true }).click();
    await expect(page.getByText('You left the queue', { exact: true })).toBeVisible();
  });
  test(`host creation, management and failure recovery at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/demo/host');
    await login(page);
    await expect(page.getByRole('heading', { name: 'Your queues' })).toBeVisible();
    await expect(page.getByText('Loading your queues…')).toBeHidden();
    await review(page);
    await page.screenshot({ path: `test-results/host-${width}.png`, fullPage: true });
    await page.getByLabel('Queue name', { exact: true }).fill('Review queue');
    await page.getByLabel('Capacity', { exact: true }).fill('12');
    await page.getByRole('button', { name: 'Create queue' }).click();
    await expect(page.getByRole('status')).toContainText('Review queue created');
    await page.goto('/demo/host/queues/CAMPUS');
    await login(page);
    await expect(page.getByRole('heading', { name: 'Student services', exact: true })).toBeVisible();
    await review(page);
    await page.getByText('Demo controls (mock data)', { exact: true }).click();
    await page.getByLabel('Make the next save fail').check();
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Couldn’t change');
    await page.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
  });
}

test('shared destination, copy fallback and share cancellation', async ({ page, context }) => {
  await page.goto('/demo/join/CAMPUS');
  await expect(page).toHaveURL(/demo\/login\?redirectTo=/);
  await login(page);
  await expect(page).toHaveURL(/demo\/join\/CAMPUS$/);
  await page.getByRole('button', { name: 'Join queue', exact: true }).click();
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('denied'); } } });
  });
  await page.getByRole('button', { name: 'Share queue' }).click();
  await expect(page.getByRole('status')).toContainText('/demo/join/CAMPUS');
  await page.setViewportSize({ width: 320, height: 900 });
  await review(page);
  await page.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { throw new DOMException('Cancelled', 'AbortError'); } }));
  await page.getByRole('button', { name: 'Share queue' }).click();
  await expect(page.getByText('Couldn’t share.', { exact: false })).toHaveCount(0);
  await page.getByText('Demo controls (mock data)', { exact: true }).click();
  await page.getByRole('combobox', { name: /^Connection/ }).selectOption('offline');
  await expect(page.getByText('Last known wait', { exact: false })).toBeVisible();
});

test('full, paused, closed, missing and failed lookup', async ({ page }) => {
  for (const [code, text] of [['FULL', 'This queue is full'], ['PAUSED', 'The host has paused'], ['CLOSED', 'This queue is closed'], ['UNKNOWN', 'No queue found'], ['ERROR', 'Something went wrong']]) {
    await page.goto(`/demo/join/${code}`);
    await login(page);
    await expect(page.getByText(text, { exact: false })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Join queue', exact: true })).toHaveCount(0);
  }
});

test('keyboard focus, validation associations and Escape cancellation', async ({ page }) => {
  await page.goto('/demo/login');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeVisible();
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  const email = page.getByLabel('Email address', { exact: true });
  await expect(email).toBeFocused();
  await expect(email).toHaveAttribute('aria-describedby', 'email-error');
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  expect(await email.evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe('none');
  await login(page);
  await page.getByLabel('Queue code').fill('CAMPUS');
  await page.getByRole('button', { name: 'Find queue' }).click();
  await page.getByRole('button', { name: 'Join queue', exact: true }).click();
  const leave = page.getByRole('button', { name: 'Leave queue', exact: true });
  await leave.click();
  await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Leave queue', exact: true })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(leave).toBeFocused();
});

test('dashboard empty/error states and successful clipboard fallback', async ({ page }) => {
  await page.goto('/demo/host');
  await login(page);
  await page.getByText('Demo controls (mock data)', { exact: true }).click();
  await page.getByRole('combobox', { name: /^Dashboard data/ }).selectOption('empty');
  await expect(page.getByText('You don’t have any queues yet.', { exact: false })).toBeVisible();
  await page.getByRole('combobox', { name: /^Dashboard data/ }).selectOption('error');
  await expect(page.getByText('We couldn’t load your queues.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByText('We couldn’t load your queues.', { exact: true })).toBeHidden();
  await page.goto('/demo/host/queues/CAMPUS');
  await login(page);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => { (window as any).copiedLink = text; } } });
  });
  await page.getByRole('button', { name: 'Share queue' }).click();
  await expect(page.getByText('Queue link copied.', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as any).copiedLink)).toBe('http://127.0.0.1:4198/demo/join/CAMPUS');
});

test('header, mobile menu and logo options across widths', async ({ page }) => {
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/preview');
    await expect(page.getByRole('heading', { name: 'Logo directions' })).toBeVisible();
    await review(page);
    if (width < 640) {
      const menu = page.getByRole('button', { name: 'Menu', exact: true });
      await menu.click();
      await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'For business' })).toBeVisible();
      await review(page);
      await page.keyboard.press('Escape');
      await expect(menu).toBeFocused();
      await expect(menu).toHaveAttribute('aria-expanded', 'false');
      await menu.click();
    }
    await page.screenshot({ path: `test-results/branding-${width}.png`, fullPage: true });
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Log in', exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    if (width < 640) await expect(page.getByRole('button', { name: 'Menu', exact: true })).toHaveAttribute('aria-expanded', 'false');
  }
});
