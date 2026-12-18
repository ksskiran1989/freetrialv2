import { expect, type Locator, type Page } from '@playwright/test';

/** Email-capture start page. SIGNUP_URL must be a full https URL; unset means /free-trial-v2 on BASE_URL. */
export function signupUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.SIGNUP_URL?.trim();
  if (!raw) {
    return '/free-trial-v2';
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`SIGNUP_URL must be a full https URL, e.g. https://rpost.com/new/free-trial. Got "${raw}".`);
  }
  if (url.protocol !== 'https:') {
    throw new Error(`SIGNUP_URL must use https. Got "${raw}".`);
  }
  return url.toString();
}

export type SignupRoute = 'new-account' | 'existing-account' | 'resume-billing' | 'resume-payment' | 'resume-password';

export class EmailCapturePage {
  readonly emailInput: Locator;
  readonly startTrialButton: Locator;

  constructor(private readonly page: Page) {
    this.emailInput = page.getByRole('textbox', { name: 'Enter your email *' });
    this.startTrialButton = page.getByRole('button', { name: 'Start My 30-Day Free Trial' });
  }

  /**
   * Opens the email-capture start page: SIGNUP_URL when set (a full https URL, e.g.
   * https://rpost.com/new/free-trial), otherwise /free-trial-v2 on BASE_URL (the QA host).
   */
  async goto(): Promise<void> {
    await this.page.goto(signupUrl());
  }

  async expectVisible(): Promise<void> {
    await expect(this.emailInput).toBeVisible();
    await expect(this.startTrialButton).toBeVisible();
  }

  async fillEmail(email: string): Promise<void> {
    await this.emailInput.fill(email);
  }

  async submit(): Promise<void> {
    await this.startTrialButton.click();
    await this.page.waitForLoadState('domcontentloaded');
  }

  /**
   * Where the app sends an email after submit:
   * - new-account: OTP verification page.
   * - existing-account: login route or an "already registered" message.
   * - resume-billing: a signup with plans saved but billing details not submitted is resumed on
   *   the Billing details page, without an OTP.
   * - resume-payment: a signup that stopped before a card was saved is resumed directly on the
   *   payment (Add Card) page with its earlier plan and billing details, without an OTP.
   * - resume-password: a signup that saved a card but never created a password is resumed on the
   *   password page, without an OTP.
   */
  async detectExistingAccountAfterSubmit(): Promise<SignupRoute> {
    const existingAccountMessage = this.page.getByText(
      /already (?:registered|exists)|account already exists|already have an account/i,
    ).first();
    const loginPasswordField = this.page.getByRole('textbox', { name: /password/i });
    const verificationHeading = this.page.getByRole('heading', { name: /Verify your email/i });
    let outcome: SignupRoute | undefined;
    let lastPath = '';

    await expect.poll(
      async () => {
        lastPath = new URL(this.page.url()).pathname;
        // Checked before the login-password field below, which also matches this page's two password fields.
        if (/\/free-trial\/password(?:[/?#]|$)/i.test(this.page.url())) {
          outcome = 'resume-password';
          return true;
        }
        if (/\/free-trial\/addCard(?:[/?#]|$)/i.test(this.page.url())) {
          outcome = 'resume-payment';
          return true;
        }
        if (/\/free-trial\/billing(?:[/?#]|$)/i.test(this.page.url())) {
          outcome = 'resume-billing';
          return true;
        }
        if (
          /\/login(?:[/?#]|$)/i.test(this.page.url())
          || await existingAccountMessage.isVisible()
          || await loginPasswordField.isVisible()
        ) {
          outcome = 'existing-account';
          return true;
        }
        if (await verificationHeading.isVisible()) {
          outcome = 'new-account';
          return true;
        }
        return false;
      },
      { timeout: 90_000, intervals: [250, 500, 1_000] },
    ).toBe(true).catch((error: Error) => {
      throw new Error(
        `Email submit did not reach OTP verification, an existing-account route, or a resumed billing, payment or password page (last path: ${lastPath}). ${error.message}`,
      );
    });

    if (!outcome) {
      throw new Error('Email submission did not resolve to signup verification or an existing-account route.');
    }
    return outcome;
  }

  async returnToMainPage(): Promise<void> {
    await this.goto();
  }

  async nativeValidity(): Promise<{ valid: boolean; valueMissing: boolean; typeMismatch: boolean }> {
    return this.emailInput.evaluate((input: HTMLInputElement) => ({
      valid: input.validity.valid,
      valueMissing: input.validity.valueMissing,
      typeMismatch: input.validity.typeMismatch,
    }));
  }
}
