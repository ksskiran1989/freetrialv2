# Scheduled full-workflow runs with Jenkins (Windows)

The [Jenkinsfile](../Jenkinsfile) runs `tests/full-lifecycle.spec.ts` every day at 06:00 IST and creates three accounts, one after another. Each account gets a NEAPay-generated test card and accepts recurring billing, the same as `npm run test:workflow`.

Jenkins runs as a Windows service (`Jenkins`, Local System account) on the same PC, at `http://localhost:8080`. It runs the tests with the installed Microsoft Edge, as local runs do.

## The PC must be on and awake at 06:00

Jenkins can't run while the PC is off, asleep or hibernating, and it doesn't catch up on a missed 06:00 run. If the PC is off at 06:00, no accounts are created that day. To make the run happen:

- Leave the PC on and plugged in overnight.
- **Settings → System → Power → Screen, sleep & hibernate timeouts:** set **Make my device sleep after** (plugged in) to **Never**. Turning the screen off is fine.
- On a laptop, set **Control Panel → Power Options → Choose what closing the lid does** (plugged in) to **Do nothing** if the lid will be closed.

To run while this PC is off, move Jenkins to an always-on machine instead (a cloud VM or a company server). The Jenkinsfile would then need Linux (`sh`) steps instead of Windows (`bat`) steps.

## One-time setup

The job `freetrial-full-workflow` is defined in `C:\ProgramData\Jenkins\.jenkins\jobs\freetrial-full-workflow\config.xml`. It builds the `multiple-accounts-creation` branch of `https://github.com/ksskiran1989/freetrialv2.git` and already includes the 06:00 IST schedule and parameters.

1. **Load the job.** Open `http://localhost:8080`, sign in, and go to **Manage Jenkins → Reload Configuration from Disk** (under *Troubleshooting* or *Tools and Actions*). Or restart the `Jenkins` service from an administrator PowerShell: `Restart-Service Jenkins`. The job then appears on the dashboard.
2. **Add the password credential.** Go to **Manage Jenkins → Credentials → System → Global credentials (unrestricted) → Add Credentials**:
   - Kind: **Secret text**
   - Secret: the `E2E_PASSWORD` value from your `.env.local`
   - ID: `freetrial-e2e-password` (exactly this)

   Jenkins checks out a fresh copy of the repo, which has no `.env` files, so it takes the password from this credential.
3. **Run the service as your Windows user.** Edge won't start under the default Local System account (exit code 1002). In `services.msc` → **Jenkins** → **Properties** → **Log On** → **This account**, enter `.\<your Windows user>` and your Windows password (not a PIN), click **Apply**, then restart the service. Update the password there whenever you change your Windows password, or the service won't start.
4. **Check the schedule.** Open the job → **Configure** → **Triggers**. **Build periodically** should be ticked with `TZ=Asia/Kolkata` / `0 6 * * *`, and the text below the box shows the next run time.
5. **Optional test run.** Click **Build with Parameters**, set `ACCOUNT_COUNT` to `1`, and click **Build**. This creates one real QA account. Watch it under the build's **Console Output**.

If you change the branch Jenkins should build (for example after merging to `main`), edit it under **Configure → Pipeline → Branch Specifier**.

## Parameters

| Parameter | Default | Meaning |
|---|---|---|
| `RMAIL_PLAN` | `None` | RMail plan: `None`, `Personal`, `Standard` or `Business` |
| `RSIGN_PLAN` | `Personal` | RSign plan: `None`, `Personal`, `Standard` or `Business` |
| `RDOCS_PLAN` | `None` | RDocs plan: `None`, `Personal`, `Standard` or `Business` |
| `BILLING_PERIOD` | `Monthly` | `Monthly` or `Annually`, for every selected plan |
| `STOP_AT_BUCKET` | `completed` | Pardot bucket each account is left in. `completed` is the normal full run. `email-verified` and `billing` never enter a card. `purchased` clicks Activate Now (charges the test card) and `cancellation` cancels the subscription; choosing either is the opt-in for that action. See the README table. |
| `ACCOUNT_COUNT` | `3` | Accounts per build (`--repeat-each`), run one after another |

Choose at least one product. Each account signs up for every product that isn't `None`, at the chosen tier; the build turns these into `E2E_SELECTED_PLAN_COMBINATIONS` and prints them at the start of the log. Scheduled builds always use the defaults (the first option in each dropdown). To change them or the time, edit the `parameters` or `cron` block in the `Jenkinsfile` and push. Jenkins applies the Jenkinsfile's values to the job at the start of each build, so edits made in the Jenkins web page are overwritten. Time examples: `0 6 * * *` = 06:00 every day; `30 6 * * *` = 06:30; `0 6 * * 1-5` = 06:00 on weekdays.

## How it runs

- The `Jenkins` service runs in the background with no visible desktop, where Edge can't open a window. The Jenkinsfile sets `PLAYWRIGHT_HEADLESS=true`, so Edge runs headless at the fixed 1280×720 desktop viewport. Local runs stay headed.
- Each build runs `npm ci`, `npm run typecheck`, then the workflow, with `RUN_LIVE_WORKFLOW`, `QA_PAYMENT_TEST_MODE` and `ACCEPT_RECURRING_TERMS` set by the Jenkinsfile.
- The time limit is 45 minutes per account (135 minutes for three).

## Results

Each build archives `playwright-report/`, `test-results/` (screenshots and traces of failures) and `created-accounts*.csv`, which lists the accounts that build created. Find them under the build's **Artifacts**. The `created-accounts.csv` in git is not updated by Jenkins.

Failure screenshots and traces can show billing-form pages. Keep Jenkins reachable only from this PC (the default `localhost:8080`).

An existing-account result is reported as an outcome, not a failure, as it is in local runs.
