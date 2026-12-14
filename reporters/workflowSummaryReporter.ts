import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { FullConfig, FullResult, Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter';

const ACCOUNTS_FILE = path.resolve(__dirname, '..', 'created-accounts.csv');
const ACCOUNTS_HEADER = 'recorded_at,email,status,outcome,plans,billing_period,test,pardot_bucket,bucket_entered_at';

/** Older files lack the Pardot bucket columns: extend the header line once so new rows line up. */
function upgradeHeader(): void {
  const content = readFileSync(ACCOUNTS_FILE, 'utf8');
  const newline = content.indexOf('\n');
  const header = (newline === -1 ? content : content.slice(0, newline)).replace(/\r$/, '');
  if (header.startsWith('recorded_at,') && !header.includes('pardot_bucket')) {
    writeFileSync(ACCOUNTS_FILE, ACCOUNTS_HEADER + (newline === -1 ? '\n' : content.slice(content.indexOf('\n'))));
  }
}

function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

function parsePlans(raw: string | undefined): string {
  if (!raw) return '';
  try {
    const parsed = JSON.parse(raw) as Array<{ product: string; plan: string }>;
    return parsed.map(({ product, plan }) => `${product} ${plan}`).join('; ');
  } catch {
    return '';
  }
}

export default class WorkflowSummaryReporter implements Reporter {
  private suite?: Suite;
  private startedAt = 0;

  onBegin(_config: FullConfig, suite: Suite): void {
    this.suite = suite;
    this.startedAt = Date.now();
  }

  /** Appends one row per signup email to created-accounts.csv as soon as each test finishes. */
  onTestEnd(test: TestCase, result: TestResult): void {
    const annotations = [...test.annotations, ...(result.annotations ?? [])];
    const find = (name: string) => annotations.find((entry) => entry.type === name)?.description;
    const email = find('workflow-email');
    if (!email || result.status === 'skipped') {
      return;
    }
    const outcome = find('workflow-outcome') ?? '';
    const status = outcome.startsWith('Existing account') ? 'EXISTING ACCOUNT' : result.status.toUpperCase();
    const plans = parsePlans(process.env.E2E_SELECTED_PLAN_COMBINATIONS);
    const row = [
      new Date().toISOString(), email, status, outcome, plans, process.env.E2E_BILLING_PERIOD ?? '', test.title,
      find('pardot-bucket') ?? '', find('pardot-bucket-entered-at') ?? '',
    ];
    const line = `${row.map(csvCell).join(',')}\n`;
    try {
      if (!existsSync(ACCOUNTS_FILE)) {
        appendFileSync(ACCOUNTS_FILE, `${ACCOUNTS_HEADER}\n`);
      } else {
        upgradeHeader();
      }
      appendFileSync(ACCOUNTS_FILE, line);
    } catch (error) {
      // e.g. EBUSY when the CSV is open in Excel: keep the row in a side file and print it so it is never lost.
      const fallback = ACCOUNTS_FILE.replace(/\.csv$/, '.pending.csv');
      try {
        appendFileSync(fallback, line);
      } catch {
        // ignore; the row is printed below
      }
      console.warn(`Could not write ${path.basename(ACCOUNTS_FILE)} (${(error as Error).message}). Row saved to ${path.basename(fallback)}: ${line.trim()}`);
    }
  }

  onEnd(result: FullResult): void {
    const tests = this.suite?.allTests() ?? [];
    const outcomes = tests.map((test) => ({ test, result: test.results[test.results.length - 1] }));
    const passed = outcomes.filter(({ result: testResult }) => testResult?.status === 'passed').length;
    const failed = outcomes.filter(({ result: testResult }) =>
      testResult && !['passed', 'skipped'].includes(testResult.status),
    ).length;
    const skipped = outcomes.filter(({ result: testResult }) => testResult?.status === 'skipped').length;

    console.log('\n========== QA RUN SUMMARY ==========');
    console.log(`Run time: ${formatDuration(Date.now() - this.startedAt)} | Final status: ${result.status.toUpperCase()}`);
    console.log(`Tests: ${passed} passed, ${failed} failed, ${skipped} skipped`);

    for (const { test, result: testResult } of outcomes) {
      if (!testResult) {
        continue;
      }
      const email = annotation(test, 'workflow-email') ?? 'not recorded';
      const provider = annotation(test, 'email-provider');
      const delivery = annotation(test, 'email-delivery-ms');
      const workflowOutcome = annotation(test, 'workflow-outcome');
      const testName = `${test.title} (${test.parent?.project()?.name ?? 'default'})`;
      const duration = formatDuration(testResult.duration);
      const status = workflowOutcome?.startsWith('Existing account')
        ? 'EXISTING ACCOUNT'
        : testResult.status.toUpperCase();
      const failureLocation = testResult.status !== 'passed' && testResult.status !== 'skipped'
        ? formatLocation(testResult.errors[0]?.location, test)
        : undefined;

      console.log(
        `\n${status} | ${duration} | Email: ${email}${provider ? ` | Provider: ${provider}` : ''}`
        + `${failureLocation ? ` | Failure at: ${failureLocation}` : ''}`,
      );
      if (workflowOutcome) {
        console.log(`Outcome: ${workflowOutcome}`);
      }
      const pardotBucket = annotation(test, 'pardot-bucket');
      if (pardotBucket) {
        console.log(`Pardot bucket: ${pardotBucket}`);
      }
      if (delivery) {
        console.log(`Email delivery: ${formatDuration(Number(delivery))} (metric only; no pass/fail threshold)`);
      }
      console.log(`Test: ${testName}`);

      if (testResult.status !== 'passed' && testResult.status !== 'skipped') {
        for (const error of testResult.errors) {
          console.log(`Failure location: ${formatLocation(error.location, test)}`);
          if (error.message) {
            console.log(`Failure: ${error.message}`);
          }
          if (error.stack) {
            console.log(`Stack:\n${error.stack}`);
          }
        }
        const evidence = testResult.attachments.filter(({ path }) => path);
        if (evidence.length) {
          console.log('Supporting evidence:');
          for (const attachment of evidence) {
            console.log(`  ${attachment.name} (${attachment.contentType}): ${attachment.path}`);
          }
        }
      }
    }
    console.log('====================================\n');
  }
}

function annotation(test: TestCase, name: string): string | undefined {
  return test.annotations.find((entry) => entry.type === name)?.description;
}

function formatLocation(location: TestResult['errors'][number]['location'], test: TestCase): string {
  if (location) {
    return `${location.file}:${location.line}:${location.column}`;
  }
  return `${test.location.file}:${test.location.line}:${test.location.column}`;
}

function formatDuration(milliseconds: number): string {
  if (milliseconds < 1_000) {
    return `${milliseconds} ms`;
  }
  return `${(milliseconds / 1_000).toFixed(1)} s`;
}
