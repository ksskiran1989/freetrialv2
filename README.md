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

**Step-by-step terminal commands for every scenario, and what to configure before each one, are in [docs/running-scenarios.md](docs/running-scenarios.md).**

The normal suite is safe by default: live signup and payment flows are skipped. To run the complete guided QA journey with one command, configure `.env.local` once and then run:

```powershell
npm run test:workflow
```

This opens headed, maximized Microsoft Edge through Playwright's Chromium project and runs `tests/full-lifecycle.spec.ts` from email capture through OTP verification, plan selection, billing, account creation, activation, sign-in, dashboard onboarding, and read-only Billing validation. Before creating an account, `scripts/full-workflow.js` lists the available product/plan combinations and asks you to multi-select them; it then asks you to choose the billing period for all selections: `1) Monthly` or `2) Annually` (`0` cancels). The plan-page test must find and select the matching Monthly/Annually control before adding any plan, or it fails rather than guessing. The workflow selects an email adapter using `E2E_EMAIL_PROVIDER` (SetuMail by default), reads the OTP and activation email through that adapter, and reports any detected existing account without continuing signup. At the payment step, it opens the NEAPay card generator, clicks **Generate card** for a new Visa or Mastercard (picked at random each run; set `E2E_CARD_BRAND=Visa` or `MasterCard` to force one; American Express isn't used because NEAPay's Amex numbers have 16 digits instead of 15), and submits that number, expiry, CVV, and cardholder name. Card values are never logged or committed. If the Add Card form shows any error, the workflow drops that card, generates a new one in NEAPay, fills every card field with the new details, and clicks **Add Card** again. A failed card's details are never re-entered. The `cards-generated` annotation records how many cards a run used. It tries up to `CARD_ENTRY_MAX_ATTEMPTS` times (default 3), then fails with the form's error text. The attempt count appears as the `card-entry-attempts` annotation. A `[Submit_Too_Quick] Too many submissions` error is the payment page's rate limit, and submitting again straight away only extends it. Instead, the workflow waits `CARD_RATE_LIMIT_WAIT_MS` (default 180000, 3 minutes), reloads the payment page, enters a newly generated card and resubmits. It does this up to `CARD_RATE_LIMIT_RETRIES` times (default 4), and these rounds don't count towards `CARD_ENTRY_MAX_ATTEMPTS`. The test timeout grows by the same budget. The number of waits appears as the `card-rate-limit-waits` annotation. Sometimes a whole card session still fails: a reCAPTCHA block survives every attempt, the rate limit outlasts every wait, or the card is declined. In that case the workflow waits `CARD_SESSION_RETRY_WAIT_MS` (default 120000, 2 minutes), reloads the payment page, generates a new NEAPay card and starts again. It tries up to `CARD_SESSION_MAX_ATTEMPTS` sessions in total (default 3), and the `card-sessions` annotation records how many were used. Errors that aren't from the card form, such as a closed browser, still fail straight away. If every session fails, a headed run hands over for manual entry when the page's protection is the cause, and otherwise the run fails. Dashboard personalization choices are selected randomly from the options presented by the application. Billing validation checks each selected trial plan, subscription/auto-renew statuses, verified payment method, and the absence of trial invoices.

Set `E2E_STOP_AFTER_ACTIVATION=true` to stop the full-lifecycle test after email activation without signing in to the dashboard. In this mode, the workflow pauses for you to accept the recurring-billing terms and create the account password; if the browser displays an unsafe-link warning, inspect and handle it manually. Set `E2E_SIGNUP_EMAIL` to supply a specific inbox address instead of generating one. Retrying an email with a pending registration may be rejected or duplicate prior setup.

### Stop in a Pardot bucket

`npm run test:workflow` is unchanged: with no bucket chosen it runs the whole signup end to end. To leave a new contact in one Pardot bucket instead (for the TS019–TS022 bucket, Lead and reminder checks), run `npm run test:workflow:bucket`. It asks the same plan and billing questions, then asks which bucket to stop in. You can also set `E2E_STOP_AT_BUCKET` to a slug in the table below; the existing `E2E_STOP_AT_PASSWORD=true` still means `password-pending`.

