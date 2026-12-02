# RPost Free Trial V2 Playwright framework

## Structure

- `pages/` — page objects for the six workflow stages, the RPortal dashboard, and its subscription portal.
- `fixtures/` — shared Playwright test fixture that creates the page objects.
- `data/` — validation and workflow scenario data.
- `utils/` — OTP validation, email deduplication normalization, and endpoint-agnostic integration request checks.
- `tests/` — scenario-group specs tagged with TS identifiers, including a separate `dashboard.spec.ts`.

## Setup and commands

```powershell
npm ci
npx playwright install
npm run typecheck
npm test
```

The normal suite is safe by default: live signup and payment flows are skipped. To run the complete guided QA journey with one command, configure `.env.local` once and then run:

```powershell
npm run test:workflow
```

This opens headed, maximized Microsoft Edge through Playwright's Chromium project and runs `tests/full-lifecycle.spec.ts` from email capture through OTP verification, plan selection, billing, account creation, activation, sign-in, dashboard onboarding, and read-only Billing validation. Before creating an account, `scripts/full-workflow.js` lists the available product/plan combinations and asks you to multi-select them; it also displays and confirms the shared tenure configured by `E2E_BILLING_PERIOD`. The plan-page test must find and select the matching Monthly/Annually control before adding any plan, or it fails rather than guessing. The workflow selects an email adapter using `E2E_EMAIL_PROVIDER` (SetuMail by default), reads the OTP and activation email through that adapter, and reports any detected existing account without continuing signup. At the payment step, it can fill and submit an approved QA card from `QA_CARD_*` variables in the ignored `.env.qa.local`; if those are unset, enter the test card in the browser and click **Add Card** and **Start Using**. Card values are never logged or committed. Dashboard personalization choices are selected randomly from the options presented by the application. Billing validation checks each selected trial plan, subscription/auto-renew statuses, verified payment method, and the absence of trial invoices.

Set `E2E_STOP_AFTER_ACTIVATION=true` to stop the full-lifecycle test after email activation without signing in to the dashboard. In this mode, the workflow pauses for you to accept the recurring-billing terms and create the account password; if the browser displays an unsafe-link warning, inspect and handle it manually. Set `E2E_SIGNUP_EMAIL` to supply a specific inbox address instead of generating one. Retrying an email with a pending registration may be rejected or duplicate prior setup.

### Email providers and delivery metrics

