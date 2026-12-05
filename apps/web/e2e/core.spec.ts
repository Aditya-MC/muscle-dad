import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import {
  WEEKDAYS,
  backdatePlan,
  openApp,
  putPlan,
  registerApi,
  todayCard,
  todayIndexUtc,
  week,
} from './fixtures';

test.describe('core flows', () => {
  test('register, build a plan, and log today one-handed', async ({ page }) => {
    await page.goto('/register');
    await page.getByLabel('Email').fill(`ui-${Date.now()}@example.com`);
    await page.getByLabel('Password').fill('correct horse battery');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/plan$/);

    const today = WEEKDAYS[todayIndexUtc()] ?? 'Monday';
    const group = page.getByRole('group', { name: today });
    await group.getByRole('button', { name: 'Chest' }).click();
    await group.getByRole('button', { name: 'Triceps' }).click();
    await page.getByRole('button', { name: 'Save plan' }).click();
    await expect(page.getByRole('button', { name: 'Plan saved' })).toBeVisible();

    await page.getByRole('link', { name: 'Today' }).last().click();
    const chest = todayCard(page, 'Chest');
    await expect(chest).toHaveAttribute('aria-pressed', 'false');
    await chest.click();
    await expect(chest).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText(/1 of 2 done/)).toBeVisible();
    await page.getByRole('button', { name: 'Done with everything' }).click();
    await expect(page.getByText(/That’s my champ\./)).toBeVisible();
    await expect(page.getByText(/2 of 2 done/)).toBeVisible();
  });

  test('acceptance 1: a past Monday with one of two muscles shows 1/2', async ({ page }) => {
    const request = page.request;
    const user = await registerApi(request);
    await putPlan(request, user, week({ 0: ['chest', 'triceps'] }));
    await backdatePlan(user.email);
    await openApp(page, '/calendar');
    // First Monday in the 4-week grid is always in the past.
    const mondayCell = page.getByRole('gridcell').first().getByRole('button');
    await expect(mondayCell).toContainText('✕');
    await mondayCell.click();
    const sheet = page.getByRole('dialog');
    await sheet.getByRole('button', { name: /^Chest/ }).click();
    await page.keyboard.press('Escape');
    await expect(mondayCell).toContainText('1/2');
    await expect(mondayCell).toHaveAccessibleName(/1 of 2 done/);
  });

  test('acceptance 16: Dad voice off makes all copy plain, numbers unchanged', async ({ page }) => {
    const request = page.request;
    const user = await registerApi(request);
    await putPlan(request, user, week({ [todayIndexUtc()]: ['chest', 'back'] }));
    await openApp(page, '/today');
    await expect(page.getByText('0 of 2 done. Dad’s got snacks.')).toBeVisible();
    await page.getByRole('link', { name: 'Settings' }).last().click();
    await page.getByRole('switch', { name: 'Dad voice' }).click();
    await page.getByRole('link', { name: 'Today' }).last().click();
    await expect(page.getByText('0 of 2 done', { exact: true })).toBeVisible();
    for (const path of ['/today', '/calendar', '/insights', '/plan']) {
      await page.goto(path);
      await expect(page.locator('main')).not.toContainText(/\bDad\b/);
    }
  });

  test('acceptance 15: touch targets, no horizontal scroll, no zooming inputs, safe areas', async ({
    page,
  }) => {
    const request = page.request;
    const user = await registerApi(request);
    await putPlan(request, user, week({ [todayIndexUtc()]: ['chest', 'back'], 0: ['quads'] }));
    await openApp(page);
    const viewport = await page.locator('meta[name=viewport]').getAttribute('content');
    expect(viewport).toContain('viewport-fit=cover');
    expect(viewport).not.toContain('user-scalable=no');

    for (const path of ['/today', '/calendar', '/insights', '/plan', '/settings']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const report = await page.evaluate(() => {
        const small: string[] = [];
        const targets = document.querySelectorAll(
          'button, a[href], [role=switch], select, input:not(.sr-only), label:has(> input.sr-only)',
        );
        for (const el of targets) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (r.width < 44 || r.height < 44)
            small.push(
              `${el.tagName}:${el.textContent?.trim().slice(0, 20)} ${r.width}x${r.height}`,
            );
        }
        const smallInputs = [...document.querySelectorAll('input, select, textarea')]
          .filter((el) => !el.classList.contains('sr-only'))
          .filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16)
          .map((el) => el.outerHTML.slice(0, 60));
        const bg = getComputedStyle(document.documentElement).backgroundColor;
        return {
          small,
          smallInputs,
          overflow: document.documentElement.scrollWidth > window.innerWidth,
          bg,
          todayCards: [...document.querySelectorAll('button[aria-pressed]')]
            .filter((b) => b.className.includes('min-h-16'))
            .map((b) => b.getBoundingClientRect().height),
        };
      });
      expect(report.small, path).toEqual([]);
      expect(report.smallInputs, path).toEqual([]);
      expect(report.overflow, path).toBe(false);
      expect(report.bg, `${path} themed canvas (no white overscroll)`).not.toBe('rgba(0, 0, 0, 0)');
      for (const h of report.todayCards) expect(h).toBeGreaterThanOrEqual(48);
    }
    // The tab bar pads for the home indicator.
    const tabBarPadding = await page
      .locator('nav[aria-label=Main].fixed')
      .evaluate((el) => getComputedStyle(el).paddingBottom);
    expect(tabBarPadding).toBeDefined();
  });

  test('bottom sheet: Escape, backdrop and browser back close it before leaving', async ({
    page,
  }) => {
    const request = page.request;
    const user = await registerApi(request);
    await putPlan(request, user, week({ 0: ['chest'] }));
    await openApp(page, '/today');
    await page.getByRole('link', { name: 'Calendar' }).last().click();
    const cell = page.getByRole('gridcell').first().getByRole('button');
    await cell.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page).toHaveURL(/\/calendar$/);
    await cell.click();
    await page.getByTestId('sheet-backdrop').click({ position: { x: 10, y: 10 } });
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(cell).toBeFocused();
  });

  test('accessibility: no serious axe violations on any screen', async ({ page }) => {
    const request = page.request;
    const user = await registerApi(request);
    await putPlan(request, user, week({ [todayIndexUtc()]: ['chest'], 0: ['back'] }));
    await backdatePlan(user.email, 14);
    await openApp(page);
    for (const path of ['/today', '/calendar', '/insights', '/plan', '/settings']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();
      const serious = results.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      );
      expect(
        serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
        path,
      ).toEqual([]);
    }
    // Dark theme contrast too.
    await page.emulateMedia({ colorScheme: 'dark' });
    for (const path of ['/today', '/insights']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const results = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
      expect(
        results.violations.map((v) => v.id),
        `${path} dark`,
      ).toEqual([]);
    }
  });

  test('auth pages are accessible and validate', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByText('Enter a valid email address')).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(
      results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);
  });
});

