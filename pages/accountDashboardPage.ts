import { expect, type Locator, type Page } from '@playwright/test';

export class AccountDashboardPage {
  readonly passwordInput: Locator;
  readonly confirmPasswordInput: Locator;
  readonly createPasswordButton: Locator;
  readonly activationHeading: Locator;
  readonly resendActivationButton: Locator;

  constructor(private readonly page: Page) {
    this.passwordInput = page.getByRole('textbox', { name: 'Password', exact: true });
    this.confirmPasswordInput = page.getByRole('textbox', { name: 'Confirm password', exact: true });
    this.createPasswordButton = page.getByRole('button', { name: 'Create Password and Continue' });
    this.activationHeading = page.getByRole('heading', { name: 'Check your email to activate your account' });
    this.resendActivationButton = page.getByRole('button', { name: 'Resend Activation link' });
  }

  async createPassword(password: string): Promise<void> {
    this.assertPasswordMeetsObservedRules(password);
    await this.passwordInput.fill(password);
    await this.confirmPasswordInput.fill(password);
    await this.createPasswordButton.click();
  }

  async expectActivationPending(): Promise<void> {
    await expect(this.activationHeading).toBeVisible({ timeout: 60_000 });
  }

  async expectDashboardStatus(statusText: string): Promise<void> {
    await expect(this.page.getByText(statusText, { exact: true })).toBeVisible();
  }

  private assertPasswordMeetsObservedRules(password: string): void {
    const valid = password.length >= 8
      && /[A-Z]/.test(password)
      && /[a-z]/.test(password)
      && /\d/.test(password)
      && /[^A-Za-z0-9]/.test(password);

    if (!valid) {
      throw new Error('Password does not meet the requirements displayed by the application.');
    }
  }
}
