import { expect, type Locator, type Page } from '@playwright/test';
import { fillOtpInputs } from '../utils/otp';

export class EmailVerificationPage {
  readonly heading: Locator;
  readonly codeInputs: Locator;
  readonly continueButton: Locator;

  constructor(private readonly page: Page) {
    this.heading = page.getByRole('heading', { name: 'Verify your email' });
    this.codeInputs = page.getByRole('textbox');
    this.continueButton = page.getByRole('button', { name: 'Continue' });
  }

  async expectVisible(): Promise<void> {
    await expect(this.heading).toBeVisible({ timeout: 90_000 });
    await expect(this.codeInputs).toHaveCount(4);
    for (let index = 0; index < 4; index += 1) {
      await expect(this.codeInputs.nth(index)).toHaveAttribute('inputmode', 'numeric');
      await expect(this.codeInputs.nth(index)).toHaveAttribute('maxlength', '1');
    }
  }

  async enterCode(code: string): Promise<void> {
    await fillOtpInputs(this.codeInputs, code);
  }

  async continue(): Promise<void> {
    await this.continueButton.click();
  }
}
