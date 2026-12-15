const { spawn } = require('node:child_process');
const path = require('node:path');
const readline = require('node:readline/promises');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../.env.qa.local') });
dotenv.config({ path: path.resolve(__dirname, '../.env.local') });

const products = ['RMail', 'RSign', 'RDocs'];
const planTiers = ['Personal', 'Standard', 'Business'];
const selections = products.flatMap((product) =>
  planTiers.map((plan) => ({ product, plan })),
);

// Pardot buckets the workflow can stop in. Keep in step with STOP_BUCKET_SLUGS in utils/pardotBuckets.ts
// (payment-failed is left out: it needs a declining test card).
const stopBuckets = [
  { slug: 'email-verified', label: 'Email Verified - stop after OTP, before choosing plans' },
  { slug: 'billing', label: 'Billing - submit billing details, stop on Add Card, no card' },
  { slug: 'password-pending', label: 'Password Pending - card added, stop before creating the password' },
  { slug: 'pending-activation', label: 'Pending Activation - password created, activation email not opened' },
  { slug: 'post-activation', label: 'Post Activation - activated, never signed in' },
  { slug: 'completed', label: 'Completed - full run with Billing checks (default)' },
  { slug: 'purchased', label: 'Purchased - full run, then Activate Now (charges the test card)' },
  { slug: 'cancellation', label: 'Cancellation - full run, then Cancel subscription' },
];
const bucketOrder = (slug) => stopBuckets.findIndex((bucket) => bucket.slug === slug);

