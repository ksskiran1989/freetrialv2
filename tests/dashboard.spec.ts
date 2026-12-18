import { test, expect } from '../fixtures/test';
import { assertSetuMailAddress } from '../utils/setuMail';

const dashboardUrl = process.env.PORTAL_DASHBOARD_URL;
const storageState = process.env.PORTAL_STORAGE_STATE;
const cancellationStorageState = process.env.PORTAL_CANCELLATION_STORAGE_STATE;
const paidConversionStorageState = process.env.PORTAL_PAID_CONVERSION_STORAGE_STATE;
const expectedPlan = process.env.PORTAL_EXPECTED_PLAN
  ?? `${process.env.E2E_PRODUCT ?? 'RMail'} ${process.env.E2E_PLAN ?? 'Standard'}`;

test.use({
  storageState: storageState || undefined,
});

test.describe('RPortal dashboard', () => {
  test.beforeEach(async ({ page, pages }) => {
    test.skip(
      process.env.RUN_LIVE_WORKFLOW !== 'true' || !dashboardUrl || !storageState,
      'Requires an authenticated portal storage state and verified dashboard URL.',
    );
    // RPortal's dashboard is slow to finish loading; the default 30 s doesn't cover the page plus the checks.
    test.setTimeout(2 * 60 * 1000);

    await page.goto(dashboardUrl!);
    await pages.portalDashboard.expectVisible();
  });

  test('TS016-TS018 @dashboard-readonly: shows product cards and assigned plan details', async ({ pages }) => {
    await test.step('Verify the dashboard product cards', async () => {
      for (const productHeading of pages.portalDashboard.productHeadings) {
        await expect(productHeading).toBeVisible();
      }
    });

    await test.step('Verify the default dashboard plans', async () => {
      await pages.portalDashboard.expectPlanVisible('RDocs Default');
      await pages.portalDashboard.expectPlanVisible('RMail Free');
      await pages.portalDashboard.expectPlanVisible('RSign Free');
    });
  });

  test('TS016-TS018 @dashboard-readonly: Billing shows free-trial status and active subscription', async ({ pages }) => {
    await test.step('Open the subscription portal from the dashboard menu', async () => {
      await pages.portalDashboard.openBilling();
      await pages.subscriptionPortal.expectVisible();
    });

    await test.step('Verify the free-trial summary and plan', async () => {
      await pages.subscriptionPortal.expectFreeTrialSummary(expectedPlan);
      await expect(pages.subscriptionPortal.activateNowButton).toBeVisible();
      await expect(pages.subscriptionPortal.cancelSubscriptionControl).toBeVisible();
    });

    await test.step('Verify the subscription table reports the plan as active', async () => {
      await pages.subscriptionPortal.expectActiveSubscription(expectedPlan);
    });

    await test.step('Verify subscription and auto-renew statuses independently', async () => {
      await pages.subscriptionPortal.expectSubscriptionState(expectedPlan, 'Active', 'Active');
    });
  });
});

test.describe('RPortal existing account dashboard', () => {
  test.use({
    storageState: undefined,
  });

  test('TS016-TS018 @dashboard-login: login and verify dashboard and Billing', async ({ page, pages }) => {
    const accountEmail = process.env.PORTAL_EXISTING_ACCOUNT_EMAIL;
    const accountPassword = process.env.E2E_PASSWORD;
    test.skip(
      process.env.RUN_LIVE_WORKFLOW !== 'true' || !accountEmail || !accountPassword,
      'Requires live workflow mode and existing QA account credentials.',
    );
    assertSetuMailAddress(accountEmail!);
    test.setTimeout(2 * 60 * 1000);

    const baseUrl = process.env.BASE_URL ?? 'https://beta.registeredemail.com';
    await pages.login.goto(baseUrl);
    await pages.login.signIn(accountEmail!, accountPassword!);
    await pages.portalDashboard.completePersonalizationIfPresent();
    await pages.portalDashboard.expectVisible();

    for (const productHeading of pages.portalDashboard.productHeadings) {
      await expect(productHeading).toBeVisible();
    }
    await pages.portalDashboard.expectPlanVisible('RDocs Default');
    await pages.portalDashboard.expectPlanVisible('RMail Free');
    await pages.portalDashboard.expectPlanVisible('RSign Free');

    await pages.portalDashboard.openBilling();
    await pages.subscriptionPortal.expectVisible();
    await pages.subscriptionPortal.expectFreeTrialSummary(expectedPlan);
    await pages.subscriptionPortal.expectSubscriptionState(expectedPlan, 'Active', 'Active');
    await pages.subscriptionPortal.expectVerifiedPaymentMethod();
    await pages.subscriptionPortal.expectNoInvoices();
  });
});

test.describe('RPortal trial cancellation', () => {
  test.use({
    storageState: cancellationStorageState || undefined,
  });

  test('TS018 @dashboard-cancel: cancellation leaves subscription and auto-renew non-inactive', async ({ page, pages }) => {
    test.skip(
      process.env.RUN_LIVE_WORKFLOW !== 'true'
        || process.env.PORTAL_ALLOW_CANCELLATION !== 'true'
        || !dashboardUrl
        || !cancellationStorageState,
      'Requires explicit cancellation opt-in and a separate active-trial QA account.',
    );

    await page.goto(dashboardUrl!);
    await pages.portalDashboard.expectVisible();
    await pages.portalDashboard.openBilling();
    await pages.subscriptionPortal.expectVisible();
    await pages.subscriptionPortal.expectFreeTrialSummary(expectedPlan);
    await pages.subscriptionPortal.expectActiveSubscription(expectedPlan);
    await pages.subscriptionPortal.cancelFreeTrial();
    await pages.subscriptionPortal.expectCancellationResult(expectedPlan);
  });
});

test.describe('RPortal paid conversion', () => {
  test.use({
    storageState: paidConversionStorageState || undefined,
  });

  test('TS017 @dashboard-activate: Activate Now purchases the plan and adds an invoice', async ({ page, pages }) => {
    test.skip(
      process.env.RUN_LIVE_WORKFLOW !== 'true'
        || process.env.QA_PAYMENT_TEST_MODE !== 'true'
        || process.env.PORTAL_ALLOW_PAID_CONVERSION !== 'true'
        || !dashboardUrl
        || !paidConversionStorageState,
      'Requires approved QA payment mode, explicit paid-conversion opt-in, and a separate trial account.',
    );

    await page.goto(dashboardUrl!);
    await pages.portalDashboard.expectVisible();
    await pages.portalDashboard.openBilling();
    await pages.subscriptionPortal.expectVisible();
    await pages.subscriptionPortal.expectFreeTrialSummary(expectedPlan);
    await pages.subscriptionPortal.expectActiveSubscription(expectedPlan);
    await pages.subscriptionPortal.expectNoInvoices();
    await pages.subscriptionPortal.activateNowButton.click();
    await pages.subscriptionPortal.expectPaidActivationResult(expectedPlan);
  });
});
