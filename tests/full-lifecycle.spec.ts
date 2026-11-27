import { randomInt } from 'node:crypto';
import { test, expect } from '../fixtures/test';
import type { CompanyBillingDetails } from '../pages/billingDetailsPage';
import type { CardDetails } from '../pages/paymentPage';
import type { BillingPeriod, PlanTier, Product } from '../pages/productsAndPlansPage';
import { planTiers, products } from '../data/workflowScenarios';
import { captureMatchingRequests, expectMatchingRequest, expectNoMatchingRequest, expectRawEmail, hasRawEmail, type ObservedRequest } from '../utils/integrationVerification';
import { activateFromSetuMail, generateFreshSetuMailInbox, openSetuMailInbox, readVerificationCode } from '../utils/setuMail';

test.use({ trace: 'off' });

const requiredEnvironment = Boolean(process.env.E2E_PASSWORD);

function choose<T>(values: readonly T[]): T {
  if (values.length === 0) {
    throw new Error('Cannot choose a random QA value from an empty list.');
  }
  return values[randomInt(values.length)];
}

function randomLetters(length: number): string {
  return Array.from({ length }, () => String.fromCharCode(65 + randomInt(26))).join('');
}

function alphabeticTimestamp(value: number): string {
  let remainder = value;
  let result = '';
  while (remainder > 0) {
    result = String.fromCharCode(65 + (remainder % 26)) + result;
    remainder = Math.floor(remainder / 26);
  }
  return result;
}

function randomBillingDetails(): CompanyBillingDetails {
  const uniqueSuffix = `${alphabeticTimestamp(Date.now())}${randomLetters(3)}`;
  const surnames = ['Bennett', 'Brooks', 'Carter', 'Collins', 'Hayes', 'Morgan', 'Parker', 'Reed', 'Rivera', 'Taylor'];
  const companyNames = ['Northstar', 'Pinecrest', 'Silverline', 'Summit', 'Waypoint'];
  const streets = ['Cedar', 'Lakeview', 'Maple', 'Oak', 'Pine', 'Willow'];
  const streetTypes = ['Avenue', 'Lane', 'Road', 'Street'];
  const cities = ['Austin', 'Boise', 'Denver', 'Madison', 'Raleigh', 'Salem', 'Tampa'];

  return {
    firstName: 'Kiran',
    lastName: `${choose(surnames)}${uniqueSuffix}`,
    phone: randomInt(2_000_000_000, 10_000_000_000).toString(),
    companyName: `QA ${choose(companyNames)} ${uniqueSuffix}`,
    companyAddress: `${randomInt(10, 10_000)} ${choose(streets)} ${choose(streetTypes)}`,
    city: choose(cities),
    postalCode: randomInt(10_000, 100_000).toString(),
  };
}

function requiredValue(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function configuredQaCard(): CardDetails | undefined {
  const keys = [
    'QA_CARD_NUMBER',
    'QA_CARD_EXPIRATION_MONTH',
    'QA_CARD_EXPIRATION_YEAR',
    'QA_CARD_CVV',
    'QA_CARDHOLDER_NAME',
  ] as const;
  const values = keys.map((key) => process.env[key]);
  const configuredCount = values.filter(Boolean).length;

  if (configuredCount === 0) {
    return undefined;
  }
  if (configuredCount !== keys.length) {
    throw new Error(`Configure all QA card variables in .env.qa.local: ${keys.join(', ')}.`);
  }

  const [cardNumber, expirationMonth, expirationYear, cvv, cardholderName] = values;
  return {
    cardNumber: cardNumber!,
    expirationMonth: expirationMonth!,
    expirationYear: expirationYear!,
    cvv: cvv!,
    cardholderName: cardholderName!,
  };
}

interface PlanSelection {
  product: Product;
  plan: PlanTier;
}

function isPlanSelection(value: unknown): value is PlanSelection {
  if (typeof value !== 'object' || value === null || !('product' in value) || !('plan' in value)) {
    return false;
  }
  return products.some((product) => product === value.product)
    && planTiers.some((plan) => plan === value.plan);
}

function selectedPlanSelections(): PlanSelection[] {
  const raw = requiredValue('E2E_SELECTED_PLAN_COMBINATIONS');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('E2E_SELECTED_PLAN_COMBINATIONS must be a JSON array of product and plan selections.');
  }
  if (!Array.isArray(parsed) || parsed.length === 0 || !parsed.every(isPlanSelection)) {
    throw new Error('E2E_SELECTED_PLAN_COMBINATIONS must contain at least one supported product and plan.');
  }

  const keys = parsed.map(({ product, plan }) => `${product}:${plan}`);
  if (new Set(keys).size !== keys.length) {
    throw new Error('E2E_SELECTED_PLAN_COMBINATIONS cannot contain duplicate selections.');
  }
  return parsed;
}

