import { test, expect } from '../fixtures/test';
import type { CompanyBillingDetails } from '../pages/billingDetailsPage';
import type { CardDetails } from '../pages/paymentPage';
import type { PlanTier, Product } from '../pages/productsAndPlansPage';
import { captureMatchingRequests, expectMatchingRequest, expectNoMatchingRequest, expectRawEmail, hasRawEmail, type ObservedRequest } from '../utils/integrationVerification';
import { activateFromSetuMail, generateFreshSetuMailInbox, readVerificationCode } from '../utils/setuMail';

test.use({ trace: 'off' });

const requiredEnvironment = [
  'E2E_PASSWORD',
  'E2E_FIRST_NAME',
  'E2E_LAST_NAME',
  'E2E_PHONE',
  'E2E_COMPANY_ADDRESS',
  'E2E_COUNTRY',
  'E2E_STATE',
  'E2E_CITY',
  'E2E_POSTAL_CODE',
].every((key) => Boolean(process.env[key]));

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
    throw new Error(`Configure all QA card variables in .env.local: ${keys.join(', ')}.`);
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

function selectedProduct(): Product {
  const value = process.env.E2E_PRODUCT ?? 'RMail';
  if (value !== 'RMail' && value !== 'RSign' && value !== 'RDocs') {
    throw new Error('E2E_PRODUCT must be RMail, RSign, or RDocs.');
  }
  return value;
}

function selectedPlan(): PlanTier {
  const value = process.env.E2E_PLAN ?? 'Standard';
  if (value !== 'Personal' && value !== 'Standard' && value !== 'Business') {
    throw new Error('E2E_PLAN must be Personal, Standard, or Business.');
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

  const mailbox = await generateFreshSetuMailInbox(page.context());
  const email = mailbox.email;
  console.info(`Fresh QA signup email: ${email}`);
  const identityPattern = process.env.IDENTITY_REQUEST_PATTERN
    ? new RegExp(process.env.IDENTITY_REQUEST_PATTERN)
    : /.*/;
  const details: CompanyBillingDetails = {
    firstName: requiredValue('E2E_FIRST_NAME'),
    lastName: requiredValue('E2E_LAST_NAME'),
    phone: requiredValue('E2E_PHONE'),
    companyName: process.env.E2E_COMPANY_NAME,
    companyAddress: requiredValue('E2E_COMPANY_ADDRESS'),
    country: requiredValue('E2E_COUNTRY'),
    state: requiredValue('E2E_STATE'),
    city: requiredValue('E2E_CITY'),
    postalCode: requiredValue('E2E_POSTAL_CODE'),
  };
  const product = selectedProduct();
  const plan = selectedPlan();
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
    const otp = await readVerificationCode(mailbox.page, email);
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

  await test.step('Select product and plan', async () => {
    await pages.productsAndPlans.expectVisible();
    await pages.productsAndPlans.selectProduct(product);
    await pages.productsAndPlans.addPlan(plan);
    await expect(pages.productsAndPlans.saveAndContinueButton).toBeEnabled();
    await pages.productsAndPlans.continue();
    await pages.billingDetails.expectVisible();
  });

  await test.step('Save company and billing details with explicit consent', async () => {
    await pages.billingDetails.fillCompanyDetails(details);
    await pages.billingDetails.acceptRecurringBillingTerms();
    await pages.billingDetails.proceedToPayment();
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
    await pages.account.createPassword(requiredValue('E2E_PASSWORD'));
    await pages.account.expectActivationPending();
    await activateFromSetuMail(page.context(), mailbox.page, email);
    console.info('Account activation confirmed from SetuMail.');
  });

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
    const expectedPlan = `${product} ${plan}`;
    await pages.portalDashboard.openBilling();
    await pages.subscriptionPortal.expectVisible();
    await pages.subscriptionPortal.expectFreeTrialSummary(expectedPlan);
    await pages.subscriptionPortal.expectSubscriptionState(expectedPlan, 'Active', 'Active');
    await pages.subscriptionPortal.expectVerifiedPaymentMethod();
    await pages.subscriptionPortal.expectNoInvoices();
  });
});
