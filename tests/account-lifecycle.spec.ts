import { test, expect } from '../fixtures/test';
import { lifecycleStates } from '../data/workflowScenarios';

test.describe('Account lifecycle', () => {
  test('TS016-TS018: password page displays the observed requirements', async ({ page, pages }) => {
    test.skip(
      process.env.RUN_LIVE_WORKFLOW !== 'true' || !process.env.TEST_PASSWORD_URL,
      'Requires a verified password-page URL for a disposable QA account.',
    );
    await test.step('Verify the password controls and all visible rules', async () => {
      await page.goto(process.env.TEST_PASSWORD_URL!);
      await expect(pages.account.passwordInput).toBeVisible();
      await expect(pages.account.confirmPasswordInput).toBeVisible();
      await expect(page.getByText('At least one uppercase letter.')).toBeVisible();
      await expect(page.getByText('At least one lowercase letter.')).toBeVisible();
      await expect(page.getByText('At least one number.')).toBeVisible();
      await expect(page.getByText('At least one special character.')).toBeVisible();
      await expect(page.getByText('At least 8 characters in length.')).toBeVisible();
    });
  });

  for (const lifecycle of lifecycleStates) {
    const environmentKey = `DASHBOARD_STATUS_${lifecycle.replaceAll(' ', '_').toUpperCase()}`;
    test(`TS016-TS018: ${lifecycle} status contract`, async ({ page, pages }) => {
      test.skip(
        process.env.RUN_LIVE_WORKFLOW !== 'true'
          || !process.env.TEST_DASHBOARD_URL
          || !process.env[environmentKey],
        'Requires a verified dashboard URL and an observed exact status label for this lifecycle state.',
      );
      await page.goto(process.env.TEST_DASHBOARD_URL!);
      await pages.account.expectDashboardStatus(process.env[environmentKey]!);
    });
  }
});