| `E2E_STOP_AT_BUCKET` | Runs through | Stops before |
|---|---|---|
| `email-verified` | Email capture, OTP; Products & Plans page shown | Choosing any plan |
| `billing` | Plans saved; billing details filled in, recurring terms accepted and submitted; Add Card page shown (needs `ACCEPT_RECURRING_TERMS=true`) | Adding any card |
| `password-pending` | Card added; password page shown | Creating the password |
| `pending-activation` | Password created; activation pending | Opening the activation email |
| `post-activation` | Account activated | Signing in |
| `completed` (default) | Full run with Billing checks | — |
| `purchased` | Full run, then **Activate Now** (charges the test card; needs `PORTAL_ALLOW_PAID_CONVERSION=true`) | — |
| `cancellation` | Full run, then **Cancel** (needs `PORTAL_ALLOW_CANCELLATION=true`) | — |

`email-verified` needs only `RUN_LIVE_WORKFLOW=true` and the plan and billing variables. `billing` also needs `ACCEPT_RECURRING_TERMS=true`, because submitting the billing details accepts the recurring terms; it never enters a card, so `QA_PAYMENT_TEST_MODE` and `E2E_PASSWORD` aren't needed. A signup that the app resumes on the Add Card page is already in Billing, so `billing` stops there without running any step. An unknown value fails before any account is created. `payment-failed` is rejected until a declining test card is available. Each stopped run records the bucket and entry time in `created-accounts.csv` (`pardot_bucket`, `bucket_entered_at`) and in the run summary.

The full workflow also runs daily at 06:00 IST on GitHub Actions, so it doesn't need your PC: see [docs/github-actions.md](docs/github-actions.md). For on-demand runs from the local Jenkins (Windows, Edge), see [docs/jenkins.md](docs/jenkins.md).

### Email providers and delivery metrics

Only the SetuMail provider is accepted. `E2E_EMAIL_PROVIDER` must be `setumail`, and `E2E_SIGNUP_EMAIL` must use the `@setumail.com` domain. SetuMail can generate a new inbox or open the configured existing inbox.

Gmail is also automatable through the official Gmail API, but it requires a Google Cloud project, Gmail API enablement, OAuth client setup, and user authorization for a read-only scope. This repository does not include Gmail OAuth credentials or a Gmail adapter. See Google's [Gmail API quickstart](https://developers.google.com/workspace/gmail/api/quickstart/nodejs) and [message listing guide](https://developers.google.com/workspace/gmail/api/guides/list-messages).

The summary reporter puts test outcome, duration, email, provider, delivery metric, and failure location before detailed failure stacks and evidence paths. Screenshots and traces are retained on failure. Email delivery time is diagnostic only and has no pass/fail threshold; the default provider wait ceiling is 15 minutes (`E2E_EMAIL_DELIVERY_TIMEOUT_MS`). A provider timeout or an email that never arrives remains a functional blocker, but slow delivery by itself does not fail a successful run. Existing-account results are called out separately and return to the signup landing page.

`reporters/dailyTestLogReporter.ts` appends every test run to `test-logs/test-log-YYYY-MM-DD.log`, one file per local day. Each entry has the status, duration, location and account email; a failure also gets its failed step, error and recent output. A failed test's screenshots, error context and trace are copied to `test-logs/artifacts/YYYY-MM-DD/`, because the next run overwrites `test-results/` and `playwright-report/`. Card numbers (except the last 4 digits), OTPs and activation links are masked in the log text. `TEST_LOG_DIR` changes the folder, and `TEST_LOG_COPY_ARTIFACTS=false` turns off the copies. `test-logs/` is git-ignored and archived by Jenkins.

Run the interactive dashboard scenario picker with `npm run test:dashboard`. It prompts each time for read-only checks, login to an existing account, **Activate Now**, or cancellation, then runs only that selection in headed Edge. The action tests still require their explicit opt-in flags and separate account storage states below; an unconfigured or unapproved scenario is skipped.

On Windows, the `chromium` project defaults to the installed Microsoft Edge channel because managed Chromium binaries may be blocked by Windows Application Control. Set `PLAYWRIGHT_CHROMIUM_CHANNEL=chrome` only if Chrome is installed and approved by your organization's policy. Do not unblock or bypass a blocked browser DLL; request an IT-approved policy exception if you specifically need Playwright's bundled Chromium.

The workflow script explicitly enables live QA mode and recurring-billing consent for this run. Use it only against the authorized QA environment with an approved test card. It may create an account and save a payment method. It does not click **Activate Now** or **Cancel**; those are mutually exclusive account mutations, and **Activate Now** may charge the saved card.

Before the first run, create the ignored local configuration if needed and populate it with authorized test-only values:

```powershell
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
code .env.local
```