function parseSelection(input) {
  const value = input.trim().toLowerCase();
  if (value === '0') return null;

  const indexes = value === 'all'
    ? selections.map((_, index) => index)
    : value.split(',').map((part) => {
      const number = Number(part.trim());
      return Number.isInteger(number) ? number - 1 : -1;
    });

  if (
    indexes.length === 0
    || indexes.some((index) => index < 0 || index >= selections.length)
    || new Set(indexes).size !== indexes.length
  ) {
    return undefined;
  }
  return indexes.map((index) => selections[index]);
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const selectAll = args.has('--all');
  const confirmAll = args.has('--yes');

  if (selectAll && !confirmAll) {
    throw new Error('Use --all together with --yes to confirm the full workflow selection.');
  }
  if (!selectAll && (!process.stdin.isTTY || !process.stdout.isTTY)) {
    throw new Error('The full workflow requires an interactive terminal for plan selection.');
  }
  // Interactive runs ask for the billing period; only --all --yes (no prompts) reads it from the env file.
  if (selectAll && process.env.E2E_BILLING_PERIOD !== 'Monthly' && process.env.E2E_BILLING_PERIOD !== 'Annually') {
    throw new Error('Set E2E_BILLING_PERIOD to Monthly or Annually in .env.qa.local.');
  }
  if ((process.env.E2E_EMAIL_PROVIDER ?? 'setumail').trim().toLowerCase() !== 'setumail') {
    throw new Error('Only SetuMail (@setumail.com) email addresses are allowed.');
  }
  if (process.env.E2E_SIGNUP_EMAIL) {
    const signupEmail = process.env.E2E_SIGNUP_EMAIL.trim();
    if (!/^([^@\s]+)@setumail\.com$/i.test(signupEmail)) {
      throw new Error('E2E_SIGNUP_EMAIL must use the @setumail.com domain.');
    }
  }

  // Regular runs go end to end (Completed) with no extra prompt. The bucket prompt appears only with
  // --bucket (npm run test:workflow:bucket); a preset E2E_STOP_AT_BUCKET is used as-is.
  const askBucket = args.has('--bucket');
  let stopBucket = process.env.E2E_STOP_AT_BUCKET?.trim().toLowerCase() || (askBucket && !selectAll ? undefined : 'completed');
  if (stopBucket && bucketOrder(stopBucket) === -1) {
    throw new Error(`E2E_STOP_AT_BUCKET must be one of: ${stopBuckets.map(({ slug }) => slug).join(', ')}.`);
  }
  let portalOptIn = false;

  let selectedPlans;
  let billingPeriod = process.env.E2E_BILLING_PERIOD;
  if (selectAll) {
    selectedPlans = selections.map((selection) => ({ ...selection }));
  } else {
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log('\nAvailable product and plan combinations:');
    selections.forEach(({ product, plan }, index) => {
      console.log(`  ${index + 1}) ${product} - ${plan}`);
    });
    console.log('\nSelect one or more combinations by number (comma-separated), or "all". Enter 0 to cancel.');

    while (selectedPlans === undefined) {
      const answer = await prompt.question('Selections: ');
      selectedPlans = parseSelection(answer);
      if (selectedPlans === undefined) {
        console.log(`Choose 1-${selections.length}, "all", or 0 to cancel. Do not repeat numbers.`);
      }
    }

    if (selectedPlans === null) {
      console.log('Workflow cancelled before account creation.');
      return;
    }

    console.log('\nSelected:');
    selectedPlans.forEach(({ product, plan }) => console.log(`  ${product} - ${plan}`));

    const billingChoices = { 1: 'Monthly', 2: 'Annually' };
    console.log('\nBilling period for all selections:');
    console.log('  1) Monthly');
    console.log('  2) Annually');
    console.log('Enter 0 to cancel.');
    billingPeriod = undefined;
    while (billingPeriod === undefined) {
      const answer = (await prompt.question('Billing period: ')).trim();
      if (answer === '0') {
        console.log('Workflow cancelled before account creation.');
        return;
      }
      billingPeriod = billingChoices[answer];
      if (billingPeriod === undefined) {
        console.log('Choose 1 (Monthly), 2 (Annually), or 0 to cancel.');
      }
    }

    if (!stopBucket) {
      console.log('\nStop at Pardot bucket (the run ends once the contact sits in this bucket):');
      stopBuckets.forEach(({ label }, index) => console.log(`  ${index + 1}) ${label}`));
      console.log('Press Enter for Completed, or 0 to cancel.');
      while (!stopBucket) {
        const answer = (await prompt.question('Stop at bucket: ')).trim();
        if (answer === '0') {
          console.log('Workflow cancelled before account creation.');
          return;
        }
        stopBucket = answer === '' ? 'completed' : stopBuckets[Number(answer) - 1]?.slug;
        if (!stopBucket) {
          console.log(`Choose 1-${stopBuckets.length}, Enter for Completed, or 0 to cancel.`);
        }
      }
      if (stopBucket === 'purchased' || stopBucket === 'cancellation') {
        const action = stopBucket === 'purchased' ? 'click Activate Now and charge the QA test card' : 'cancel the new subscription';
        const confirm = (await prompt.question(`This will ${action}. Type yes to continue: `)).trim().toLowerCase();
        if (confirm !== 'yes') {
          console.log('Workflow cancelled before account creation.');
          return;
        }
        portalOptIn = true;
      }
    }
    console.log(stopBucket === 'completed'
      ? `\nStarting the workflow with ${billingPeriod} billing.`
      : `\nStarting the workflow with ${billingPeriod} billing, stopping in the ${stopBucket} bucket.`);
  } finally {
    prompt.close();
  }
  }

  if (selectAll) {
    console.log('\nSelected all product and plan combinations:');
    selectedPlans.forEach(({ product, plan }) => console.log(`  ${product} - ${plan}`));
  }

  // Later buckets add a card (payment flags), create a password, or act in the portal.
  const order = bucketOrder(stopBucket);
  const needsPayment = order >= bucketOrder('password-pending');
  if (order >= bucketOrder('pending-activation') && !process.env.E2E_PASSWORD) {
    throw new Error('Missing required environment variable: E2E_PASSWORD.');
  }
  const portalFlags = {};
  if (stopBucket === 'purchased') {
    portalFlags.PORTAL_ALLOW_PAID_CONVERSION = portalOptIn ? 'true' : process.env.PORTAL_ALLOW_PAID_CONVERSION;
  }
  if (stopBucket === 'cancellation') {
    portalFlags.PORTAL_ALLOW_CANCELLATION = portalOptIn ? 'true' : process.env.PORTAL_ALLOW_CANCELLATION;
  }

  const playwrightCli = path.resolve(__dirname, '../node_modules/@playwright/test/cli.js');
  const child = spawn(process.execPath, [
    playwrightCli,
    'test',
    'tests/full-lifecycle.spec.ts',
    '--project=chromium',
    '--headed',
  ], {
    stdio: 'inherit',
    env: {
      ...process.env,
      E2E_SELECTED_PLAN_COMBINATIONS: JSON.stringify(selectedPlans),
      E2E_BILLING_PERIOD: billingPeriod,
      PLAYWRIGHT_MAXIMIZE: 'true',
      PLAYWRIGHT_CHROMIUM_CHANNEL: 'msedge',
      RUN_LIVE_WORKFLOW: 'true',
      E2E_STOP_AT_BUCKET: stopBucket,
      ...(needsPayment ? { QA_PAYMENT_TEST_MODE: 'true', ACCEPT_RECURRING_TERMS: 'true' } : {}),
      // Billing submits the billing details (accepting the recurring terms) and stops on Add Card.
      ...(stopBucket === 'billing' ? { ACCEPT_RECURRING_TERMS: 'true' } : {}),
      ...portalFlags,
    },
  });

  child.on('error', (error) => {
    console.error(`Unable to start the full workflow: ${error.message}`);
    process.exitCode = 1;
  });
  child.on('exit', (code, signal) => {
    process.exitCode = code ?? (signal ? 1 : 0);
  });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
