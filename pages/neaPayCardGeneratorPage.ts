import { type BrowserContext, type Page } from '@playwright/test';
import type { CardDetails } from './paymentPage';

export const NEAPAY_CARD_GENERATOR_URL =
  'https://neapay.com/online-tools/credit-card-number-generator-validator.html';

/**
 * Card brands used for signups, by their NEAPay `#binSelect` option values. American Express is not
 * used: NEAPay's Amex option returns 16-digit numbers (real Amex numbers have 15).
 */
export const CARD_BRANDS = ['Visa', 'MasterCard'] as const;
export type CardBrand = (typeof CARD_BRANDS)[number];
const RANDOM_CARD_BRANDS: readonly CardBrand[] = CARD_BRANDS;

/**
 * Brand for the next card: `E2E_CARD_BRAND` when set (Visa or MasterCard), otherwise one of them at random.
 */
export function chooseCardBrand(env: NodeJS.ProcessEnv = process.env, random = Math.random): CardBrand {
  const requested = env.E2E_CARD_BRAND?.trim();
  if (requested) {
    const brand = CARD_BRANDS.find((value) => value.toLowerCase() === requested.toLowerCase());
    if (!brand) {
      throw new Error(`E2E_CARD_BRAND must be one of: ${CARD_BRANDS.join(', ')}. Got "${requested}".`);
    }
    return brand;
  }
  return RANDOM_CARD_BRANDS[Math.floor(random() * RANDOM_CARD_BRANDS.length)];
}

export interface GeneratedTestCard extends CardDetails {
  brand: string;
}

export function parseGeneratedCard(frontLines: readonly string[], cvvText: string, brand: string): GeneratedTestCard {
  const [panText = '', expiryText = '', nameText = ''] = frontLines;
  const cardNumber = panText.replace(/\D/g, '');
  const expiryMatch = expiryText.trim().match(/^(\d{2})\/(\d{2})$/);
  const cvv = cvvText.replace(/\D/g, '');
  const cardholderName = nameText.replace(/\s+/g, ' ').trim();

  if (!/^\d{15,16}$/.test(cardNumber) || !expiryMatch || !/^\d{3,4}$/.test(cvv) || cardholderName.length === 0) {
    throw new Error('The NEAPay generator did not return a complete test card.');
  }
  if (!cardNumberMatchesBrand(cardNumber, brand)) {
    throw new Error(`The NEAPay generator returned a test card that is not a ${brand} number.`);
  }

  return {
    brand,
    cardNumber,
    expirationMonth: expiryMatch[1],
    expirationYear: `20${expiryMatch[2]}`,
    cvv,
    cardholderName,
  };
}

export function cardExpiresInTheFuture(month: string, year: string, now = new Date()): boolean {
  const endOfExpiryMonth = new Date(Number(year), Number(month), 0, 23, 59, 59);
  return endOfExpiryMonth.getTime() > now.getTime();
}

function cardNumberMatchesBrand(cardNumber: string, brand: string): boolean {
  if (brand === 'MasterCard') {
    return /^(5[1-5]|2[2-7])\d{14}$/.test(cardNumber);
  }
  if (brand === 'Visa') {
    return /^4\d{15}$/.test(cardNumber);
  }
  return /^\d{15,16}$/.test(cardNumber);
}

export class NeaPayCardGeneratorPage {
  private readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  static async open(context: BrowserContext): Promise<NeaPayCardGeneratorPage> {
    const page = await context.newPage();
    await page.bringToFront();
    await page.goto(NEAPAY_CARD_GENERATOR_URL, { waitUntil: 'domcontentloaded' });
    return new NeaPayCardGeneratorPage(page);
  }

  async close(): Promise<void> {
    await this.page.close();
  }

  async generateFreshCard(brand: CardBrand = chooseCardBrand()): Promise<GeneratedTestCard> {
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await this.page.locator('#binSelect').selectOption(brand);
      await Promise.all([
        this.page.waitForEvent('load', { timeout: 30_000 }),
        this.page.getByRole('button', { name: 'Generate card' }).click(),
      ]);

      const frontLines = await this.page.locator('.card-front pre').allInnerTexts();
      const cvvText = await this.page.locator('.card-back pre').innerText();
      const card = parseGeneratedCard(frontLines, cvvText, brand);
      if (cardExpiresInTheFuture(card.expirationMonth, card.expirationYear)) {
        return card;
      }
    }

    throw new Error('The NEAPay generator did not return a test card that expires in the future.');
  }
}
