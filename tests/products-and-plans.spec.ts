import { test, expect } from '../fixtures/test';
import { planTiers, products } from '../data/workflowScenarios';

test.describe('Products and plans', () => {
  for (const product of products) {
    test(`TS013-TS018: select ${product}`, async ({ page, pages }) => {
      test.skip(
        process.env.RUN_LIVE_WORKFLOW !== 'true' || !process.env.TEST_PRODUCTS_URL,
        'Requires RUN_LIVE_WORKFLOW=true and a verified products-page URL for an OTP-verified QA session.',
      );
      await test.step('Verify the observed product and plan selection page', async () => {
        await page.goto(process.env.TEST_PRODUCTS_URL!);
        await pages.productsAndPlans.expectVisible();
      });
      await test.step('Select the observed product tab', async () => {
        await pages.productsAndPlans.selectProduct(product);
        await expect(pages.productsAndPlans.productTabs).toHaveCount(3);
      });
    });
  }

  for (const tier of planTiers) {
    test(`TS013-TS018: add ${tier} plan to cart`, async ({ page, pages }) => {
      test.skip(
        process.env.RUN_LIVE_WORKFLOW !== 'true' || !process.env.TEST_PRODUCTS_URL,
        'Requires RUN_LIVE_WORKFLOW=true and a verified products-page URL for an OTP-verified QA session.',
      );
      await test.step('Add the selected tier and confirm the next step is enabled', async () => {
        await page.goto(process.env.TEST_PRODUCTS_URL!);
        await pages.productsAndPlans.expectVisible();
        await pages.productsAndPlans.addPlan(tier);
        await expect(pages.productsAndPlans.saveAndContinueButton).toBeEnabled();
      });
    });
  }
});