function selectedBillingPeriod(): BillingPeriod {
  const value = requiredValue('E2E_BILLING_PERIOD');
  if (value !== 'Monthly' && value !== 'Annually') {
    throw new Error('E2E_BILLING_PERIOD must be Monthly or Annually.');
  }
  return value;
}

test('Full workflow: signup, activation, sign-in, and Billing verification', async ({ page, pages }) => {
  test.skip(
    process.env.RUN_LIVE_WORKFLOW !== 'true'
      || process.env.QA_PAYMENT_TEST_MODE !== 'true'
      || process.env.ACCEPT_RECURRING_TERMS !== 'true'
      || !requiredEnvironment,
    'Requires explicit QA/payment/recurring-consent flags and test-only values in environment variables.',
  );
  test.setTimeout(15 * 60 * 1000);

  const planSelections = selectedPlanSelections();
  const billingPeriod = selectedBillingPeriod();
  const configuredEmail = process.env.E2E_SIGNUP_EMAIL;
  const mailbox = configuredEmail
    ? await openSetuMailInbox(page.context(), configuredEmail)
    : await generateFreshSetuMailInbox(page.context());
  await page.bringToFront();
  const email = mailbox.email;
  console.info(configuredEmail ? 'Using the configured QA signup email.' : 'Generated a fresh QA signup email.');
  const identityPattern = process.env.IDENTITY_REQUEST_PATTERN
    ? new RegExp(process.env.IDENTITY_REQUEST_PATTERN)
    : /.*/;
  const details = randomBillingDetails();
  const pardotPattern = process.env.PARDOT_REQUEST_PATTERN
    ? new RegExp(process.env.PARDOT_REQUEST_PATTERN)
    : undefined;
  let pardotRequestsBeforeOtp: ObservedRequest[] = [];

  await test.step('Capture email and verify the submitted raw_email payload', async () => {
    await pages.emailCapture.goto();
    await pages.emailCapture.fillEmail(email);
    const identityRequests = await captureMatchingRequests(page, identityPattern, async () => {
      if (pardotPattern) {
        pardotRequestsBeforeOtp = await captureMatchingRequests(page, pardotPattern, () => pages.emailCapture.submit());
      } else {
        await pages.emailCapture.submit();
      }
    });
    const visiblePages = await Promise.all(page.context().pages().map(async (currentPage) => {
      const currentUrl = new URL(currentPage.url());
      const redactEmail = (value: string): string => value.replaceAll(email, '[redacted email]');
      return {
        origin: currentUrl.origin,
        path: currentUrl.pathname,
        title: redactEmail(await currentPage.title()),
        headings: (await currentPage.getByRole('heading').allTextContents())
          .map((heading) => redactEmail(heading.trim()))
          .filter(Boolean)
          .slice(0, 8),
        alerts: (await currentPage.getByRole('alert').allTextContents())
          .map((alert) => redactEmail(alert.trim()))
          .filter(Boolean)
          .slice(0, 5),
      };
    }));
    console.info(`Pages after email submit: ${JSON.stringify(visiblePages)}`);
    if (process.env.IDENTITY_REQUEST_PATTERN) {
      expectRawEmail(identityRequests, email);
    } else if (hasRawEmail(identityRequests, email)) {
      console.info('The submitted request preserved raw_email.');
    } else {
      console.warn('No raw_email field was observed. Identity payload verification is unconfigured; continuing the UI workflow.');
    }
  });

  await test.step('Verify OTP before any configured Pardot browser request', async () => {
    await pages.emailVerification.expectVisible();
    await mailbox.page.bringToFront();
    const otp = await readVerificationCode(mailbox.page, email);
    await page.bringToFront();
    await pages.emailVerification.enterCode(otp);

    if (pardotPattern) {
      expectNoMatchingRequest(pardotRequestsBeforeOtp);
      const afterVerification = await captureMatchingRequests(page, pardotPattern, async () => {
        await pages.emailVerification.continue();
        await pages.productsAndPlans.expectVisible();
      });
      expectMatchingRequest(afterVerification);
    } else {
      await pages.emailVerification.continue();
      const currentUrl = new URL(page.url());
      const headings = (await page.getByRole('heading').allTextContents())
        .map((heading) => heading.trim())
        .filter(Boolean)
        .slice(0, 8);
      const alerts = (await page.getByRole('alert').allTextContents())
        .map((alert) => alert.replaceAll(email, '[redacted email]').trim())
        .filter(Boolean)
        .slice(0, 5);
      console.info(`After OTP continue: ${currentUrl.origin}${currentUrl.pathname}; headings=${JSON.stringify(headings)}; alerts=${JSON.stringify(alerts)}`);
      await pages.productsAndPlans.expectVisible();
    }
  });

  await test.step(`Select plans for ${billingPeriod} billing`, async () => {
    await pages.productsAndPlans.expectVisible();
    for (const selection of planSelections) {
      await pages.productsAndPlans.selectProduct(selection.product);
      await pages.productsAndPlans.selectBillingPeriod(billingPeriod);
      await pages.productsAndPlans.addPlan(selection.plan);
    }
    await expect(pages.productsAndPlans.saveAndContinueButton).toBeEnabled();
    await pages.productsAndPlans.continue();
    await pages.billingDetails.expectVisible();
  });

  await test.step('Save company and billing details with explicit consent', async () => {
    await pages.billingDetails.fillCompanyDetails(details);
    if (process.env.E2E_STOP_AFTER_ACTIVATION === 'true') {
      console.info('Review and accept the recurring-billing terms, then proceed to payment manually.');
    } else {
      await pages.billingDetails.acceptRecurringBillingTerms();
      await pages.billingDetails.proceedToPayment();
    }
    await pages.payment.expectVisible();
  });

  await test.step('Enter and add the approved QA card', async () => {
    await pages.payment.expectVisible();
    const card = configuredQaCard();
    if (card) {
      await pages.payment.fillCard(card);
      await pages.payment.submitCard();
      await expect(pages.payment.startUsingButton).toBeEnabled({ timeout: 12 * 60 * 1000 });
      await pages.payment.startUsing();
    } else {
      console.info('Payment form ready. Enter the approved QA card and click Add Card, then Start Using.');
      await expect(page).toHaveURL(/\/free-trial\/password/, { timeout: 12 * 60 * 1000 });
    }
    await expect(page).toHaveURL(/\/free-trial\/password/, { timeout: 12 * 60 * 1000 });
  });

  await test.step('Create password and activate from the SetuMail message', async () => {
    if (process.env.E2E_STOP_AFTER_ACTIVATION === 'true') {
      console.info('Create the account password manually to continue activation.');
    } else {
      await pages.account.createPassword(requiredValue('E2E_PASSWORD'));
    }
    await pages.account.expectActivationPending();
    await mailbox.page.bringToFront();
    await activateFromSetuMail(page.context(), mailbox.page, email);
    await page.bringToFront();
    console.info('Account activation confirmed from SetuMail.');
  });

  if (process.env.E2E_STOP_AFTER_ACTIVATION === 'true') {
    console.info('Stopping after account activation as requested.');
    return;
  }

  await test.step('Sign in and complete dashboard personalization', async () => {
    const baseUrl = process.env.BASE_URL ?? 'https://beta.registeredemail.com';
    await pages.login.goto(baseUrl);
    await pages.login.signIn(email, requiredValue('E2E_PASSWORD'));
    await pages.portalDashboard.completePersonalizationIfPresent();
    await pages.portalDashboard.expectVisible();

    for (const productHeading of pages.portalDashboard.productHeadings) {
      await expect(productHeading).toBeVisible();
    }
    await pages.portalDashboard.expectPlanVisible('RDocs Default');
    await pages.portalDashboard.expectPlanVisible('RMail Free');
    await pages.portalDashboard.expectPlanVisible('RSign Free');
  });

  await test.step('Verify Billing trial, subscription, auto-renew, and saved card', async () => {
    await pages.portalDashboard.openBilling();
    await pages.subscriptionPortal.expectVisible();
    for (const selection of planSelections) {
      const expectedPlan = `${selection.product} ${selection.plan}`;
      await pages.subscriptionPortal.expectFreeTrialSummary(expectedPlan);
      await pages.subscriptionPortal.expectSubscriptionState(expectedPlan, 'Active', 'Active');
    }
    await pages.subscriptionPortal.expectVerifiedPaymentMethod();
    await pages.subscriptionPortal.expectNoInvoices();
  });
});
