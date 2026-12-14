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
    // One dropdown per product: pick a plan tier, or None to leave that product out.
    // The first choice in each list is the default, which the scheduled 06:00 builds use.
    choice(name: 'RMAIL_PLAN', choices: ['None', 'Personal', 'Standard', 'Business'],
      description: 'RMail plan to sign up for, or None.')
    choice(name: 'RSIGN_PLAN', choices: ['Personal', 'None', 'Standard', 'Business'],
      description: 'RSign plan to sign up for, or None.')
    choice(name: 'RDOCS_PLAN', choices: ['None', 'Personal', 'Standard', 'Business'],
      description: 'RDocs plan to sign up for, or None.')
    choice(name: 'BILLING_PERIOD', choices: ['Monthly', 'Annually'],
      description: 'Billing period for every selected plan (E2E_BILLING_PERIOD).')
    // Pardot bucket to stop in (E2E_STOP_AT_BUCKET). completed = full run, used by the scheduled builds.
    // purchased clicks Activate Now (charges the test card); cancellation cancels the new subscription.
    choice(name: 'STOP_AT_BUCKET',
      choices: ['completed', 'email-verified', 'billing', 'password-pending', 'pending-activation', 'post-activation', 'purchased', 'cancellation'],
      description: 'Pardot bucket each new account is left in. email-verified and billing never enter a card.')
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
    // The Jenkins Windows service has no desktop for a visible Edge window, so run headless
    // with the fixed desktop viewport. (Edge also won't start under Local System at all: exit code 1002;
    // the service must log on as a normal Windows user, see docs/jenkins.md.)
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
          // A build started before these dropdowns existed has no values for them: use the defaults.
          def chosen = [
            RMail: params.RMAIL_PLAN ?: 'None',
            RSign: params.RSIGN_PLAN ?: 'Personal',
            RDocs: params.RDOCS_PLAN ?: 'None',
          ].findAll { product, plan -> plan != 'None' }
          if (chosen.isEmpty()) {
            error('Choose a plan for at least one product (RMAIL_PLAN, RSIGN_PLAN or RDOCS_PLAN).')
          }
          // Values come from the fixed dropdown lists, so plain string building is safe here.
          env.E2E_SELECTED_PLAN_COMBINATIONS = '[' + chosen.collect { product, plan ->
            "{\"product\":\"${product}\",\"plan\":\"${plan}\"}"
          }.join(',') + ']'
          env.E2E_STOP_AT_BUCKET = params.STOP_AT_BUCKET ?: 'completed'
          // Choosing purchased or cancellation in Build with Parameters is the explicit opt-in for that portal action.
          if (env.E2E_STOP_AT_BUCKET == 'purchased') {
            env.PORTAL_ALLOW_PAID_CONVERSION = 'true'
          }
          if (env.E2E_STOP_AT_BUCKET == 'cancellation') {
            env.PORTAL_ALLOW_CANCELLATION = 'true'
          }
          echo "Plans: ${chosen.collect { product, plan -> "${product} ${plan}" }.join(', ')} | Billing: ${params.BILLING_PERIOD} | Stop at bucket: ${env.E2E_STOP_AT_BUCKET} | Accounts: ${params.ACCOUNT_COUNT}"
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
