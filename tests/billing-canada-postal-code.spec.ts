import { test, expect } from '../fixtures/test';
import { createEmailProvider } from '../utils/emailProviders';

// Observed on the QA Billing Details form: with Canada selected, the "ZIP / Postal code *" field is a
// free-text input (maxlength 10, no pattern) and shows no client-side error on blur. Reaching the form
// creates a pending signup, so this is a live test. It never accepts the recurring-billing terms or proceeds to payment.
const canadianPostalCodes = ['K1A 0B1', 'K1A0B1', 'M5V 3L9'] as const;

test('Billing Details @billing-canada-zip: Canada accepts alphanumeric postal codes', async ({ page, pages }, testInfo) => {
  test.skip(
    process.env.RUN_LIVE_WORKFLOW !== 'true',
    'Requires RUN_LIVE_WORKFLOW=true: reaching Billing Details creates a pending QA signup.',
  );
  test.setTimeout(20 * 60 * 1000);

  const emailProvider = createEmailProvider();
  const mailbox = await emailProvider.createInbox(page.context(), process.env.E2E_SIGNUP_EMAIL);
  testInfo.annotations.push({ type: 'workflow-email', description: mailbox.email });
  testInfo.annotations.push({ type: 'email-provider', description: emailProvider.name });

  await test.step('Sign up and verify the email to reach Billing Details', async () => {
    await page.bringToFront();
    await pages.emailCapture.goto();
    await pages.emailCapture.fillEmail(mailbox.email);
    const submittedAt = Date.now();
    await pages.emailCapture.submit();
    const outcome = await pages.emailCapture.detectExistingAccountAfterSubmit();
    expect(outcome, 'A new signup is needed to reach Billing Details').toBe('new-account');

    await pages.emailVerification.expectVisible();
    const verification = await emailProvider.readVerificationCode(mailbox, submittedAt);
    testInfo.annotations.push({ type: 'email-delivery-ms', description: String(verification.deliveryMs) });
    await page.bringToFront();
    await pages.emailVerification.enterCode(verification.code);
    await pages.emailVerification.continue();

    await pages.productsAndPlans.expectVisible();
    await pages.productsAndPlans.selectProduct('RMail');
    await pages.productsAndPlans.selectBillingPeriod(process.env.E2E_BILLING_PERIOD === 'Monthly' ? 'Monthly' : 'Annually');
    await pages.productsAndPlans.addPlan('Standard');
    await pages.productsAndPlans.continue();
    await pages.billingDetails.expectVisible();
  });

  await test.step('Fill billing details with Canada and an alphanumeric postal code', async () => {
    await pages.billingDetails.fillCompanyDetails({
      firstName: 'Kiran',
      lastName: 'Canada',
      phone: '4165550100',
      companyAddress: '24 Sussex Drive',
      country: 'Canada',
      city: 'Ottawa',
      postalCode: canadianPostalCodes[0],
    });
    await expect(pages.billingDetails.countrySelect.locator('option:checked')).toHaveText('Canada');
  });

  for (const postalCode of canadianPostalCodes) {
    await test.step(`Postal code "${postalCode}" is kept and valid`, async () => {
      await pages.billingDetails.postalCodeInput.fill(postalCode);
      await pages.billingDetails.postalCodeInput.blur();

      await expect(pages.billingDetails.postalCodeInput).toHaveValue(postalCode);
      await expect(pages.billingDetails.postalCodeInput).not.toHaveAttribute('aria-invalid', 'true');
      expect(await pages.billingDetails.postalCodeInput.evaluate((input: HTMLInputElement) => input.checkValidity())).toBe(true);
      await expect(page.getByRole('alert')).toHaveCount(0);
    });
  }

  await test.step('Recurring-billing terms stay unaccepted', async () => {
    await expect(pages.billingDetails.termsCheckbox.filter({ visible: true })).not.toBeChecked();
  });

  if (process.env.E2E_KEEP_BROWSER_OPEN === 'true') {
    // Keep the headed window open for inspection; close it or press Resume in the Inspector to finish.
    test.setTimeout(0);
    await page.pause();
  }
});
