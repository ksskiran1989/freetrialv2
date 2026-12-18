# Running the automated scenarios from a terminal

This guide is for QA team members who run the RPost Free Trial V2 scenarios by hand from a terminal. For each scenario it covers:

- what to set up first;
- the command to run;
- what a pass looks like;
- where the results go.

All commands are for **PowerShell on Windows**, run from the project folder (`D:\Playwright\FreeTrial-V2` or wherever you cloned it).

Before running a scenario, check this:

- ✅ **Safe:** it doesn't touch any real account. Run it any time.
- ⚠️ **Changes real QA data:** it creates a signup or an account, saves a card, charges a test card or cancels a trial. Check before you run it.
- Every ⚠️ scenario stays **skipped** until you turn on its opt-in settings. This is on purpose. A run that says `skipped` is missing one of them (see [Troubleshooting](#7-troubleshooting)).

**Contents**
1. [One-time setup](#1-one-time-setup)
2. [How settings work](#2-how-settings-work)
3. [Safe checks](#3-safe-checks-no-account-touched)
4. [Full signup workflow](#4-full-signup-workflow-)
5. [Dashboard scenarios](#5-dashboard-scenarios)
6. [Other live checks](#6-other-live-checks)
7. [Troubleshooting](#7-troubleshooting)
8. [Results](#8-results)
9. [Scheduled runs (GitHub Actions and Jenkins)](#9-scheduled-runs)

---

## 1. One-time setup

1. Install **Node.js 22 or later** and **Git**, and have **Microsoft Edge** installed (Windows already has it).
2. Get the code and install it:
   ```powershell
   git clone https://github.com/ksskiran1989/freetrialv2.git
   cd freetrialv2
   npm ci
   npx playwright install
   ```
   On Windows, the tests use the **installed Edge**, because Windows Application Control may block Playwright's own Chromium. Don't try to get around that block.
3. Create your two local settings files. Both are git-ignored, so they never reach GitHub.
   ```powershell
   Copy-Item .env.example .env.local
   Copy-Item .env.qa.local.example .env.qa.local
   notepad .env.local
   ```
   Set at least these values:

   | File | Setting | Value |
   |---|---|---|
   | `.env.local` | `E2E_PASSWORD` | The password the new QA accounts get and sign in with. Ask the QA lead. |
   | `.env.qa.local` | `E2E_BILLING_PERIOD` | `Monthly` or `Annually` |

   Delete the `QA_CARD_*` lines that `.env.qa.local.example` copies in. The workflow generates a new card every run, so they aren't needed, and card numbers must never be kept in files.
4. Check that everything compiles:
   ```powershell
   npm run typecheck
   ```

---

## 2. How settings work

Settings are environment variables. Each run reads them from three places, and the first one found wins:

1. **The current PowerShell window**, e.g. `$env:E2E_STOP_AT_BUCKET = 'billing'`. Use this for one-off choices.
2. **`.env.qa.local`**
3. **`.env.local`**

Use the files for values that stay the same, such as the password and billing period, and the PowerShell window for anything specific to one scenario. Values set in the window last until you close it, so **clear them between scenarios**:

```powershell
# Clear every setting this guide sets in the window (the .env files are not touched)
'RUN_LIVE_WORKFLOW','QA_PAYMENT_TEST_MODE','ACCEPT_RECURRING_TERMS','E2E_SELECTED_PLAN_COMBINATIONS',
'E2E_BILLING_PERIOD','E2E_STOP_AT_BUCKET','E2E_SIGNUP_EMAIL','SIGNUP_URL','E2E_MANUAL_CARD',
'E2E_STOP_AFTER_ACTIVATION','E2E_CARD_BRAND','PLAYWRIGHT_CHROMIUM_CHANNEL','PLAYWRIGHT_MAXIMIZE',
'PLAYWRIGHT_HEADLESS','PORTAL_DASHBOARD_URL','PORTAL_STORAGE_STATE','PORTAL_EXPECTED_PLAN',
'PORTAL_EXISTING_ACCOUNT_EMAIL','PORTAL_ALLOW_CANCELLATION','PORTAL_CANCELLATION_STORAGE_STATE',
'PORTAL_ALLOW_PAID_CONVERSION','PORTAL_PAID_CONVERSION_STORAGE_STATE','PORTAL_SAVE_STATE_EMAIL',
'PORTAL_SAVE_STATE_PATH','E2E_KEEP_BROWSER_OPEN' | ForEach-Object { Remove-Item "Env:$_" -ErrorAction SilentlyContinue }
```

### Settings reference

**Gates.** All three are `false` unless you set them:

| Setting | Meaning |
|---|---|
| `RUN_LIVE_WORKFLOW=true` | Allows any test that talks to the live QA site. |
| `QA_PAYMENT_TEST_MODE=true` | Allows adding a test card (and Activate Now). |
| `ACCEPT_RECURRING_TERMS=true` | Allows ticking the recurring-billing consent on the Billing page. |

**Signup workflow:**

| Setting | Default | Meaning |
|---|---|---|
| `E2E_SELECTED_PLAN_COMBINATIONS` | asked by `npm run test:workflow` | Plans to sign up for, as JSON: `'[{"product":"RSign","plan":"Personal"}]'`. Products are `RMail`, `RSign` and `RDocs`; plans are `Personal`, `Standard` and `Business`. |
| `E2E_BILLING_PERIOD` | from `.env.qa.local` | `Monthly` or `Annually` |
| `E2E_STOP_AT_BUCKET` | `completed` | The Pardot bucket to stop in (see [4.3](#43-stop-in-a-pardot-bucket)). |
| `E2E_SIGNUP_EMAIL` | new `kiran<DDMMHHmmss>@setumail.com` | Use a specific SetuMail inbox, for example to resume an unfinished signup. Only `@setumail.com` addresses are allowed. |
| `SIGNUP_URL` | QA (`https://beta.registeredemail.com/free-trial-v2`) | Start page. `https://rpost.com/new/free-trial` is **production** ⚠️. |
| `E2E_MANUAL_CARD=true` | off | Stops on the card page with no card entered and waits 30 minutes for you. |
| `E2E_STOP_AFTER_ACTIVATION=true` | off | Stops after the activation email, without signing in. |
| `E2E_CARD_BRAND` | random | `Visa` or `MasterCard` |
| `E2E_EMAIL_DELIVERY_TIMEOUT_MS` | `900000` (15 min) | How long to wait for the OTP or activation email. |
| `CARD_ENTRY_MAX_ATTEMPTS` | `3` | Cards tried per card session. |
| `CARD_RATE_LIMIT_WAIT_MS` / `CARD_RATE_LIMIT_RETRIES` | `180000` / `4` | The wait after the card form's `[Submit_Too_Quick]` error, and how many waits are allowed. |
| `CARD_SESSION_MAX_ATTEMPTS` / `CARD_SESSION_RETRY_WAIT_MS` | `3` / `120000` | Card sessions in total, and the pause between them. |
| `ACTIVATION_ALLOWED_HOST` | `trial.qa.rpost.net` | The only host an activation link may point to. |

**Browser:**

| Setting | Default | Meaning |
|---|---|---|
| `PLAYWRIGHT_CHROMIUM_CHANNEL` | `msedge` on Windows | `msedge` or `chrome` |
| `PLAYWRIGHT_MAXIMIZE=true` | off | Opens a maximized window. |
| `PLAYWRIGHT_HEADLESS=true` | live runs are visible | Runs with no window. |

**Dashboard (RPortal):**

| Setting | Meaning |
|---|---|
| `PORTAL_DASHBOARD_URL` | `https://rportalsuite.qa.rpost.net/dashboard` |
| `PORTAL_STORAGE_STATE` | Saved login file for the read-only checks (see [5.1](#51-save-a-login-file-once-per-account)). |
| `PORTAL_EXPECTED_PLAN` | The plan the account has, e.g. `RSign Personal`. |
| `PORTAL_EXISTING_ACCOUNT_EMAIL` | Account for the sign-in check (`@dashboard-login`). |
| `PORTAL_ALLOW_CANCELLATION=true` + `PORTAL_CANCELLATION_STORAGE_STATE` | Opt-in and login file for Cancel ⚠️. |
| `PORTAL_ALLOW_PAID_CONVERSION=true` + `PORTAL_PAID_CONVERSION_STORAGE_STATE` | Opt-in and login file for Activate Now ⚠️. |

**Optional, only for the checks in [section 6](#6-other-live-checks):**
- `TEST_PRODUCTS_URL`, `TEST_BILLING_URL`, `TEST_PAYMENT_URL`, `TEST_PASSWORD_URL`, `TEST_DASHBOARD_URL`
- `DASHBOARD_STATUS_<STATE>`
- `DECLINED_CARD_*`
- `TS007_EMAIL`, `TS008_EMAIL`, `TS009_EMAIL`
- `IDENTITY_REQUEST_PATTERN`, `PARDOT_REQUEST_PATTERN`

Never guess the request patterns: they must come from the QA environment owners.

---

## 3. Safe checks (no account touched)

These tests check the code's own rules: Pardot bucket rules, OTP format, email parsing and card parsing. They don't open the signup site.

Run the whole safe suite. Every live test shows as **skipped**, which is expected:

```powershell
npm test -- --project=chromium
```

This also runs `seed.spec.ts`, an empty helper for the test agents that always passes.

Or run one file at a time:

| Scenario | Command |
|---|---|
| Pardot buckets, Lead and reminder rules (TS019–TS022) | `npx playwright test tests/pardot-buckets.spec.ts --project=chromium` |
| Email field validation matrix | `npx playwright test tests/email-capture.spec.ts --project=chromium` |
| OTP format (TS010) | `npx playwright test tests/otp-verification.spec.ts --project=chromium` |
| Email provider rules | `npx playwright test tests/email-providers.spec.ts --project=chromium` |
| SetuMail address and code parsing | `npx playwright test tests/setumail.spec.ts --project=chromium` |
| `raw_email` request checks | `npx playwright test tests/integration-verification.spec.ts --project=chromium` |
| NEAPay card parsing | `npx playwright test tests/nea-pay-card.spec.ts --project=chromium` |
| NEAPay card generator site (opens neapay.com; no RPost account) | `npx playwright test tests/nea-pay-live.spec.ts --project=chromium` |

**A pass looks like** `N passed` (plus some `skipped`). To see the HTML report: `npx playwright show-report`.

---

## 4. Full signup workflow ⚠️

The test is `tests/full-lifecycle.spec.ts`. One run creates **one real QA account**. It goes through these steps:

1. email capture and the OTP email;
2. plans;
3. billing details, with a random last name, phone and address; the first name is always `Kiran`;
4. a NEAPay test card, opened in a second tab;
5. password;
6. activation email;
7. sign-in;
8. dashboard and Billing checks.

It uses a new SetuMail inbox, `kiran<DDMMHHmmss>@setumail.com`. The email waits can take up to 15 minutes.

### 4.1 Interactive (easiest)

```powershell
npm run test:workflow
```

It asks for:
- the plans (numbers separated by commas, or `all`);
- the billing period (`1` Monthly or `2` Annually).

Then it runs the whole flow in a maximized Edge window and turns on the needed gates itself. Enter `0` at any prompt to cancel before anything is created.

To stop in a Pardot bucket instead of running to the end:

```powershell
npm run test:workflow:bucket
```

It asks the same questions, then asks for the bucket. **Purchased** and **Cancellation** also ask you to type `yes`.

These two commands need a real terminal window, because they ask questions. Use the direct commands below in scripts or scheduled jobs.

### 4.2 Direct (no questions)

```powershell
$env:RUN_LIVE_WORKFLOW = 'true'
$env:QA_PAYMENT_TEST_MODE = 'true'
$env:ACCEPT_RECURRING_TERMS = 'true'
$env:E2E_SELECTED_PLAN_COMBINATIONS = '[{"product":"RSign","plan":"Personal"}]'
$env:E2E_BILLING_PERIOD = 'Monthly'
$env:PLAYWRIGHT_MAXIMIZE = 'true'
npx playwright test tests/full-lifecycle.spec.ts --project=chromium --headed
```

- **More than one account, one after another:** add `--repeat-each=3`.
- **Several plans on one account:** `'[{"product":"RMail","plan":"Standard"},{"product":"RDocs","plan":"Business"}]'`

**A pass looks like** `1 passed` and a **QA RUN SUMMARY** block with `Final status: PASSED` and the account email.

An "existing account" result isn't a failure: it means the email was already registered. The run reports it and stops.

### 4.3 Stop in a Pardot bucket

Add `$env:E2E_STOP_AT_BUCKET = '<bucket>'` to the direct command in 4.2.

| Bucket | The run goes through… | …and stops before | Settings it needs beyond `RUN_LIVE_WORKFLOW` |
|---|---|---|---|
| `email-verified` | email and OTP | choosing a plan | none |
| `billing` | plans, then billing details submitted; the Add Card page is shown | adding a card | `ACCEPT_RECURRING_TERMS` |
| `password-pending` | card added | creating the password | `QA_PAYMENT_TEST_MODE`, `ACCEPT_RECURRING_TERMS` |
| `pending-activation` | password created | opening the activation email | same, plus `E2E_PASSWORD` |
| `post-activation` | account activated | first sign-in | same |
| `completed` (default) | everything, including the Billing checks | — | same |
| `purchased` ⚠️ | everything, then **Activate Now**, which **charges the test card**. The badge becomes **● Paid Subscription**. | — | same, plus `PORTAL_ALLOW_PAID_CONVERSION=true` |
| `cancellation` ⚠️ | everything, then **Cancel**: it picks a reason and confirms. The badge becomes **● Free Trial Cancelled**. | — | same, plus `PORTAL_ALLOW_CANCELLATION=true` |

The run summary and `created-accounts.csv` record the bucket and the time the account entered it. A wrong bucket name fails before any account is created.

### 4.4 Variants

- **Reuse an email or finish an unfinished signup.** Set `$env:E2E_SIGNUP_EMAIL = 'kiran1512144721@setumail.com'`. The app picks up where that signup stopped: the Billing page, the card page or the password page (card saved, no password yet). The run carries on from there. If you finished a blocked card step yourself and the run then failed, rerun with that email to continue from the password page.
- **Stop on the card page and leave it open, with no card entered.** Set `$env:E2E_MANUAL_CARD = 'true'`.
  - The window waits 30 minutes. You can enter a card and click **Start Using** yourself, and the run carries on.
  - If you don't, the run ends as FAILED (timed out) and the window closes.
- **Production signup page ⚠️ (creates a real production lead).** Set `$env:SIGNUP_URL = 'https://rpost.com/new/free-trial'`, and use it with `E2E_MANUAL_CARD` or a bucket. Sign-in, the portal and activation still point at QA, so don't use `completed` with production.
- **Stop after activation.** Set `$env:E2E_STOP_AFTER_ACTIVATION = 'true'`.
- **Another browser:**
  - Chrome: `$env:PLAYWRIGHT_CHROMIUM_CHANNEL = 'chrome'`. Each run gets a fresh, private-mode-like profile.
  - Firefox: `--project=firefox`. Edge is the reference browser.

---

## 5. Dashboard scenarios

The test is `tests/dashboard.spec.ts`. Each test opens RPortal as an **existing** account, using a saved login file.

### 5.1 Save a login file (once per account)

```powershell
$env:RUN_LIVE_WORKFLOW = 'true'
$env:PORTAL_SAVE_STATE_EMAIL = 'kiran1412232844@setumail.com'   # an account still on its free trial
$env:PORTAL_SAVE_STATE_PATH = 'playwright/.auth/readonly.json'
npm run auth:save
```

- It signs in with `E2E_PASSWORD`. If the one-time personalization pop-up is still open, it answers it. It doesn't open Billing.
- It saves the session to the file you named. The file must be a `.json` file directly in `playwright/.auth/`, which is git-ignored, because the file contains login cookies.
- **Never share or commit these files.** A session expires after a while; when it does, run this again.
- Use one file per account: e.g. `readonly.json`, `activate.json`, `cancel.json`.

### 5.2 Run the dashboard checks

Interactive picker:

```powershell
npm run test:dashboard
```

It shows a menu with 1 Read-only, 2 Activate Now, 3 Cancel, 4 Sign-in check. The settings below still need to be set first.

Or run them directly. All of them need `$env:RUN_LIVE_WORKFLOW = 'true'` and `$env:PORTAL_DASHBOARD_URL = 'https://rportalsuite.qa.rpost.net/dashboard'`.

| Scenario | Extra settings | Command |
|---|---|---|
| ✅ **Read-only checks:** product cards, plan, trial status, auto-renew | `PORTAL_STORAGE_STATE='playwright/.auth/readonly.json'`, `PORTAL_EXPECTED_PLAN='RSign Personal'` | `npx playwright test tests/dashboard.spec.ts --project=chromium --headed -g "@dashboard-readonly"` |
| ✅ **Sign in to an existing account:** checks the dashboard, Billing, a verified card and no invoices | `PORTAL_EXISTING_ACCOUNT_EMAIL='kiran…@setumail.com'`, `PORTAL_EXPECTED_PLAN` (no login file needed) | `… -g "@dashboard-login"` |
| ⚠️ **Activate Now** (TS017): **charges the saved test card**. Expect **● Paid Subscription**, row Active/Active and a new invoice. | `QA_PAYMENT_TEST_MODE='true'`, `PORTAL_ALLOW_PAID_CONVERSION='true'`, `PORTAL_PAID_CONVERSION_STORAGE_STATE='playwright/.auth/activate.json'`, `PORTAL_EXPECTED_PLAN` | `… -g "@dashboard-activate"` |
| ⚠️ **Cancel trial** (TS018): picks a reason and clicks **Continue Cancellation**. Expect **● Free Trial Cancelled**, row Cancelled, and the Activate Now and Cancel buttons hidden. | `PORTAL_ALLOW_CANCELLATION='true'`, `PORTAL_CANCELLATION_STORAGE_STATE='playwright/.auth/cancel.json'`, `PORTAL_EXPECTED_PLAN` | `… -g "@dashboard-cancel"` |

**Activate Now and Cancel can't be undone.** Each needs its **own** account: a trial account with a card saved and no invoices. Never point both at the same login file. A `completed` run from section 4 gives you a suitable account.

---

## 6. Other live checks

These checks need extra test accounts or page URLs that the QA environment owners provide. Each one shows as **skipped** until its settings are set.

| Scenario | Settings | Command |
|---|---|---|
| ⚠️ Canada postal codes on Billing (creates a pending signup; never accepts terms) | `RUN_LIVE_WORKFLOW`, `E2E_BILLING_PERIOD`; optionally `E2E_KEEP_BROWSER_OPEN=true` to keep the window open afterwards | `npx playwright test tests/billing-canada-postal-code.spec.ts --project=chromium --headed` |
| Email-state routing, TS007 to TS009: an existing paid account, an active trial and an expired trial | `RUN_LIVE_WORKFLOW`, `TS007_EMAIL`, `TS008_EMAIL`, `TS009_EMAIL` (prepared accounts) | `npx playwright test tests/identity-routing.spec.ts --project=chromium --headed` |
| Product and plan page controls | `RUN_LIVE_WORKFLOW`, `TEST_PRODUCTS_URL` | `npx playwright test tests/products-and-plans.spec.ts --project=chromium --headed` |
| Billing consent, card form, ⚠️ declined card | `TEST_BILLING_URL`, `TEST_PAYMENT_URL`; the declined-card test also needs `QA_PAYMENT_TEST_MODE` and every `DECLINED_CARD_*` setting | `npx playwright test tests/billing.spec.ts --project=chromium --headed` |
| Password rules and dashboard status labels | `TEST_PASSWORD_URL`; `TEST_DASHBOARD_URL` plus `DASHBOARD_STATUS_<STATE>` (e.g. `DASHBOARD_STATUS_COMPLETED`) | `npx playwright test tests/account-lifecycle.spec.ts --project=chromium --headed` |
| Pardot not called before OTP success (TS011) | `RUN_LIVE_WORKFLOW`, `PARDOT_REQUEST_PATTERN` | `npx playwright test tests/otp-verification.spec.ts --project=chromium -g TS011` |

---

## 7. Troubleshooting

| What you see | Cause | What to do |
|---|---|---|
| `1 skipped` and nothing happens | A gate or required setting is missing | Run `npx playwright show-report`, open the skipped test and read its **skip** note, which names what's missing. Or compare your settings with the scenario's row in this guide. |
| Edge closes immediately, `exitCode=1002` | Edge started under the Windows **LocalSystem** account (Jenkins service) | See [jenkins.md](jenkins.md), step 3. |
| `[Submit_Too_Quick] Too many submissions` | The card form's server-side rate limit | The run waits 3 minutes and retries with a new card, up to 4 times. If it still fails, wait 10–15 minutes before the next run. |
| `[ReCaptcha_Validation_Failed]` | reCAPTCHA blocked the card form | Common on cloud machines (GitHub Actions). Run locally, or use `E2E_MANUAL_CARD`. |
| `The NEAPay generator did not return a complete test card` | The NEAPay site returned a partial card | Run again. |
| `Outcome: existing account` | The email is already registered | Not a failure. Use a new email, or resume with `E2E_SIGNUP_EMAIL`. |
| Waits about 15 minutes, then `Timeout 900000ms exceeded while waiting on the predicate` in a SetuMail step | The OTP or activation email didn't arrive | Check the SetuMail inbox by hand, then run again. To wait longer, raise `E2E_EMAIL_DELIVERY_TIMEOUT_MS`. |
| `EBUSY … created-accounts.csv` | The CSV is open in Excel or an editor | Close it. That run's row went to `created-accounts.pending.csv`. |
| A dashboard test fails at "Open the subscription portal from the dashboard menu": `Expected pattern: /\/Billing\/Dashboard$/`, `Received: …/dashboard` | **Known RPortal issue (seen 15 Dec 2026):** clicking **Billing** in the portal's left menu reloads the dashboard instead of opening Billing, with both saved and fresh logins. The Billing page itself works if opened directly. | Not a test problem. Report it to the RPortal team; the read-only Billing check and the Billing checks at the end of the full workflow fail until it's fixed. |
| `Target page, context or browser has been closed` | The browser window was closed during the run | Don't close the window. The rate-limit waits look idle, but the run is still going. |

---

## 8. Results

- **Terminal:** the **QA RUN SUMMARY** at the end shows the pass or fail, the account email, email delivery time and where any failure happened.
- **`created-accounts.csv`:** one row per signup, with:
  - email, status and outcome;
  - plans and billing period;
  - Pardot bucket and the time it was entered.

  If the file was locked during the run, the row is in `created-accounts.pending.csv`.
- **HTML report:** `npx playwright show-report`. Failures include screenshots and a step-by-step trace (`test-results/…/trace.zip`, opened with `npx playwright show-trace <file>`).
- **Never** paste OTP codes, card numbers or CVVs, activation links or login files into chat, tickets or commits. The logs show only a card's last 4 digits.

---

## 9. Scheduled runs

- **GitHub Actions** runs one `completed` account every day at 06:00 IST on GitHub's machines, so no PC is needed. You can also start a run from a terminal; this needs the GitHub CLI and `gh auth login` once:
  ```powershell
  gh workflow run full-workflow.yml -R ksskiran1989/freetrialv2 --ref main -f stop_at_bucket=email-verified -f account_count=1
  gh run list -R ksskiran1989/freetrialv2 --workflow full-workflow.yml -L 3
  ```
  The card step is currently blocked there by reCAPTCHA. See [github-actions.md](github-actions.md).
- **Local Jenkins:** on-demand **Build with Parameters** at `http://localhost:8080`. See [jenkins.md](jenkins.md).
