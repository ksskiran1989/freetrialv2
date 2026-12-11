# Scheduled full-workflow runs with Jenkins

The [Jenkinsfile](../Jenkinsfile) runs `tests/full-lifecycle.spec.ts` on a schedule, by default every day at 06:00 IST. Each build creates real QA accounts, saves a NEAPay-generated test card and accepts recurring billing, the same as `npm run test:workflow`.

## Where Jenkins must run

A scheduled job runs only while the Jenkins machine is on. To run when your laptop is off, host Jenkins on a machine that is always on: a small cloud VM (AWS EC2, Azure VM, GCP, DigitalOcean, etc.) or a server provided by your company. Jenkins on your own PC will not run while that PC is off or asleep.

The pipeline runs on Linux inside the official Playwright Docker image (`mcr.microsoft.com/playwright`). On Linux, `playwright.config.ts` uses Playwright's bundled Chromium, so Edge and Windows Application Control don't apply. The headed browser draws to a virtual display (`xvfb-run`).

The machine needs about 2 vCPU, 4 GB RAM and 30 GB of disk, Ubuntu 22.04/24.04, and outbound HTTPS access to the QA site, SetuMail, NEAPay and GitHub.

## 1. Install Jenkins and Docker on the VM

```bash
# Docker
sudo apt-get update && sudo apt-get install -y docker.io git
# Jenkins LTS (needs Java 21)
sudo apt-get install -y fontconfig openjdk-21-jre
sudo wget -O /etc/apt/keyrings/jenkins-keyring.asc https://pkg.jenkins.io/debian-stable/jenkins.io-2023.key
echo "deb [signed-by=/etc/apt/keyrings/jenkins-keyring.asc] https://pkg.jenkins.io/debian-stable binary/" | sudo tee /etc/apt/sources.list.d/jenkins.list
sudo apt-get update && sudo apt-get install -y jenkins
# Let Jenkins start containers
sudo usermod -aG docker jenkins && sudo systemctl restart jenkins
# Set the VM's clock zone (optional; the schedule already names Asia/Kolkata)
sudo timedatectl set-timezone Asia/Kolkata
```

Check the official install page (https://www.jenkins.io/doc/book/installing/linux/) if the key URL has changed. Open `http://<vm-ip>:8080` (allow port 8080 only from your own IP in the cloud firewall), unlock it with `sudo cat /var/lib/jenkins/secrets/initialAdminPassword`, and install the suggested plugins plus **Docker Pipeline**. The suggested set already includes **Pipeline**, **Git**, **Credentials Binding** and **Timestamper**.

## 2. Add the credentials

In **Manage Jenkins → Credentials → System → Global credentials → Add Credentials**:

| Kind | ID | Value |
|---|---|---|
| Secret text | `freetrial-e2e-password` | The `E2E_PASSWORD` used for created accounts |
| Username with password (only if the repo is private) | `github-freetrialv2` | GitHub username + a fine-grained personal access token with read access to `freetrialv2` |

Don't copy `.env.local` or `.env.qa.local` to the server. The pipeline sets the live-workflow flags itself and takes the password from the credential above.

## 3. Create the job

1. **New Item** → name `freetrial-full-workflow` → **Pipeline**.
2. **Pipeline → Definition:** *Pipeline script from SCM* → Git → `https://github.com/ksskiran1989/freetrialv2.git`, credentials `github-freetrialv2` if private, branch `*/main` (or the branch you want to run), script path `Jenkinsfile`.
3. Save, then click **Build Now** once. Jenkins reads the `triggers` and `parameters` blocks only after this first build. That build uses no parameters and may fail; that's expected. After that, **Build with Parameters** appears and the schedule is active.

## Parameters

| Parameter | Default | Meaning |
|---|---|---|
| `PLAN_COMBINATIONS` | `[{"product":"RSign","plan":"Personal"}]` | Same JSON as `E2E_SELECTED_PLAN_COMBINATIONS` |
| `BILLING_PERIOD` | `Monthly` | `Monthly` or `Annually` |
| `ACCOUNT_COUNT` | `3` | Accounts per build (`--repeat-each`), run one after another |

Scheduled builds always use the defaults. To change what the nightly run creates, edit the defaults in the `Jenkinsfile` and push. To change the time, edit the `cron` line (`0 6 * * *` = 06:00 every day; `0 6 * * 1-5` = 06:00 on weekdays; `H 6 * * *` = some fixed minute in the 06:00 hour, which spreads load).

## Results

Each build archives `playwright-report/`, `test-results/` (screenshots and traces of failures) and `created-accounts*.csv`, which lists the accounts that build created. The `created-accounts.csv` in git is not updated by Jenkins; download it from the build's **Artifacts**.

Failure screenshots and traces can show billing-form pages. Limit who can view builds (**Manage Jenkins → Security**, for example Matrix-based security) and don't make the Jenkins instance public.

An existing-account result is reported as an outcome, not a failure, as it is in local runs.
