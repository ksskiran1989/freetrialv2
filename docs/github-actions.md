# Scheduled full-workflow runs with GitHub Actions

[.github/workflows/full-workflow.yml](../.github/workflows/full-workflow.yml) runs `tests/full-lifecycle.spec.ts` on GitHub's own machines, so it works while every local PC is off. Each run creates real QA accounts: each account gets a NEAPay-generated test card and accepts recurring billing, the same as `npm run test:workflow`.

- **Daily:** 06:00 IST (`cron: '30 0 * * *'`, which is 00:30 UTC). GitHub may start a scheduled run a few minutes late.
- **On demand:** **Actions → Full workflow → Run workflow**, with dropdowns for plans, billing period, bucket and account count.
- **Machine:** `ubuntu-latest`, headless, with Playwright's bundled Chromium. The Windows-only Edge channel isn't used there.

For local on-demand runs with Edge, see [jenkins.md](jenkins.md).

## One-time setup

1. **Add the password secret.** Go to the repo on github.com → **Settings → Secrets and variables → Actions → New repository secret**:
   - Name: `E2E_PASSWORD`
   - Secret: the `E2E_PASSWORD` value from your `.env.local`

   This is the only secret the run needs. The runner has no `.env` files; billing details are randomized and cards come from NEAPay. If the secret is missing, the run stops with an error before it creates anything.
2. **Allow Actions.** Go to **Settings → Actions → General** and make sure actions are allowed (the default).
3. **Put the workflow on `main`.** GitHub runs schedules only from the default branch, so merge `multiple-accounts-creation` into `main`. Until then you can still start it by hand: **Run workflow** lets you pick the branch.
4. **First test run.** Go to **Actions → Full workflow → Run workflow**. Set `account_count` to `1` and `stop_at_bucket` to `email-verified`: this creates one QA account and enters no card. Then try one `completed` run.

## Inputs

| Input | Default | Meaning |
|---|---|---|
| `rmail_plan` | `None` | RMail plan: `None`, `Personal`, `Standard` or `Business` |
| `rsign_plan` | `Personal` | RSign plan |
| `rdocs_plan` | `None` | RDocs plan |
| `billing_period` | `Monthly` | `Monthly` or `Annually`, for every selected plan |
| `stop_at_bucket` | `completed` | Pardot bucket each account is left in. `email-verified` and `billing` never enter a card. `purchased` clicks Activate Now (charges the test card) and `cancellation` cancels the trial; choosing either is the opt-in for that action. See the README table. |
| `account_count` | `3` | Accounts per run, one after another: 1–7 |

Scheduled runs always use the defaults. To change them or the time, edit the workflow file (`default:` values and `cron`) and push to `main`. The cron is in UTC: subtract 5:30 from IST. For example, `30 1 * * *` is 07:00 IST and `30 0 * * 1-5` is 06:00 IST on weekdays.

## Limits

- **Time:** a GitHub-hosted job stops after 6 hours. An account can take up to about 45 minutes (the activation email wait alone is up to 15), so `account_count` is capped at 7.
- **Minutes:** Linux minutes are free for public repos. A private repo on the Free plan includes 2,000 minutes a month; three accounts a day uses about 30–60 minutes, so roughly 900–1,800 a month. Check usage under your GitHub **Settings → Billing**.
- **Inactivity:** in a public repo, GitHub turns off scheduled workflows after 60 days without commits. Turn the schedule back on from the workflow's page in **Actions**.
- **Overlap:** a run waits for the previous one to finish (`concurrency`), like Jenkins' `disableConcurrentBuilds`.

## Results

- **Accounts:** the run's **Summary** page lists the rows this run added to `created-accounts.csv` (email, status, plans, bucket).
- **Artifacts:** each run uploads `full-workflow-<run number>`, kept for 30 days. It holds `playwright-report/`, `test-results/` (screenshots and traces of failures) and `created-accounts*.csv`.
- The workflow doesn't commit `created-accounts.csv` back to git.
- Failure screenshots and traces can show billing-form pages. In a public repo, anyone can download artifacts, so keep the repo private if that matters.

An existing-account result is reported as an outcome, not a failure, as it is in local runs.
