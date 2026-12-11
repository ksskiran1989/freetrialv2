// Scheduled RPost Free Trial V2 full-lifecycle run (QA).
// Runs tests/full-lifecycle.spec.ts unattended in the official Playwright Linux image.
// Each build CREATES real QA accounts, saves a generated test card and accepts recurring billing.
// Setup: docs/jenkins.md

pipeline {
  agent {
    docker {
      // Keep the tag in step with @playwright/test in package-lock.json.
      image 'mcr.microsoft.com/playwright:v1.65.1-noble'
      // --ipc=host: Chromium needs shared memory. HOME: the container user has no home dir for npm's cache.
      args '--ipc=host -e HOME=/tmp'
    }
  }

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
    PLAYWRIGHT_MAXIMIZE = 'true'
    E2E_EMAIL_PROVIDER = 'setumail'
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
        sh 'npm ci'
      }
    }

    stage('Typecheck') {
      steps {
        sh 'npm run typecheck'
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
            // RUN_LIVE_WORKFLOW makes the browser headed, so give it a virtual 1080p display.
            sh '''
              xvfb-run -a -s "-screen 0 1920x1080x24" \
                npx playwright test tests/full-lifecycle.spec.ts --project=chromium --repeat-each="$ACCOUNT_COUNT"
            '''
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