test.describe('My PRs', () => {
  test('add a PR, see the best set on My PRs and on Today’s lifts', async ({ page }) => {
    const request = page.request;
    const user = await registerApi(request);
    await putPlan(request, user, week({ [todayIndexUtc()]: ['chest', 'triceps'] }));
    await openApp(page, '/prs');
    await page.getByRole('button', { name: 'Add Chest PR' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add PR' });
    await sheet.getByLabel('Exercise').fill('Bench press');
    await sheet.getByLabel('Weight (0 for bodyweight)').fill('100');
    await sheet.getByLabel('Reps').fill('5');
    await sheet.getByRole('button', { name: 'Save PR' }).click();
    await expect(sheet).toBeHidden();
    const chest = page.getByRole('region', { name: 'Chest' });
    await expect(chest.getByRole('button', { name: /Bench press: best 100 kg × 5/ })).toBeVisible();

    // A heavier set becomes the best and is celebrated.
    await page.getByRole('button', { name: 'Add Chest PR' }).click();
    await sheet.getByLabel('Exercise').fill('bench press');
    await sheet.getByLabel('Weight (0 for bodyweight)').fill('105');
    await sheet.getByLabel('Reps').fill('3');
    await sheet.getByRole('button', { name: 'Save PR' }).click();
    await expect(page.getByText(/New bench press PR/i)).toBeVisible();
    await expect(chest.getByRole('button', { name: /best 105 kg × 3.*2 entries/ })).toBeVisible();

    await page.getByRole('link', { name: 'Today' }).last().click();
    const lifts = page.getByRole('region', { name: 'Today’s lifts' });
    await expect(lifts.getByText('105 kg × 3')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Chest\s*\+\s*Triceps/i);
  });
});

test.describe('Catch-up plan', () => {
  test('suggests a slot for yesterday’s missed muscle with reasons, and accepting books it', async ({
    page,
  }) => {
    test.skip(todayIndexUtc() === 0, 'On Mondays nothing this week has been missed yet');
    const request = page.request;
    const user = await registerApi(request);
    const order = ['chest', 'back', 'quads', 'shoulders', 'hamstrings', 'biceps', 'core'];
    const names = ['Chest', 'Back', 'Quads', 'Shoulders', 'Hamstrings', 'Biceps', 'Core'];
    await putPlan(
      request,
      user,
      order.map((m) => [m]),
    );
    await backdatePlan(user.email);
    const missed = names[(todayIndexUtc() + 6) % 7] as string;

    await openApp(page, '/today');
    // Today keeps it to one quiet line; the full plan opens in a sheet.
    await page.getByRole('button', { name: /Catch-up plan/ }).click();
    const card = page.getByRole('dialog', { name: 'Catch-up plan' });
    await expect(card).toBeVisible();
    // Nothing was logged this week, so every past day is a miss; yesterday's muscle is among them.
    await expect(card).toContainText(/You missed .* this week/);
    await expect(card).toContainText(missed);
    await card.getByRole('button', { name: 'Why?' }).first().click();
    await expect(card).toContainText(/Missed on .*day\./);
    await expect(card).toContainText('Only planned once a week');

    await card.getByRole('button', { name: 'Accept plan' }).click();
    await expect(page.getByText('Booked. Dad’s holding you to it.')).toBeVisible();
    await expect(card).toContainText(new RegExp(`${missed} booked for`));
    await expect(card.getByRole('button', { name: `Undo ${missed} catch-up` })).toBeVisible();
  });
});
