# Claude instructions: Playwright + TypeScript project

## Project
- Test framework: Playwright Test (@playwright/test) with TypeScript.
- Tests live in `tests/` and are named `<feature>.spec.ts`.
- Run tests: `npx playwright test --project=chromium`, one file: `npx playwright test tests/<file>.spec.ts --project=chromium`, by tag: `-g "@dashboard-readonly"`
- Typecheck: `npm run typecheck`
- Report: `npx playwright show-report`

## Writing tests
- Import `test`/`expect` from `../fixtures/test` so page objects are available as `pages.*` (register new page objects there). Import from `@playwright/test` only in specs that use no page objects.
- Locator priority: `getByRole` -> `getByLabel` / `getByPlaceholder` -> `getByText` -> `getByTestId`. Avoid long CSS chains, XPath and nth-child. 
- Use web-first assertions: `await expect(locator).toBeVisible()`, `toHaveText()`, `toHaveURL()`.
- Assert exact expected values from the test case (e.g. `toHaveText('1')`, not a loose contains).
- Wrap each test-case step in `test.step('<step>', async () => { ... })`.
- One test = one scenario; tests must not depend on each other.

## Never
- Never use `page.waitForTimeout()` or fixed sleeps. Exception: backing off from a server-side rate limit that gives no UI signal when it lifts (Add Card's `[Submit_Too_Quick]`, `waitOutRateLimit` in `pages/paymentPage.ts`). Keep such waits in one named helper, configurable by env, and never use them to synchronise with the UI.
- Never use `force: true`, `test.skip`, `test.only` or retries to hide a failure. `test.skip` is allowed only for the env-flag opt-in gating of live tests (see below).
- Never weaken or delete an assertion to make a test pass.
- Never put passwords or tokens in code; use environment variables.

## When a test fails
- Read the error first and explain the root cause in one or two sentences.
- Fix the test code, not the expected result. If the app seems wrong, say so instead of changing the test.

## After every change
- Run the changed test and report: what changed, the result (pass/fail), and anything you assumed.
- Exception: ask the user before running anything that mutates a real QA account — `tests/full-lifecycle.spec.ts` (creates an account, saves a card, accepts recurring billing) and the dashboard `@dashboard-activate` (may charge the card) / `@dashboard-cancel` tests. Run `npm run typecheck` instead and say the live run is pending.

## This repo
RPost Free Trial V2 signup (`https://beta.registeredemail.com`) and RPortal dashboard, QA environment. README.md has the full env-variable reference; `docs/running-scenarios.md` is the QA team's terminal run guide: keep it in step when commands, tags or settings change.

- **Browser:** use `--project=chromium`; on Windows it runs installed Edge (`PLAYWRIGHT_CHROMIUM_CHANNEL`, default `msedge`) because Windows Application Control may block bundled Chromium. Don't bypass that.
- **Env:** config and scripts load `.env.qa.local` then `.env.local`; dotenv doesn't override, so `.env.qa.local` wins. Full workflow needs `E2E_PASSWORD` and `E2E_BILLING_PERIOD` (`Monthly`|`Annually`).
- **Live-test gating:** live specs `test.skip(...)` unless `RUN_LIVE_WORKFLOW=true` plus their own opt-ins (`QA_PAYMENT_TEST_MODE`, `ACCEPT_RECURRING_TERMS`, `PORTAL_ALLOW_CANCELLATION`, `PORTAL_ALLOW_PAID_CONVERSION`, storage-state paths). Keep this for new live tests. Activate Now and Cancel are mutually exclusive and need separate storage states (in git-ignored `playwright/.auth/`).
- **Full workflow:** `npm run test:workflow` needs an interactive terminal for plan selection. From a non-interactive shell, run Playwright with the env the script sets (in the background; email waits up to `E2E_EMAIL_DELIVERY_TIMEOUT_MS`, 15 min default):
  ```bash
  E2E_SELECTED_PLAN_COMBINATIONS='[{"product":"RMail","plan":"Standard"}]' PLAYWRIGHT_MAXIMIZE=true PLAYWRIGHT_CHROMIUM_CHANNEL=msedge \
  RUN_LIVE_WORKFLOW=true QA_PAYMENT_TEST_MODE=true ACCEPT_RECURRING_TERMS=true \
  node node_modules/@playwright/test/cli.js test tests/full-lifecycle.spec.ts --project=chromium --headed
  ```
  Flow: email capture → OTP → plans → randomized billing details (first name `Kiran`) → NEAPay-generated card (second tab) → password → email activation → login → dashboard → Billing checks. An existing-account result after email submit ends the run as a reported outcome, not a failure.
- **Email:** only the SetuMail provider (`utils/emailProviders/`) and only `@setumail.com` addresses (`assertSetuMailAddress`). Without `E2E_SIGNUP_EMAIL`, a `kiran<DDMMHHmmss>@setumail.com` inbox (local time, e.g. `kiran0812204652`) is opened directly; SetuMail's "Generate New Address" returns other domains, so don't use it. Activation requires an HTTPS link on `ACTIVATION_ALLOWED_HOST` (default `trial.qa.rpost.net`) and clicks SetuMail's "This link looks risky" → **Open anyway** only when the dialog shows that exact link.
- **Integration checks:** `utils/integrationVerification.ts` matches browser requests by regex from `IDENTITY_REQUEST_PATTERN` / `PARDOT_REQUEST_PATTERN`. Never guess Identity/Pardot/Salesforce/Zuora endpoints; without a pattern the test only warns.
- **Reporting:** `reporters/workflowSummaryReporter.ts` builds the QA summary from test annotations (`workflow-email`, `email-provider`, `email-delivery-ms`, `workflow-outcome`); add annotations rather than new log formats. Email delivery time is a metric, never a pass/fail threshold.
- **Test IDs/tags:** titles carry scenario IDs (`TS006`…) and tags (`@dashboard-readonly`, `@dashboard-login`, `@dashboard-activate`, `@dashboard-cancel`) that `scripts/dashboard-qa.js` greps on.
- **Sensitive data:** never log or commit OTPs, card numbers/CVVs or activation links; log at most the card's last 4 digits.