The complete workflow requires `E2E_PASSWORD`. `E2E_BILLING_PERIOD` (`Monthly` or `Annually`) is needed only for non-interactive `--all --yes` runs and direct Playwright runs; the interactive script asks for it each time. It always uses `Kiran` as the first name and generates a new last name, phone, company name, address, city, and postal code for each run; country and state are randomly selected from the billing form's available options. `IDENTITY_REQUEST_PATTERN` is optional: when configured, the test filters by that observed pattern and fails if `raw_email` is missing. Without it, the test observes submission requests and warns if none carry the exact `raw_email` value, then continues the UI run; this does not prove which request is the Identity API. `ACTIVATION_ALLOWED_HOST` defaults to the observed QA activation host, `trial.qa.rpost.net`; update it only when the authorized environment uses a different verified host. `.env.example` lists the available settings. Never commit `.env.local` or put OTPs, card numbers, CVVs, or activation links in source files.

Existing-account routing tests use pre-provisioned state fixtures. Integration URLs are not guessed; any supplied request patterns must be verified by the authorized QA environment. `BASE_URL` should be set to the authorized test host's origin when it differs from `https://beta.registeredemail.com`. `SIGNUP_URL` sets the email-capture start page as a full https URL, for example `https://rpost.com/new/free-trial`, the production page, which hands over to `trial.rpost.com`. Unset, the start page is `/free-trial-v2` on `BASE_URL`. It changes only the start page: login, the portal and `ACTIVATION_ALLOWED_HOST` still follow their own variables. A production `SIGNUP_URL` creates real production leads, so set it only when that's intended.

Never put OTPs, card numbers, CVVs, or activation links in source files or committed environment files.

The dashboard tests require `RUN_LIVE_WORKFLOW=true`, `PORTAL_DASHBOARD_URL`, and `PORTAL_STORAGE_STATE` for an authenticated QA session. Keep storage-state files under the ignored `playwright/.auth/` directory; they contain session credentials. `PORTAL_EXPECTED_PLAN` defaults to the configured `E2E_PRODUCT` and `E2E_PLAN` (RMail Standard by default). Read-only checks verify dashboard cards/plans and subscription status and auto-renew independently. Cancellation requires `PORTAL_ALLOW_CANCELLATION=true` and `PORTAL_CANCELLATION_STORAGE_STATE` for a separate active-trial account; it verifies the trial and active state before cancellation, answers the Cancel Subscription dialog, then checks the **● Free Trial Cancelled** badge, a `Cancelled` row whose auto-renew isn't `Inactive`, and that Activate Now and Cancel are gone. Activate Now requires `QA_PAYMENT_TEST_MODE=true`, `PORTAL_ALLOW_PAID_CONVERSION=true`, and `PORTAL_PAID_CONVERSION_STORAGE_STATE` for a separate trial account with no prior invoices; it verifies the trial and active state before activation, then checks the **● Paid Subscription** badge and a new invoice row. Activate Now may immediately charge the saved card. Never use the same account state for cancellation and paid conversion; these tests are skipped unless the corresponding explicit opt-ins and separate states are configured.

The full lifecycle generates a new Visa or Mastercard on each run from the [NEAPay card generator](https://neapay.com/online-tools/credit-card-number-generator-validator.html) and uses that card on the payment form. Set `E2E_BILLING_PERIOD` to exactly `Monthly` or `Annually`. Do not send card data in chat or commit it.

To run the read-only existing-account login scenario, set `PORTAL_EXISTING_ACCOUNT_EMAIL` in `.env.qa.local`; it uses `E2E_PASSWORD` from `.env.local`. The test signs in, completes dashboard personalization if still pending, and verifies dashboard cards/plans, the active trial subscription, verified payment method, and no invoices.

## Live inspection notes and limits

The page objects use observed accessible names for email capture, OTP, products/plans, billing, card iframe, password creation, activation email, login, and the RPortal dashboard/subscription portal. SetuMail OTP and activation-email contents are read only to complete the current generated account; codes and activation tokens are not logged. The authenticated QA account showed a Free Trial Active status, remaining-day count, RMail Standard plan, and an Active subscription row. Dashboard tests require an explicitly configured authenticated storage state. Identity, Pardot, Salesforce/ACL, and Zuora request URLs were not inferred. Use `captureMatchingRequests` with endpoint patterns supplied by the authorized QA environment and `expectRawEmail` to check the exact submitted `raw_email`.

The live email input was observed as `type="email"` and `required`, with no `maxlength` attribute. The validation matrix checks browser-side validity and input shape without submitting. It does not claim that disposable-domain blocking, application-side 254/255 enforcement, deduplication routing, or API-side behavior has been verified.

The billing form's consent explicitly authorizes automatic recurring billing. The page object exposes consent as a separate explicit action; do not call it without authorization.
