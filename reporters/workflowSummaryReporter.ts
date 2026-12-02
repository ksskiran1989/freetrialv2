import type { FullConfig, FullResult, Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter';

export default class WorkflowSummaryReporter implements Reporter {
  private suite?: Suite;
  private startedAt = 0;

  onBegin(_config: FullConfig, suite: Suite): void {
    this.suite = suite;
    this.startedAt = Date.now();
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
