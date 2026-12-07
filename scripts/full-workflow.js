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
  if (!process.env.E2E_PASSWORD) {
    throw new Error('Missing required environment variable: E2E_PASSWORD.');
  }
  if (process.env.E2E_BILLING_PERIOD !== 'Monthly' && process.env.E2E_BILLING_PERIOD !== 'Annually') {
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

  let selectedPlans;
  if (selectAll) {
    selectedPlans = selections.map((selection) => ({ ...selection }));
  } else {
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log('\nAvailable product and plan combinations:');
    selections.forEach(({ product, plan }, index) => {
      console.log(`  ${index + 1}) ${product} - ${plan}`);
    });
    console.log('\nBilling period choices: Monthly or Annually');
    console.log(`Configured period: ${process.env.E2E_BILLING_PERIOD} (E2E_BILLING_PERIOD)`);
    console.log('Select one or more combinations by number (comma-separated), or "all". Enter 0 to cancel.');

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
    const confirmation = await prompt.question(
      `Use ${process.env.E2E_BILLING_PERIOD} billing for all selections and continue? [y/N]: `,
    );
    if (!/^y(?:es)?$/i.test(confirmation.trim())) {
      console.log('Workflow cancelled before account creation.');
      return;
    }
  } finally {
    prompt.close();
  }
  }

  if (selectAll) {
    console.log('\nSelected all product and plan combinations:');
    selectedPlans.forEach(({ product, plan }) => console.log(`  ${product} - ${plan}`));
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
      PLAYWRIGHT_MAXIMIZE: 'true',
      PLAYWRIGHT_CHROMIUM_CHANNEL: 'msedge',
      RUN_LIVE_WORKFLOW: 'true',
      QA_PAYMENT_TEST_MODE: 'true',
      ACCEPT_RECURRING_TERMS: 'true',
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
