# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: full-lifecycle.spec.ts >> Full workflow: signup, activation, sign-in, and Billing verification
- Location: tests\full-lifecycle.spec.ts:128:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: locator('iframe').first().contentFrame().getByRole('textbox', { name: 'Card Number *' })
Expected: visible
Timeout: 90000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" locator('iframe').first().contentFrame().getByRole('textbox', { name: 'Card Number *' }) with timeout 90000ms
  - waiting for locator('iframe').first().contentFrame().getByRole('textbox', { name: 'Card Number *' })
    2 × waiting for "https://trial.qa.rpost.net/free-trial/addCard" navigation to finish...
      - navigated to "https://trial.qa.rpost.net/free-trial/addCard"

```

```yaml
- banner:
  - img "RPost"
- button "← Back"
- img "Billing"
- text: Billing
- img "Billing"
- text: Payment
- iframe
- img "Email Lock"
- text: anaya@setumail.com
- paragraph: Your 30-day free trial is almost ready!
- paragraph: Your first 30 days are on us. You will not be charged during the trial.
- text: Your Selection ( 3 Products )
- button "Edit products"
- img
- text: RMail Personal 1 License $12/ month
- button
- img
- text: RSign Business 1 License $35/ month
- button
- img
- text: RDocs Business 1 License $35/ month
- button
- text: Total $82/ month
- heading "Billing starts after 30 days." [level=3]
- button "Monthly billing" [disabled]
- paragraph: Fee applies if you cancel after 30 days.
- img "Secure"
- text: Secure and encrypted Your data is always protected
- button "Start Using" [disabled]:
  - text: Start Using
  - img
- paragraph:
  - text: By continuing, you agree to our
  - link "Terms of Service":
    - /url: https://rpost.com/legal-notices/terms-and-conditions
  - text: and acknowledge the
  - link "Privacy Policy.":
    - /url: https://rpost.com/legal-notices/privacy-notice
- text: Billing info saved already. Navigating to Add Card page.
```

# Test source

```ts
  1  | import { expect, type FrameLocator, type Locator, type Page } from '@playwright/test';
  2  | 
  3  | export interface CardDetails {
  4  |   cardNumber: string;
  5  |   expirationMonth: string;
  6  |   expirationYear: string;
  7  |   cvv: string;
  8  |   cardholderName: string;
  9  | }
  10 | 
  11 | export class PaymentPage {
  12 |   readonly cardFrame: FrameLocator;
  13 |   readonly cardNumber: Locator;
  14 |   readonly expirationMonth: Locator;
  15 |   readonly expirationYear: Locator;
  16 |   readonly cvv: Locator;
  17 |   readonly cardholderName: Locator;
  18 |   readonly cardAlert: Locator;
  19 |   readonly addCardButton: Locator;
  20 |   readonly startUsingButton: Locator;
  21 | 
  22 |   constructor(page: Page) {
  23 |     this.cardFrame = page.frameLocator('iframe').first();
  24 |     this.cardNumber = this.cardFrame.getByRole('textbox', { name: 'Card Number *' });
  25 |     this.expirationMonth = this.cardFrame.getByRole('combobox', { name: 'Expiration Date * Expiration Date Month' });
  26 |     this.expirationYear = this.cardFrame.getByRole('combobox', { name: 'Expiration Date (YYYY) Year' });
  27 |     this.cvv = this.cardFrame.getByRole('textbox', { name: 'CVV *' });
  28 |     this.cardholderName = this.cardFrame.getByRole('textbox', { name: 'Cardholder Name *' });
  29 |     this.cardAlert = this.cardFrame.getByRole('alert');
  30 |     this.addCardButton = this.cardFrame.getByRole('button', { name: 'Add Card' });
  31 |     this.startUsingButton = page.getByRole('button', { name: 'Start Using' });
  32 |   }
  33 | 
  34 |   async expectVisible(): Promise<void> {
> 35 |     await expect(this.cardNumber).toBeVisible({ timeout: 90_000 });
     |                                   ^ Error: expect(locator).toBeVisible() failed
  36 |     await expect(this.addCardButton).toBeVisible();
  37 |   }
  38 | 
  39 |   async fillCard(details: CardDetails): Promise<void> {
  40 |     await this.cardNumber.fill(details.cardNumber);
  41 |     await this.expirationMonth.selectOption(details.expirationMonth);
  42 |     await this.expirationYear.selectOption(details.expirationYear);
  43 |     await this.cvv.fill(details.cvv);
  44 |     await this.cardholderName.fill(details.cardholderName);
  45 |   }
  46 | 
  47 |   async submitCard(): Promise<void> {
  48 |     await this.addCardButton.click();
  49 |   }
  50 | 
  51 |   async startUsing(): Promise<void> {
  52 |     await this.startUsingButton.click();
  53 |   }
  54 | }
  55 | 
```