`E2E_EMAIL_PROVIDER` accepts `setumail` or `mailinator`. SetuMail can generate a new inbox or open `E2E_SIGNUP_EMAIL`. Mailinator does not generate an inbox: supply `E2E_SIGNUP_EMAIL` using a domain configured for your account, and set `MAILINATOR_API_TOKEN`. Its documented API can list messages and fetch their bodies. API access requires a Mailinator team subscription/token; use a private domain for QA because public `@mailinator.com` inbox contents are readable by anyone. The Mailinator adapter has API-response tests using a mocked service, but a live connection was not exercised because no Mailinator token/domain is configured in this workspace. See Mailinator’s [API overview](https://www.mailinator.com/documentation/docs/api/) and [Playwright integration guide](https://www.mailinator.com/documentation/docs/test-automation/playwright/).

Gmail is also automatable through the official Gmail API, but it requires a Google Cloud project, Gmail API enablement, OAuth client setup, and user authorization for a read-only scope. This repository does not include Gmail OAuth credentials or a Gmail adapter. See Google's [Gmail API quickstart](https://developers.google.com/workspace/gmail/api/quickstart/nodejs) and [message listing guide](https://developers.google.com/workspace/gmail/api/guides/list-messages).

The summary reporter puts test outcome, duration, email, provider, delivery metric, and failure location before detailed failure stacks and evidence paths. Screenshots and traces are retained on failure. Email delivery time is diagnostic only and has no pass/fail threshold; the default provider wait ceiling is 15 minutes (`E2E_EMAIL_DELIVERY_TIMEOUT_MS`). A provider timeout or an email that never arrives remains a functional blocker, but slow delivery by itself does not fail a successful run. Existing-account results are called out separately and return to the signup landing page.

Run the interactive dashboard scenario picker with `npm run test:dashboard`. It prompts each time for read-only checks, login to an existing account, **Activate Now**, or cancellation, then runs only that selection in headed Edge. The action tests still require their explicit opt-in flags and separate account storage states below; an unconfigured or unapproved scenario is skipped.

On Windows, the `chromium` project defaults to the installed Microsoft Edge channel because managed Chromium binaries may be blocked by Windows Application Control. Set `PLAYWRIGHT_CHROMIUM_CHANNEL=chrome` only if Chrome is installed and approved by your organization's policy. Do not unblock or bypass a blocked browser DLL; request an IT-approved policy exception if you specifically need Playwright's bundled Chromium.

The workflow script explicitly enables live QA mode and recurring-billing consent for this run. Use it only against the authorized QA environment with an approved test card. It may create an account and save a payment method. It does not click **Activate Now** or **Cancel**; those are mutually exclusive account mutations, and **Activate Now** may charge the saved card.

Before the first run, create the ignored local configuration if needed and populate it with authorized test-only values:

```powershell
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
code .env.local
```

The complete workflow requires `E2E_PASSWORD` and `E2E_BILLING_PERIOD=Monthly` or `E2E_BILLING_PERIOD=Annually` in `.env.qa.local`. It always uses `Kiran` as the first name and generates a new last name, phone, company name, address, city, and postal code for each run; country and state are randomly selected from the billing form's available options. `IDENTITY_REQUEST_PATTERN` is optional: when configured, the test filters by that observed pattern and fails if `raw_email` is missing. Without it, the test observes submission requests and warns if none carry the exact `raw_email` value, then continues the UI run; this does not prove which request is the Identity API. `ACTIVATION_ALLOWED_HOST` defaults to the observed QA activation host, `trial.qa.rpost.net`; update it only when the authorized environment uses a different verified host. `.env.example` lists the available settings. Never commit `.env.local` or put OTPs, card numbers, CVVs, or activation links in source files.

Existing-account routing tests use pre-provisioned state fixtures. Integration URLs are not guessed; any supplied request patterns must be verified by the authorized QA environment. `BASE_URL` should be set to the authorized test host's origin when it differs from `https://beta.registeredemail.com`.

Never put OTPs, card numbers, CVVs, or activation links in source files or committed environment files.

The dashboard tests require `RUN_LIVE_WORKFLOW=true`, `PORTAL_DASHBOARD_URL`, and `PORTAL_STORAGE_STATE` for an authenticated QA session. Keep storage-state files under the ignored `playwright/.auth/` directory; they contain session credentials. `PORTAL_EXPECTED_PLAN` defaults to the configured `E2E_PRODUCT` and `E2E_PLAN` (RMail Standard by default). Read-only checks verify dashboard cards/plans and subscription status and auto-renew independently. Cancellation requires `PORTAL_ALLOW_CANCELLATION=true` and `PORTAL_CANCELLATION_STORAGE_STATE` for a separate active-trial account; it verifies the trial and active state before cancellation, then checks the `Cancellation` state and that neither status cell is `Inactive`. Activate Now requires `QA_PAYMENT_TEST_MODE=true`, `PORTAL_ALLOW_PAID_CONVERSION=true`, and `PORTAL_PAID_CONVERSION_STORAGE_STATE` for a separate trial account with no prior invoices; it verifies the trial and active state before activation, then checks the `Purchased` state and a new invoice row. Activate Now may immediately charge the saved card. Never use the same account state for cancellation and paid conversion; these tests are skipped unless the corresponding explicit opt-ins and separate states are configured.

For automated card entry in the full lifecycle, copy `.env.qa.local.example` to the ignored `.env.qa.local` and put processor-approved test values there: `QA_CARD_NUMBER`, `QA_CARD_EXPIRATION_MONTH`, `QA_CARD_EXPIRATION_YEAR`, `QA_CARD_CVV`, and `QA_CARDHOLDER_NAME`. Set all five or leave all five empty for manual entry. Set `E2E_BILLING_PERIOD` to exactly `Monthly` or `Annually`. Use only test values accepted by the authorized QA payment processor; do not send card data in chat or commit it. The example file contains empty placeholders.

To run the read-only existing-account login scenario, set `PORTAL_EXISTING_ACCOUNT_EMAIL` in `.env.qa.local`; it uses `E2E_PASSWORD` from `.env.local`. The test signs in, completes dashboard personalization if still pending, and verifies dashboard cards/plans, the active trial subscription, verified payment method, and no invoices.

## Live inspection notes and limits

The page objects use observed accessible names for email capture, OTP, products/plans, billing, card iframe, password creation, activation email, login, and the RPortal dashboard/subscription portal. SetuMail OTP and activation-email contents are read only to complete the current generated account; codes and activation tokens are not logged. The authenticated QA account showed a Free Trial Active status, remaining-day count, RMail Standard plan, and an Active subscription row. Dashboard tests require an explicitly configured authenticated storage state. Identity, Pardot, Salesforce/ACL, and Zuora request URLs were not inferred. Use `captureMatchingRequests` with endpoint patterns supplied by the authorized QA environment and `expectRawEmail` to check the exact submitted `raw_email`.

The live email input was observed as `type="email"` and `required`, with no `maxlength` attribute. The validation matrix checks browser-side validity and input shape without submitting. It does not claim that disposable-domain blocking, application-side 254/255 enforcement, deduplication routing, or API-side behavior has been verified.

The billing form's consent explicitly authorizes automatic recurring billing. The page object exposes consent as a separate explicit action; do not call it without authorization.
