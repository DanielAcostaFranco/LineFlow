import { test, expect } from '@playwright/test';

test('timer survives refresh; completion updates samples; pause preserves service', async ({ page }) => {
  const morning = Date.parse('2026-12-02T17:00:00Z');
  await page.clock.setFixedTime(morning);
  await page.goto('/demo/host/queues/CAMPUS');
  async function login() {
    await page.getByLabel('Email address', {exact:true}).fill('host@example.test');
    await page.getByLabel('Demo password', {exact:true}).fill('sample123');
    await page.getByRole('button', {name:'Log in', exact:true}).click();
  }
  await login();
  await expect(page.getByRole('heading', {name:'Initial estimate', exact:true})).toBeVisible();
  await expect(page.getByText('4:40 PM', {exact:true})).toBeVisible();
  await expect(page.getByRole('textbox', {name:'Average service time (minutes)'})).toHaveCount(0);
  await page.getByRole('button', {name:'Start serving', exact:true}).click();
  await expect(page.getByRole('timer')).toHaveText('0:00');
  await page.clock.setFixedTime(morning + 7 * 60000);
  await expect(page.getByRole('timer')).toHaveText('7:00');
  await page.reload();
  await login();
  await expect(page.getByRole('timer')).toHaveText('7:00');
  await page.getByRole('button', {name:'Complete', exact:true}).click();
  await expect(page.getByText('1 completed services', {exact:false})).toBeVisible();
  await expect(page.getByRole('button', {name:'Close', exact:true})).toHaveCount(0);
  await page.getByRole('button', {name:'Pause', exact:true}).click();
  await expect(page.getByText('New joins are paused. Resume with Start.', {exact:true})).toBeVisible();
  await expect(page.getByRole('button', {name:'Start', exact:true})).toBeEnabled();
  await expect(page.getByRole('heading', {name:'Waiting (3 / 25)', exact:true})).toBeVisible();
  await page.getByRole('button', {name:'Call next', exact:true}).click();
  await page.getByRole('button', {name:'Start serving', exact:true}).click();
  await expect(page.getByRole('timer')).toHaveText('0:00');
});

test('cutoff closes exactly at 4:40 and survives refresh without deleting waiting tickets', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-02T23:39:59Z'));
  await page.goto('/demo/host/queues/CAMPUS');
  await page.getByLabel('Email address', {exact:true}).fill('host@example.test');
  await page.getByLabel('Demo password', {exact:true}).fill('sample123');
  await page.getByRole('button', {name:'Log in', exact:true}).click();
  await expect(page.getByRole('button', {name:'Pause', exact:true})).toBeEnabled();
  await page.clock.setFixedTime(new Date('2026-12-02T23:40:00Z'));
  await expect(page.getByText('Admission has ended for today.', {exact:true})).toBeVisible();
  await expect(page.getByRole('heading', {name:'Waiting (3 / 25)', exact:true})).toBeVisible();
  await expect(page.getByRole('button', {name:'Start', exact:true})).toBeDisabled();
  await page.reload();
  await page.getByLabel('Email address', {exact:true}).fill('host@example.test');
  await page.getByLabel('Demo password', {exact:true}).fill('sample123');
  await page.getByRole('button', {name:'Log in', exact:true}).click();
  await expect(page.getByText('Admission has ended for today.', {exact:true})).toBeVisible();
  await page.goto('/demo/join/CAMPUS');
  await page.getByLabel('Email address', {exact:true}).fill('customer@example.test');
  await page.getByLabel('Demo password', {exact:true}).fill('sample123');
  await page.getByRole('button', {name:'Log in', exact:true}).click();
  await expect(page.getByText('This queue is closed for today.', {exact:true})).toBeVisible();
  await expect(page.getByRole('button', {name:'Join queue', exact:true})).toHaveCount(0);
});
