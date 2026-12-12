// Scheduled RPost Free Trial V2 full-lifecycle run (QA).
// Runs tests/full-lifecycle.spec.ts unattended on a Windows Jenkins node with installed Microsoft Edge.
// Each build CREATES real QA accounts, saves a generated test card and accepts recurring billing.
// Setup: docs/jenkins.md

pipeline {
  // The Windows machine running Jenkins (needs Node.js, Git and Microsoft Edge).
  agent any

  triggers {
    // Daily at 06:00 IST. Scheduled builds use the parameter defaults below.
    cron('''TZ=Asia/Kolkata
0 6 * * *''')
  }

  parameters {
    string(name: 'PLAN_COMBINATIONS',
      defaultValue: '[{"product":"RSign","plan":"Personal"}]',
      description: 'JSON array of {product: RMail|RSign|RDocs, plan: Personal|Standard|Business}.')
    choice(name: 'BILLING_PERIOD', choices: ['Monthly', 'Annually'],
      description: 'Shared tenure for every selected plan (E2E_BILLING_PERIOD).')
    string(name: 'ACCOUNT_COUNT', defaultValue: '3',
      description: 'How many accounts to create in this build (runs the workflow this many times, one after another).')
  }

  options {
    disableConcurrentBuilds()
    buildDiscarder(logRotator(numToKeepStr: '30', artifactNumToKeepStr: '30'))
    timestamps()
  }

  environment {
    CI = 'true'
    RUN_LIVE_WORKFLOW = 'true'
    QA_PAYMENT_TEST_MODE = 'true'
    ACCEPT_RECURRING_TERMS = 'true'
    E2E_EMAIL_PROVIDER = 'setumail'
    // Installed Edge: Windows Application Control may block Playwright's bundled Chromium.
    PLAYWRIGHT_CHROMIUM_CHANNEL = 'msedge'
    // The Jenkins service (Local System, no desktop) can't open a visible Edge window: Edge exits with code 1002.
    // Run headless with the fixed desktop viewport instead.
    PLAYWRIGHT_HEADLESS = 'true'
    PLAYWRIGHT_MAXIMIZE = 'false'
    // Password for the created accounts, from Jenkins credentials (Secret text).
    E2E_PASSWORD = credentials('freetrial-e2e-password')
  }

  stages {
    stage('Validate parameters') {
      steps {
        script {
          if (!(params.ACCOUNT_COUNT ==~ /[1-9][0-9]?/)) {
            error('ACCOUNT_COUNT must be a whole number from 1 to 99.')
          }
        }
      }
    }

    stage('Install') {
      steps {
        bat 'npm ci'
      }
    }

    stage('Typecheck') {
      steps {
        bat 'npm run typecheck'
      }
    }

    stage('Full workflow') {
      steps {
        // The email wait alone can take up to 15 minutes per account.
        timeout(time: 45 * params.ACCOUNT_COUNT.toInteger(), unit: 'MINUTES') {
          withEnv([
            "E2E_SELECTED_PLAN_COMBINATIONS=${params.PLAN_COMBINATIONS}",
            "E2E_BILLING_PERIOD=${params.BILLING_PERIOD}",
            "ACCOUNT_COUNT=${params.ACCOUNT_COUNT}",
          ]) {
            bat 'npx playwright test tests/full-lifecycle.spec.ts --project=chromium --repeat-each=%ACCOUNT_COUNT%'
          }
        }
      }
    }
  }

  post {
    always {
      archiveArtifacts artifacts: 'playwright-report/**, test-results/**, created-accounts*.csv',
        allowEmptyArchive: true
    }
  }
}
