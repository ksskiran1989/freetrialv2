import { expect, type Locator, type Page } from '@playwright/test';

export class EmailCapturePage {
  readonly emailInput: Locator;
  readonly startTrialButton: Locator;

  constructor(private readonly page: Page) {
    this.emailInput = page.getByRole('textbox', { name: 'Enter your email *' });
    this.startTrialButton = page.getByRole('button', { name: 'Start My 30-Day Free Trial' });
  }

  async goto(): Promise<void> {
    await this.page.goto('/free-trial-v2');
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

  async detectExistingAccountAfterSubmit(): Promise<'new-account' | 'existing-account'> {
    const existingAccountMessage = this.page.getByText(
      /already (?:registered|exists)|account already exists|already have an account/i,
    ).first();
    const loginPasswordField = this.page.getByRole('textbox', { name: /password/i });
    const verificationHeading = this.page.getByRole('heading', { name: /Verify your email/i });
    let outcome: 'new-account' | 'existing-account' | undefined;

    await expect.poll(
      async () => {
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
    ).toBe(true);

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
