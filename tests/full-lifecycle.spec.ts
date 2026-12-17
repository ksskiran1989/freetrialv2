import { randomInt } from 'node:crypto';
import { test, expect } from '../fixtures/test';
import type { CompanyBillingDetails } from '../pages/billingDetailsPage';
import type { SignupRoute } from '../pages/emailCapturePage';
import { NeaPayCardGeneratorPage, type GeneratedTestCard } from '../pages/neaPayCardGeneratorPage';
import { CardEntryError, cardSessionPolicyFromEnv, rateLimitPolicyFromEnv, waitOutRateLimit } from '../pages/paymentPage';
import type { BillingPeriod, PlanTier, Product } from '../pages/productsAndPlansPage';
import { planTiers, products } from '../data/workflowScenarios';
import { createEmailProvider } from '../utils/emailProviders';
import { captureMatchingRequests, expectMatchingRequest, expectNoMatchingRequest, expectRawEmail, hasRawEmail, type ObservedRequest } from '../utils/integrationVerification';
import { missingFlags, parseStopBucket, SLUG_TO_BUCKET, type StopBucketSlug } from '../utils/pardotBuckets';

// E2E_STOP_AT_BUCKET ends the run once the contact sits in that Pardot bucket (unset = full run).
// An unknown value fails here, before any account is created.
const stopBucket = parseStopBucket();
const stopTitle = stopBucket === 'completed' ? '' : ` [stop: ${stopBucket}]`;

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
    lastName: `${choose(surnames)}`,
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

