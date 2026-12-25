import { appendFileSync, copyFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import type {
  FullConfig, FullResult, Reporter, Suite, TestCase, TestResult, TestStep,
} from '@playwright/test/reporter';

/**
 * Appends every test result to a per-day log file, so failures can be traced after the
 * HTML report and test-results/ have been overwritten by a later run.
 *
 *   test-logs/test-log-YYYY-MM-DD.log           one file per local calendar day
 *   test-logs/artifacts/YYYY-MM-DD/HHmmss_<test>/ copies of a failed test's screenshots, error context and trace
 *
 * TEST_LOG_DIR overrides the folder. TEST_LOG_COPY_ARTIFACTS=false skips copying failure artifacts.
 * Everything written is passed through redact(): no OTPs, card numbers or activation links.
 */
const LOG_DIR = path.resolve(__dirname, '..', process.env.TEST_LOG_DIR ?? 'test-logs');
const COPY_ARTIFACTS = process.env.TEST_LOG_COPY_ARTIFACTS !== 'false';
const RULE = '='.repeat(100);

export default class DailyTestLogReporter implements Reporter {
  private runId = '';
  private startedAt = new Date();
  private suite?: Suite;

  onBegin(config: FullConfig, suite: Suite): void {
    this.suite = suite;
    this.startedAt = new Date();
    this.runId = `${localDate(this.startedAt)} ${localTime(this.startedAt)}`;
    const projects = [...new Set(suite.allTests().map((test) => test.parent.project()?.name ?? 'default'))];
    this.write([
      '',
      RULE,
      `RUN START  ${this.runId}`,
      `Command:   ${redact(process.argv.slice(2).join(' '))}`,
      `Tests:     ${suite.allTests().length} | Projects: ${projects.join(', ') || 'none'} | Workers: ${config.workers}`,
      `Base URL:  ${process.env.BASE_URL ?? 'https://beta.registeredemail.com'}`
        + ` | Browser channel: ${process.env.PLAYWRIGHT_CHROMIUM_CHANNEL ?? 'msedge'}`
        + ` | Live workflow: ${process.env.RUN_LIVE_WORKFLOW === 'true' ? 'yes' : 'no'}`,
      ...(process.env.E2E_SELECTED_PLAN_COMBINATIONS
        ? [`Plans:     ${process.env.E2E_SELECTED_PLAN_COMBINATIONS} | Billing: ${process.env.E2E_BILLING_PERIOD ?? 'not set'}`]
        : []),
      RULE,
    ]);
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const annotations = [...test.annotations, ...(result.annotations ?? [])];
    const find = (name: string) => annotations.find((entry) => entry.type === name)?.description;
    const finishedAt = new Date(result.startTime.getTime() + result.duration);
    const location = `${path.relative(process.cwd(), test.location.file)}:${test.location.line}`;
    const lines = [
      `[${localTime(finishedAt)}] ${result.status.toUpperCase().padEnd(11)} ${formatDuration(result.duration).padStart(8)}`
        + `  ${test.titlePath().filter(Boolean).slice(1).join(' > ')}`,
      `             ${location} | project: ${test.parent.project()?.name ?? 'default'}`
        + `${result.retry ? ` | retry ${result.retry}` : ''}`,
    ];

    const details: Array<[string, string | undefined]> = [
      ['Email', find('workflow-email')],
      ['Provider', find('email-provider')],
      ['Email delivery', find('email-delivery-ms') && `${formatDuration(Number(find('email-delivery-ms')))} (metric only)`],
      ['Outcome', find('workflow-outcome')],
      ['Pardot bucket', find('pardot-bucket')],
      ['Skip reason', result.status === 'skipped' ? find('skip') : undefined],
    ];
    for (const [label, value] of details) {
      if (value) lines.push(`             ${label}: ${redact(value)}`);
    }

    if (result.status !== 'passed' && result.status !== 'skipped') {
      const failedStep = findFailedStep(result.steps);
      if (failedStep) lines.push(`             Failed step: ${redact(failedStep)}`);
      for (const error of result.errors) {
        const at = error.location
          ? `${path.relative(process.cwd(), error.location.file)}:${error.location.line}:${error.location.column}`
          : location;
        lines.push(`             Error at ${at}:`);
        lines.push(...indent(redact(error.message ?? error.value ?? 'unknown error'), 15));
      }
      const output = result.stdout.concat(result.stderr).map((chunk) => chunk.toString()).join('').trim();
      if (output) {
        lines.push('             Test output (last 40 lines):');
        lines.push(...indent(redact(output).split('\n').slice(-40).join('\n'), 15));
      }
      const evidence = this.keepArtifacts(test, result, finishedAt);
      if (evidence.length) {
        lines.push('             Evidence:');
        lines.push(...evidence.map((item) => `               ${item}`));
      }
    }
    lines.push('');
    this.write(lines);
  }

  onEnd(result: FullResult): void {
    const endedAt = new Date();
    // Each attempt is logged above; the totals count each test once, by its final outcome.
    const all = this.suite?.allTests() ?? [];
    const ran = all.filter((test) => test.results.length);
    const count = (outcome: ReturnType<TestCase['outcome']>) => ran.filter((test) => test.outcome() === outcome).length;
    const timedOut = ran.filter((test) => test.outcome() === 'unexpected'
      && test.results[test.results.length - 1].status === 'timedOut').length;
    this.write([
      '-'.repeat(100),
      `RUN END    ${this.runId} -> ${localTime(endedAt)} | ${formatDuration(endedAt.getTime() - this.startedAt.getTime())}`
        + ` | Final status: ${result.status.toUpperCase()}`,
      `Totals:    ${count('expected')} passed, ${count('unexpected')} failed`
        + `${timedOut ? ` (${timedOut} timed out)` : ''}, ${count('flaky')} flaky, ${count('skipped')} skipped`
        + `${ran.length < all.length ? `, ${all.length - ran.length} not run` : ''}`,
      RULE,
      '',
    ], this.startedAt);
  }

  printsToStdio(): boolean {
    return false;
  }

  /** Copies a failed test's files out of test-results/, which the next run wipes. */
  private keepArtifacts(test: TestCase, result: TestResult, finishedAt: Date): string[] {
    const files = result.attachments.filter((attachment) => attachment.path && existsSync(attachment.path));
    if (!files.length) return [];
    if (!COPY_ARTIFACTS) {
      return files.map(({ name, path: file }) => `${name}: ${path.relative(process.cwd(), file!)} (overwritten by the next run)`);
    }
    const slug = test.title.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
    const folder = path.join(
      LOG_DIR, 'artifacts', localDate(finishedAt),
      `${localTime(finishedAt).replaceAll(':', '')}_${slug}${result.retry ? `_retry${result.retry}` : ''}`,
    );
    const kept: string[] = [];
    try {
      mkdirSync(folder, { recursive: true });
      for (const { name, path: file } of files) {
        const target = path.join(folder, path.basename(file!));
        copyFileSync(file!, target);
        kept.push(`${name}: ${path.relative(process.cwd(), target)}`);
      }
    } catch (error) {
      kept.push(`Could not copy artifacts (${(error as Error).message}); originals in test-results/ until the next run.`);
    }
    return kept;
  }

  /** Appends to the log for the given day (default: today). A failed write never fails the run. */
  private write(lines: string[], day = new Date()): void {
    try {
      mkdirSync(LOG_DIR, { recursive: true });
      appendFileSync(path.join(LOG_DIR, `test-log-${localDate(day)}.log`), `${lines.join('\n')}\n`);
    } catch (error) {
      console.warn(`Could not write the daily test log in ${LOG_DIR}: ${(error as Error).message}`);
    }
  }
}

/** Title path of the innermost step that failed, e.g. "Add card > Submit the card form". */
function findFailedStep(steps: TestStep[], trail: string[] = []): string | undefined {
  for (const step of steps) {
    if (!step.error || step.category === 'hook' || step.category === 'fixture') continue;
    const here = step.category === 'test.step' ? [...trail, step.title] : trail;
    return findFailedStep(step.steps, here) ?? (here.length ? here.join(' > ') : undefined);
  }
  return undefined;
}

/** Keeps sensitive data out of the log: card numbers, OTP codes and activation/tokenised links. */
export function redact(text: string): string {
  const activationHost = (process.env.ACTIVATION_ALLOWED_HOST ?? 'trial.qa.rpost.net').replaceAll('.', '\\.');
  return text
    .replace(/\x1b\[[0-9;]*m/g, '')
    // Card numbers (13-19 digits, optionally grouped): keep only the last 4.
    .replace(/\b(?:\d[ -]?){9,15}(\d{4})\b/g, (match, last4: string) =>
      match.replace(/\D/g, '').length >= 13 ? `**** ${last4}` : match)
    // CVV / OTP / verification codes next to their label.
    .replace(/\b(cvv|cvc|security code|otp|one[- ]time (?:pass)?code|verification code|passcode)([^\d\n]{1,20})\d{3,8}\b/gi, '$1$2[redacted]')
    // Activation links and any link carrying a token-like query string.
    .replace(new RegExp(`https?://${activationHost}[^\\s'"<>)]*`, 'gi'), `https://${activationHost.replaceAll('\\', '')}/[activation link redacted]`)
    .replace(/(https?:\/\/[^\s'"<>?)]+)\?[^\s'"<>)]*(?:token|code|key|otp|activation|auth)=[^\s'"<>)]*/gi, '$1?[query redacted]');
}

function indent(text: string, spaces: number): string[] {
  return text.split('\n').map((line) => `${' '.repeat(spaces)}${line.trimEnd()}`);
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function localDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function localTime(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function formatDuration(milliseconds: number): string {
  if (milliseconds < 1_000) return `${milliseconds} ms`;
  if (milliseconds < 60_000) return `${(milliseconds / 1_000).toFixed(1)} s`;
  return `${Math.floor(milliseconds / 60_000)}m ${Math.round((milliseconds % 60_000) / 1_000)}s`;
}
