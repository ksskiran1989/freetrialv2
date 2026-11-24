const { spawn } = require('node:child_process');
const path = require('node:path');
const readline = require('node:readline');

const scenarios = new Map([
  ['1', { label: 'Read-only dashboard checks', grep: '@dashboard-readonly' }],
  ['2', { label: 'Activate Now (may charge the saved QA card)', grep: '@dashboard-activate' }],
  ['3', { label: 'Cancel subscription', grep: '@dashboard-cancel' }],
  ['4', { label: 'Login to existing account and verify dashboard/Billing', grep: '@dashboard-login' }],
]);

const prompt = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

let hadFailure = false;

function chooseScenario() {
  console.log('\nChoose one dashboard scenario:');
  console.log('  1) Read-only dashboard checks');
  console.log('  2) Activate Now (may charge the saved QA card)');
  console.log('  3) Cancel subscription');
  console.log('  4) Login to existing account and verify dashboard/Billing');
  console.log('  0) Exit');

  prompt.question('Scenario: ', (answer) => {
    const choice = answer.trim();
    if (choice === '0') {
      prompt.close();
      process.exitCode = hadFailure ? 1 : 0;
      return;
    }

    const scenario = scenarios.get(choice);
    if (!scenario) {
      console.log('Enter 0, 1, 2, 3, or 4.');
      chooseScenario();
      return;
    }

    console.log(`Running: ${scenario.label}`);
    const playwrightCli = path.resolve(__dirname, '../node_modules/@playwright/test/cli.js');
    const child = spawn(process.execPath, [
      playwrightCli,
      'test',
      'tests/dashboard.spec.ts',
      '--project=chromium',
      '--headed',
      '--grep',
      scenario.grep,
    ], { stdio: 'inherit', env: process.env });
    let finished = false;

    child.on('error', (error) => {
      if (finished) return;
      finished = true;
      console.error(`Unable to start dashboard test: ${error.message}`);
      hadFailure = true;
      chooseScenario();
    });
    child.on('exit', (code, signal) => {
      if (finished) return;
      finished = true;
      if (code !== 0 || signal) {
        hadFailure = true;
        console.log('Scenario failed.');
      } else {
        console.log('Scenario completed.');
      }
      chooseScenario();
    });
  });
}

chooseScenario();