test(`Full workflow: signup, activation, sign-in, and Billing verification${stopTitle}`, async ({ page, pages, headless }, testInfo) => {
  const missing = missingFlags(stopBucket);
  test.skip(
    process.env.RUN_LIVE_WORKFLOW !== 'true' || missing.length > 0,
    `Requires RUN_LIVE_WORKFLOW=true and, for the ${stopBucket} bucket: ${missing.join(', ') || 'nothing else'}.`,
  );
  // Room for the card-session retries and their rate-limit waits on top of the normal run.
  const rateLimit = rateLimitPolicyFromEnv();
  const cardSessions = cardSessionPolicyFromEnv();
  const perSessionBudget = rateLimit.retries * rateLimit.waitMs + 5 * 60 * 1000;
  test.setTimeout(45 * 60 * 1000 + cardSessions.maxSessions * perSessionBudget + (cardSessions.maxSessions - 1) * cardSessions.waitMs);

  const planSelections = selectedPlanSelections();
  const billingPeriod = selectedBillingPeriod();
  const emailProvider = createEmailProvider();
  const configuredEmail = process.env.E2E_SIGNUP_EMAIL;
  const mailbox = await emailProvider.createInbox(page.context(), configuredEmail);
  const email = mailbox.email;
  testInfo.annotations.push({ type: 'workflow-email', description: email });
  testInfo.annotations.push({ type: 'email-provider', description: emailProvider.name });
  const identityPattern = process.env.IDENTITY_REQUEST_PATTERN
    ? new RegExp(process.env.IDENTITY_REQUEST_PATTERN)
    : /.*/;
  const details = randomBillingDetails();
  const pardotPattern = process.env.PARDOT_REQUEST_PATTERN
    ? new RegExp(process.env.PARDOT_REQUEST_PATTERN)
    : undefined;
  let pardotRequestsBeforeOtp: ObservedRequest[] = [];
  let signupOutcome: SignupRoute | undefined;

  /** Records that the contact now sits in this bucket and the run ends here. Asserts the page state first. */
  const stopHere = async (slug: StopBucketSlug, expectState: () => Promise<void>): Promise<void> => {
    const bucket = SLUG_TO_BUCKET[slug];
    await test.step(`Stop in the ${bucket} Pardot bucket`, expectState);
    testInfo.annotations.push({ type: 'pardot-bucket', description: bucket });
    testInfo.annotations.push({ type: 'pardot-bucket-entered-at', description: new Date().toISOString() });
    testInfo.annotations.push({ type: 'workflow-outcome', description: `Stopped at ${bucket} bucket.` });
    console.info(`Stopping in the ${bucket} Pardot bucket as requested (E2E_STOP_AT_BUCKET=${slug}).`);
  };

  await test.step('Capture email and verify the submitted raw_email payload', async () => {
    await page.bringToFront();
    await pages.emailCapture.goto();
    await pages.emailCapture.fillEmail(email);
    await expect(pages.emailCapture.emailInput).toHaveValue(email);
    const emailSubmittedAt = Date.now();
    testInfo.annotations.push({ type: 'email-submit-time', description: String(emailSubmittedAt) });
    const identityRequests = await captureMatchingRequests(page, identityPattern, async () => {
      if (pardotPattern) {
        pardotRequestsBeforeOtp = await captureMatchingRequests(page, pardotPattern, async () => {
          await pages.emailCapture.submit();
          signupOutcome = await pages.emailCapture.detectExistingAccountAfterSubmit();
        });
      } else {
        await pages.emailCapture.submit();
        signupOutcome = await pages.emailCapture.detectExistingAccountAfterSubmit();
      }
    });
    console.info(`Email submit route outcome: ${signupOutcome}.`);
    if (process.env.IDENTITY_REQUEST_PATTERN) {
      expectRawEmail(identityRequests, email);
    } else if (hasRawEmail(identityRequests, email)) {
      console.info('The submitted request preserved raw_email.');
    } else {
      console.warn('No raw_email field was observed. Identity payload verification is unconfigured; continuing the UI workflow.');
    }
  });

  if (signupOutcome === 'existing-account') {
    testInfo.annotations.push({ type: 'workflow-outcome', description: 'Existing account; returned to signup landing page.' });
    await pages.emailCapture.returnToMainPage();
    console.info('This email is already associated with an account. Returned to the signup landing page; no new signup steps were run.');
    return;
  }

  // An unfinished signup is resumed where it stopped, without an OTP: on the Billing details page
  // (plans saved, billing not submitted), on the payment page (billing submitted, no card saved) or on
  // the password page (card saved, no password). The steps before that page are skipped.
  const resumeAt = signupOutcome === 'resume-password' ? 'password'
    : signupOutcome === 'resume-payment' ? 'payment'
      : signupOutcome === 'resume-billing' ? 'billing' : undefined;
  if (resumeAt) {
    const skipped = resumeAt === 'password' ? 'OTP, plans, billing and card'
      : resumeAt === 'payment' ? 'OTP, plans and billing' : 'OTP and plans';
    testInfo.annotations.push({ type: 'workflow-resumed', description: `Unfinished signup resumed at the ${resumeAt} page; ${skipped} skipped.` });
    console.info(`The app resumed this unfinished signup at the ${resumeAt} page; skipping ${skipped}.`);
    if (resumeAt === 'payment' && stopBucket === 'billing') {
      // Billing details are already submitted and no card is saved: the contact is in Billing.
      await stopHere('billing', () => pages.payment.expectVisible());
      return;
    }
    if (resumeAt === 'password' && stopBucket === 'password-pending') {
      // A card is saved and no password exists: the contact is in Password Pending.
      await stopHere('password-pending', () => expect(page).toHaveURL(/\/free-trial\/password/));
      return;
    }
    if (stopBucket === 'email-verified' || (resumeAt === 'password' && stopBucket === 'billing')) {
      testInfo.annotations.push({
        type: 'workflow-outcome',
        description: `Resumed at ${resumeAt}; contact is already past the ${SLUG_TO_BUCKET[stopBucket]} bucket. No steps were run.`,
      });
      console.info(`This contact is already past the ${SLUG_TO_BUCKET[stopBucket]} bucket; nothing to do for E2E_STOP_AT_BUCKET=${stopBucket}.`);
      return;
    }
  }

  if (!resumeAt) {
    await test.step('Verify OTP before any configured Pardot browser request', async () => {
      await pages.emailVerification.expectVisible();
      const submittedAt = Number(testInfo.annotations.find(({ type }) => type === 'email-submit-time')?.description);
      const verification = await emailProvider.readVerificationCode(mailbox, submittedAt);
      testInfo.annotations.push({ type: 'email-delivery-ms', description: String(verification.deliveryMs) });
      await page.bringToFront();
      await pages.emailVerification.enterCode(verification.code);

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

    if (stopBucket === 'email-verified') {
      await stopHere('email-verified', () => pages.productsAndPlans.expectVisible());
      return;
    }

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
  }

  if (resumeAt !== 'payment' && resumeAt !== 'password') {
    await pages.billingDetails.expectVisible();

    if (stopBucket === 'billing') {
      await test.step('Submit company and billing details, then stop on Add Card without a card', async () => {
        await pages.billingDetails.fillCompanyDetails(details);
        await pages.billingDetails.acceptRecurringBillingTerms();
        await pages.billingDetails.proceedToPayment();
        await pages.payment.expectVisible();
      });
      await stopHere('billing', () => pages.payment.expectVisible());
      return;
    }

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
  }

  // A signup resumed on the password page already has a saved card.
  if (resumeAt !== 'password') {
    await test.step('Generate a new test card and add it', async () => {
      await pages.payment.expectVisible();
      if (process.env.E2E_MANUAL_CARD === 'true') {
        await page.bringToFront();
        testInfo.annotations.push({ type: 'workflow-card', description: 'Card entered manually.' });
        console.info('Paused at Add Card: enter the card details, click Add Card, then click "Start Using" yourself. The workflow continues on the password page (waits up to 30 minutes).');
        await expect(page).toHaveURL(/\/free-trial\/password/, { timeout: 30 * 60 * 1000 });
        return;
      }
      // Every Add Card error drops the failed card and uses a newly generated NEAPay card; the old card's
      // details are never re-entered. "Too many submissions" also waits and reloads the form first
      // (see addCardWithRetry). A session that still fails (reCAPTCHA block, rate limit, decline) is
      // abandoned: after a back-off the payment page is reloaded and a new session starts with a new
      // card, up to cardSessions.maxSessions.
      const maxAttempts = Number(process.env.CARD_ENTRY_MAX_ATTEMPTS ?? 3);
      let cardsGenerated = 0;
      const generateCard = async (): Promise<GeneratedTestCard> => {
        const generator = await NeaPayCardGeneratorPage.open(page.context());
        const card = await generator.generateFreshCard().finally(() => generator.close());
        await page.bringToFront();
        cardsGenerated += 1;
        console.info(`Generated new ${card.brand} test card #${cardsGenerated} ending ${card.cardNumber.slice(-4)} for payment.`);
        return card;
      };
      let lastError: unknown;
      let cardAdded = false;
      for (let session = 1; session <= cardSessions.maxSessions && !cardAdded; session += 1) {
        if (session > 1) {
          console.warn(
            `Card session ${session - 1} of ${cardSessions.maxSessions} failed (${(lastError as Error).message}); `
            + `waiting ${Math.round(cardSessions.waitMs / 1000)} s, then retrying with a new card.`,
          );
          await waitOutRateLimit(cardSessions.waitMs);
          await pages.payment.restartSession();
        }
        await pages.payment.fillCard(await generateCard());
        try {
          const { attempts, rateLimitWaits } = await pages.payment.addCardWithRetry(generateCard, maxAttempts, undefined, rateLimit);
          testInfo.annotations.push({ type: 'card-entry-attempts', description: String(attempts) });
          testInfo.annotations.push({ type: 'cards-generated', description: String(cardsGenerated) });
          if (rateLimitWaits > 0) {
            testInfo.annotations.push({ type: 'card-rate-limit-waits', description: String(rateLimitWaits) });
          }
          testInfo.annotations.push({ type: 'card-sessions', description: String(session) });
          cardAdded = true;
        } catch (error) {
          // Only card-form failures start a new session; anything else (closed browser, page error) fails now.
          if (!(error instanceof CardEntryError)) {
            throw error;
          }
          lastError = error;
        }
      }
      if (!cardAdded) {
        const error = lastError as CardEntryError;
        testInfo.annotations.push({ type: 'card-sessions', description: String(cardSessions.maxSessions) });
        // Every session failed. A reCAPTCHA block or rate limit hands over to the person at a headed run.
        // Headless runs (Jenkins) have no one to hand over to, and other card errors aren't the page's
        // protection, so those fail with the error.
        if (!error.blockedByPaymentPage || headless) {
          throw error;
        }
        testInfo.annotations.push({ type: 'card-entry-attempts', description: String(maxAttempts) });
        testInfo.annotations.push({ type: 'cards-generated', description: String(cardsGenerated) });
        testInfo.annotations.push({ type: 'workflow-card', description: 'Payment page blocked automated card entry (reCAPTCHA or rate limit); card finished manually.' });
        await page.bringToFront();
        console.warn(`${error.message}`);
        console.info('Paused at Add Card: the payment page blocked automated entry. Finish the card yourself (click Add Card, then "Start Using"). The workflow continues on the password page (waits up to 30 minutes).');
        await expect(page).toHaveURL(/\/free-trial\/password/, { timeout: 30 * 60 * 1000 });
        return;
      }
      await expect(pages.payment.startUsingButton).toBeEnabled();
      await pages.payment.startUsing();
      await expect(page).toHaveURL(/\/free-trial\/password/, { timeout: 12 * 60 * 1000 });
    });
  }

  if (stopBucket === 'password-pending') {
    await stopHere('password-pending', () => expect(page).toHaveURL(/\/free-trial\/password/));
    return;
  }

  await test.step('Create password', async () => {
    if (process.env.E2E_STOP_AFTER_ACTIVATION === 'true') {
      console.info('Create the account password manually to continue activation.');
    } else {
      await pages.account.createPassword(requiredValue('E2E_PASSWORD'));
    }
    await pages.account.expectActivationPending();
  });

  if (stopBucket === 'pending-activation') {
    await stopHere('pending-activation', () => pages.account.expectActivationPending());
    return;
  }

  await test.step('Activate from the SetuMail message', async () => {
    await emailProvider.activateAccount(page.context(), mailbox);
    console.info(`Account activation confirmed through ${emailProvider.name}.`);
  });

  if (stopBucket === 'post-activation') {
    // activateAccount above confirmed activation; the contact has not signed in yet.
    await stopHere('post-activation', async () => {});
    return;
  }

  if (process.env.E2E_STOP_AFTER_ACTIVATION === 'true') {
    console.info('Stopping after account activation as requested.');
    return;
  }

  await test.step('Sign in and complete dashboard personalization', async () => {
    const baseUrl = process.env.BASE_URL ?? 'https://beta.registeredemail.com';
    await page.bringToFront();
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

  if (stopBucket === 'completed') {
    // Regular end-to-end run: ends after the Billing checks, as before.
    return;
  }

  if (stopBucket === 'purchased') {
    await test.step('Activate Now converts the trial to a paid plan', async () => {
      await pages.subscriptionPortal.activateNowButton.click();
      for (const selection of planSelections) {
        await pages.subscriptionPortal.expectPaidActivationResult(`${selection.product} ${selection.plan}`);
      }
    });
    await stopHere('purchased', () => expect(pages.subscriptionPortal.purchasedStatus).toBeVisible());
    return;
  }

  await test.step('Cancel the subscription inside the trial', async () => {
    await pages.subscriptionPortal.cancelFreeTrial();
    for (const selection of planSelections) {
      await pages.subscriptionPortal.expectCancellationResult(`${selection.product} ${selection.plan}`);
    }
  });
  await stopHere('cancellation', () => expect(pages.subscriptionPortal.cancellationStatus).toBeVisible());
});
