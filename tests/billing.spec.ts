import { test, expect } from '../fixtures/test';

test.describe('Billing and payment', () => {
  test('switches to an open browser tab by index', async ({ page, pages }) => {
    const secondTab = await page.context().newPage();
    await secondTab.goto('about:blank');

    const activeTab = await pages.billingDetails.switchToTab(1);

    expect(activeTab).toBe(secondTab);
    await expect(activeTab).toHaveURL('about:blank');
  });

  test('rejects an unavailable browser tab index', async ({ pages }) => {
    await expect(pages.billingDetails.switchToTab(1)).rejects.toThrow(
      'Browser tab index 1 is out of range. Available tabs: 1.',
    );
  });

  test('TS013-TS018: billing details require explicit consent', async ({ page, pages }) => {
    test.skip(
      process.env.RUN_LIVE_WORKFLOW !== 'true' || !process.env.TEST_BILLING_URL,
      'Requires a verified billing-page URL for an authorized disposable QA session.',
    );
    await test.step('Inspect the observed billing details controls', async () => {
      await page.goto(process.env.TEST_BILLING_URL!);
      await pages.billingDetails.expectVisible();
      await expect(pages.billingDetails.termsCheckbox).not.toBeChecked();
      await expect(pages.billingDetails.proceedButton).toBeDisabled();
    });
  });

  test('TS013-TS018: payment fields are available in the card iframe', async ({ page, pages }) => {
    test.skip(
      process.env.RUN_LIVE_WORKFLOW !== 'true' || !process.env.TEST_PAYMENT_URL,
      'Requires a verified payment-page URL and processor-approved test mode.',
    );
    await test.step('Verify the captured card input labels before entering test data', async () => {
      await page.goto(process.env.TEST_PAYMENT_URL!);
      await pages.payment.expectVisible();
      await expect(pages.payment.cardNumber).toBeVisible();
      await expect(pages.payment.expirationMonth).toBeVisible();
      await expect(pages.payment.expirationYear).toBeVisible();
      await expect(pages.payment.cvv).toBeVisible();
      await expect(pages.payment.cardholderName).toBeVisible();
    });
  });

  test('TS013-TS018: declined card leaves a retryable payment form', async ({ page, pages }) => {
    const declineFixtureAvailable = [
      'TEST_PAYMENT_URL',
      'DECLINED_CARD_NUMBER',
      'DECLINED_CARD_MONTH',
      'DECLINED_CARD_YEAR',
      'DECLINED_CARD_CVV',
      'DECLINED_CARDHOLDER_NAME',
      'DECLINED_CARD_ERROR_TEXT',
    ].every((key) => Boolean(process.env[key]));
    test.skip(
      process.env.RUN_LIVE_WORKFLOW !== 'true'
        || process.env.QA_PAYMENT_TEST_MODE !== 'true'
        || !declineFixtureAvailable,
      'Requires an authorized processor decline fixture and observed error copy.',
    );

    await test.step('Submit the configured processor decline fixture', async () => {
      await page.goto(process.env.TEST_PAYMENT_URL!);
      await pages.payment.fillCard({
        cardNumber: process.env.DECLINED_CARD_NUMBER!,
        expirationMonth: process.env.DECLINED_CARD_MONTH!,
        expirationYear: process.env.DECLINED_CARD_YEAR!,
        cvv: process.env.DECLINED_CARD_CVV!,
        cardholderName: process.env.DECLINED_CARDHOLDER_NAME!,
      });
      await pages.payment.submitCard();
    });

    await test.step('Verify the observed decline message and retry control', async () => {
      await expect(pages.payment.cardAlert).toContainText(process.env.DECLINED_CARD_ERROR_TEXT!);
      await expect(pages.payment.addCardButton).toBeEnabled();
    });
  });
});
