# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: full-lifecycle.spec.ts >> Full workflow: signup, activation, sign-in, and Billing verification
- Location: tests\full-lifecycle.spec.ts:100:1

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

```

```yaml
- banner:
  - img "RPost"
- button "← Back"
- img "Billing"
- text: Billing
- img "Billing"
- text: Payment
- img "Email Lock"
- text: kiran1212080939@setumail.com
- paragraph: Your 30-day free trial is almost ready!
- paragraph: Your first 30 days are on us. You will not be charged during the trial.
- text: Your Selection ( 1 Product )
- button "Edit products"
- img
- text: RSign Standard 1 License $180/ year Total $180/ year You save $120 (40%)
- heading "Billing starts after 30 days." [level=3]
- button "Annual billing Save up to 42%" [disabled]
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
  12 |   private readonly page: Page;
  13 |   readonly cardFrame: FrameLocator;
  14 |   readonly cardNumber: Locator;
  15 |   readonly expirationMonth: Locator;
  16 |   readonly expirationYear: Locator;
  17 |   readonly cvv: Locator;
  18 |   readonly cardholderName: Locator;
  19 |   readonly cardAlert: Locator;
  20 |   readonly addCardButton: Locator;
  21 |   readonly startUsingButton: Locator;
  22 | 
  23 |   constructor(page: Page) {
  24 |     this.page = page;
  25 |     this.cardFrame = page.frameLocator('iframe').first();
  26 |     this.cardNumber = this.cardFrame.getByRole('textbox', { name: 'Card Number *' });
  27 |     this.expirationMonth = this.cardFrame.getByRole('combobox', { name: 'Expiration Date * Expiration Date Month' });
  28 |     this.expirationYear = this.cardFrame.getByRole('combobox', { name: 'Expiration Date (YYYY) Year' });
  29 |     this.cvv = this.cardFrame.getByRole('textbox', { name: 'CVV *' });
  30 |     this.cardholderName = this.cardFrame.getByRole('textbox', { name: 'Cardholder Name *' });
  31 |     this.cardAlert = this.cardFrame.getByRole('alert');
  32 |     this.addCardButton = this.cardFrame.getByRole('button', { name: 'Add Card' });
  33 |     this.startUsingButton = page.getByRole('button', { name: 'Start Using' });
  34 |   }
  35 | 
  36 |   async expectVisible(): Promise<void> {
  37 |     try {
  38 |       await expect(this.cardNumber).toBeVisible({ timeout: 90_000 });
  39 |       await expect(this.addCardButton).toBeVisible();
  40 |     } catch (error) {
  41 |       const iframes = await this.page.locator('iframe').evaluateAll((elements) =>
  42 |         elements.map((element) => ({
  43 |           src: element.getAttribute('src') ?? '',
  44 |           title: element.getAttribute('title') ?? '',
  45 |           dataToken: element.getAttribute('data-token') ?? '',
  46 |         })),
  47 |       );
  48 |       await this.page.reload({ waitUntil: 'domcontentloaded' });
> 49 |       await expect(this.cardNumber).toBeVisible({ timeout: 90_000 });
     |                                     ^ Error: expect(locator).toBeVisible() failed
  50 |       await expect(this.addCardButton).toBeVisible();
  51 | 
  52 |       if (await this.cardNumber.isVisible()) {
  53 |         return;
  54 |       }
  55 |       throw new Error(`Payment iframe did not become ready after reload. Iframes: ${JSON.stringify(iframes)}`, { cause: error });
  56 |     }
  57 |   }
  58 | 
  59 |   async fillCard(details: CardDetails): Promise<void> {
  60 |     await this.cardNumber.fill(details.cardNumber);
  61 |     await this.expirationMonth.selectOption(details.expirationMonth);
  62 |     await this.expirationYear.selectOption(details.expirationYear);
  63 |     await this.cvv.fill(details.cvv);
  64 |     await this.cardholderName.fill(details.cardholderName);
  65 |   }
  66 | 
  67 |   async submitCard(): Promise<void> {
  68 |     await this.addCardButton.click();
  69 |   }
  70 | 
  71 |   async startUsing(): Promise<void> {
  72 |     await this.startUsingButton.click();
  73 |   }
  74 | }
  75 | 
```