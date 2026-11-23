import { test, expect } from '../fixtures/test';
import { userStateScenarios } from '../data/workflowScenarios';

const runWorkflow = process.env.RUN_LIVE_WORKFLOW === 'true';
const expectedRoutes: Record<string, string> = {
  TS007: '/login',
  TS008: '/login',
  TS009: '/free-trial/products',
};

test.describe('Email state routing', () => {
  for (const scenario of userStateScenarios) {
    const email = process.env[`${scenario.id}_EMAIL`];

    test(`${scenario.id}: ${scenario.state} routing`, async ({ page, pages }) => {
      test.skip(!runWorkflow || !email, 'Requires RUN_LIVE_WORKFLOW=true and a pre-provisioned disposable QA identity.');

      await test.step('Submit the configured state-specific test identity', async () => {
        await pages.emailCapture.goto();
        await pages.emailCapture.fillEmail(email!);
        await pages.emailCapture.submit();
      });

      await test.step('Verify the observed next-step route for this account state', async () => {
        const expectedRoute = expectedRoutes[scenario.id];
        if (expectedRoute) {
          await expect(page).toHaveURL(new RegExp(`${expectedRoute.replaceAll('/', '\\/')}(\\?|$)`));
        } else {
          await expect(page).toHaveURL(/\/free-trail\/register\?/);
        }
      });
    });
  }
});
