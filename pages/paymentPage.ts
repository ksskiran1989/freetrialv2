import { expect, type FrameLocator, type Locator, type Page } from '@playwright/test';

export interface CardDetails {
  cardNumber: string;
  expirationMonth: string;
  expirationYear: string;
  cvv: string;
  cardholderName: string;
}

export class PaymentPage {
  private readonly page: Page;
  readonly cardFrame: FrameLocator;
  readonly cardNumber: Locator;
  readonly expirationMonth: Locator;
  readonly expirationYear: Locator;
  readonly cvv: Locator;
  readonly cardholderName: Locator;
  readonly cardAlert: Locator;
  readonly addCardButton: Locator;
  readonly startUsingButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.cardFrame = page.frameLocator('iframe').first();
    this.cardNumber = this.cardFrame.getByRole('textbox', { name: 'Card Number *' });
    this.expirationMonth = this.cardFrame.getByRole('combobox', { name: 'Expiration Date * Expiration Date Month' });
    this.expirationYear = this.cardFrame.getByRole('combobox', { name: 'Expiration Date (YYYY) Year' });
    this.cvv = this.cardFrame.getByRole('textbox', { name: 'CVV *' });
    this.cardholderName = this.cardFrame.getByRole('textbox', { name: 'Cardholder Name *' });
    this.cardAlert = this.cardFrame.getByRole('alert');
    this.addCardButton = this.cardFrame.getByRole('button', { name: 'Add Card' });
    this.startUsingButton = page.getByRole('button', { name: 'Start Using' });
  }

  async expectVisible(): Promise<void> {
    try {
      await expect(this.cardNumber).toBeVisible({ timeout: 90_000 });
      await expect(this.addCardButton).toBeVisible();
    } catch (error) {
      const iframes = await this.page.locator('iframe').evaluateAll((elements) =>
        elements.map((element) => ({
          src: element.getAttribute('src') ?? '',
          title: element.getAttribute('title') ?? '',
          dataToken: element.getAttribute('data-token') ?? '',
        })),
      );
      await this.page.reload({ waitUntil: 'domcontentloaded' });
      await expect(this.cardNumber).toBeVisible({ timeout: 90_000 });
      await expect(this.addCardButton).toBeVisible();

      if (await this.cardNumber.isVisible()) {
        return;
      }
      throw new Error(`Payment iframe did not become ready after reload. Iframes: ${JSON.stringify(iframes)}`, { cause: error });
    }
  }

  async fillCard(details: CardDetails): Promise<void> {
    await this.cardNumber.fill(details.cardNumber);
    await this.expirationMonth.selectOption(details.expirationMonth);
    await this.expirationYear.selectOption(details.expirationYear);
    await this.cvv.fill(details.cvv);
    await this.cardholderName.fill(details.cardholderName);
  }

  async submitCard(): Promise<void> {
    await this.addCardButton.click();
  }

  async startUsing(): Promise<void> {
    await this.startUsingButton.click();
  }
}
