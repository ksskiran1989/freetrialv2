import path from 'node:path';
import { test } from '../fixtures/test';
import { assertSetuMailAddress } from '../utils/setuMail';

// Saves a signed-in RPortal session ("storage state") for the dashboard scenarios:
// PORTAL_STORAGE_STATE, PORTAL_CANCELLATION_STORAGE_STATE and PORTAL_PAID_CONVERSION_STORAGE_STATE.
// It signs in and, if the one-time dashboard personalization dialog is still open, answers it (as the
// @dashboard-login test does); it never touches Billing. Run it with `npm run auth:save` (see docs/running-scenarios.md).
const authDir = path.resolve(__dirname, '..', 'playwright', '.auth');

test('Save a signed-in RPortal session @save-portal-state', async ({ page, pages }, testInfo) => {
  const email = process.env.PORTAL_SAVE_STATE_EMAIL?.trim();
  const statePath = process.env.PORTAL_SAVE_STATE_PATH?.trim();
  const password = process.env.E2E_PASSWORD;
  test.skip(
    process.env.RUN_LIVE_WORKFLOW !== 'true' || !email || !statePath || !password,
    'Requires RUN_LIVE_WORKFLOW=true, PORTAL_SAVE_STATE_EMAIL, PORTAL_SAVE_STATE_PATH and E2E_PASSWORD.',
  );
  assertSetuMailAddress(email!);
  // The sign-in hands over from the signup site to RPortal, which can take most of a minute.
  test.setTimeout(2 * 60 * 1000);
  // Session files hold login cookies: keep them in the git-ignored playwright/.auth/ folder only.
  const target = path.resolve(statePath!);
  if (path.dirname(target) !== authDir || path.extname(target) !== '.json') {
    throw new Error(`PORTAL_SAVE_STATE_PATH must be a .json file directly in playwright/.auth/, e.g. playwright/.auth/readonly.json. Got "${statePath}".`);
  }
  // No 'workflow-email' annotation: that would list this sign-in in created-accounts.csv as a new account.
  testInfo.annotations.push({ type: 'portal-session-email', description: email! });

  await test.step('Sign in to the account', async () => {
    await pages.login.goto(process.env.BASE_URL ?? 'https://beta.registeredemail.com');
    await pages.login.signIn(email!, password!);
  });

  await test.step('Finish dashboard personalization if it is still pending', async () => {
    await pages.portalDashboard.completePersonalizationIfPresent();
    await pages.portalDashboard.expectVisible();
  });

  await test.step('Save the session file', async () => {
    await page.context().storageState({ path: target });
    console.info(`Saved the signed-in session for ${email} to ${path.relative(process.cwd(), target)}.`);
  });
});
