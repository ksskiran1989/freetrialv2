# Claude instructions: Playwright + TypeScript project

## Project
- Test framework: Playwright Test (@playwright/test) with TypeScript.
- Tests live in `tests/` and are named `<feature>.spec.ts`.
- Run tests: `npx playwright test`, one file: `npx playwright test tests/<file>.spec.ts`
- Report: `npx playwright show-report`

## Writing tests
- Import from '@playwright/test': `import { test, expect } from '@playwright/test';`
- Locator priority: `getByRole` -> `getByLabel` / `getByPlaceholder` -> `getByText` -> `getByTestId`. Avoid long CSS chains, XPath and nth-child.
- Use web-first assertions: `await expect(locator).toBeVisible()`, `toHaveText()`, `toHaveURL()`.
- Assert exact expected values from the test case (e.g. `toHaveText('1')`, not a loose contains).
- Wrap each test-case step in `test.step('<step>', async () => { ... })`.
- One test = one scenario; tests must not depend on each other.

## Never
- Never use `page.waitForTimeout()` or fixed sleeps.
- Never use `force: true`, `test.skip`, `test.only` or retries to hide a failure.
- Never weaken or delete an assertion to make a test pass.
- Never put passwords or tokens in code; use environment variables.

## When a test fails
- Read the error first and explain the root cause in one or two sentences.
- Fix the test code, not the expected result. If the app seems wrong, say so instead of changing the test.

## After every change
- Run the changed test and report: what changed, the result (pass/fail), and anything you assumed.