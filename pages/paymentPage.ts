import { expect, type FrameLocator, type Locator, type Page } from '@playwright/test';

export interface CardDetails {
  cardNumber: string;
  expirationMonth: string;
  expirationYear: string;
  cvv: string;
  cardholderName: string;
}

/**
 * Add Card kept showing an error. `blockedByPaymentPage` marks the payment page's own protection
 * (reCAPTCHA block or submission rate limit), not a problem with the card itself.
 */
export class CardEntryError extends Error {
  constructor(message: string, readonly blockedByPaymentPage: boolean, readonly cardsUsed = 1) {
    super(message);
    this.name = 'CardEntryError';
  }
}

const RECAPTCHA_BLOCK = /ReCaptcha_Validation_Failed|temporarily blocked/i;
const RATE_LIMITED = /Submit_Too_Quick|Too many submissions/i;

/** How Add Card rides out the payment page's "[Submit_Too_Quick] Too many submissions" rate limit. */
export interface RateLimitPolicy {
  /** Wait-and-resubmit rounds before giving up. */
  retries: number;
  /** How long each wait lasts, in milliseconds. */
  waitMs: number;
}

/** Reads CARD_RATE_LIMIT_RETRIES (default 4) and CARD_RATE_LIMIT_WAIT_MS (default 3 minutes). */
export function rateLimitPolicyFromEnv(env: NodeJS.ProcessEnv = process.env): RateLimitPolicy {
  const retries = Number(env.CARD_RATE_LIMIT_RETRIES ?? 4);
  const waitMs = Number(env.CARD_RATE_LIMIT_WAIT_MS ?? 3 * 60 * 1000);
  if (!Number.isInteger(retries) || retries < 0 || !Number.isFinite(waitMs) || waitMs < 0) {
    throw new Error('CARD_RATE_LIMIT_RETRIES must be a whole number and CARD_RATE_LIMIT_WAIT_MS a duration in ms, both 0 or more.');
  }
  return { retries, waitMs };
}

/** How the card step starts a fresh payment session (reload + new card) after one fails. */
export interface CardSessionPolicy {
  /** Card sessions in total, the first included. */
  maxSessions: number;
  /** Back-off before each new session, in milliseconds. */
  waitMs: number;
}

/** Reads CARD_SESSION_MAX_ATTEMPTS (default 3) and CARD_SESSION_RETRY_WAIT_MS (default 2 minutes). */
export function cardSessionPolicyFromEnv(env: NodeJS.ProcessEnv = process.env): CardSessionPolicy {
  const maxSessions = Number(env.CARD_SESSION_MAX_ATTEMPTS ?? 3);
  const waitMs = Number(env.CARD_SESSION_RETRY_WAIT_MS ?? 2 * 60 * 1000);
  if (!Number.isInteger(maxSessions) || maxSessions < 1 || !Number.isFinite(waitMs) || waitMs < 0) {
    throw new Error('CARD_SESSION_MAX_ATTEMPTS must be a whole number of 1 or more and CARD_SESSION_RETRY_WAIT_MS a duration in ms.');
  }
  return { maxSessions, waitMs };
}

/**
 * Deliberate back-off for the payment page's server-side protection (rate limit, reCAPTCHA block).
 * Nothing on the page signals when it lifts, so this is a timed wait by necessity; it is not used
 * to synchronise with the UI.
 */
export function waitOutRateLimit(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface CardEntryResult {
  /** Add Card clicks in total. */
  attempts: number;
  /** Times the run waited out "Too many submissions" before submitting again. */
  rateLimitWaits: number;
  /** NEAPay cards tried, the accepted one included. */
  cardsUsed: number;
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
    // QA's card form labels the button "Add Card"; production's (trial.rpost.com) labels it "submit".
    this.addCardButton = this.cardFrame.getByRole('button', { name: /^(Add Card|submit)$/i });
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
    // Typed one digit at a time, the same way as on a retry.
    await this.typeCardNumber(details.cardNumber);
    await this.expirationMonth.selectOption(details.expirationMonth);
    await this.expirationYear.selectOption(details.expirationYear);
    await this.cvv.fill(details.cvv);
    await this.cardholderName.fill(details.cardholderName);
  }

  /** Reloads the payment page for a fresh hosted card form, discarding the failed session. */
  async restartSession(): Promise<void> {
    await this.page.reload({ waitUntil: 'domcontentloaded' });
    await this.expectVisible();
  }

  async submitCard(): Promise<void> {
    await this.addCardButton.click();
  }

  /**
   * Submits the card already filled in and handles errors on the Add Card form. After every error the
   * failed card is dropped: `nextCard` supplies a fresh one (a new NEAPay card) and every card field
   * is filled again with it.
   * - "[Submit_Too_Quick] Too many submissions": waits `rateLimit.waitMs` and reloads the payment page for
   *   a fresh form before entering the new card, up to `rateLimit.retries` times. Submitting straight
   *   away would only extend the limit. These rounds don't count towards `maxAttempts`.
   * - any other error (reCAPTCHA block, decline, invalid card): enters the new card and resubmits,
   *   up to `maxAttempts`.
   * Fails with the last error when either budget runs out. Card values are never logged.
   */
  async addCardWithRetry(
    nextCard: () => Promise<CardDetails>,
    maxAttempts = 3,
    timeout = 12 * 60 * 1000,
    rateLimit: RateLimitPolicy = rateLimitPolicyFromEnv(),
  ): Promise<CardEntryResult> {
    let attempts = 0;
    let errorAttempts = 0;
    let rateLimitWaits = 0;
    let cardsUsed = 1;
    for (;;) {
      attempts += 1;
      await this.submitCard();
      const outcome = await this.waitForCardOutcome(timeout);
      if (outcome === 'accepted') {
        return { attempts, rateLimitWaits, cardsUsed };
      }
      const message = await this.cardErrorText();
      if (RATE_LIMITED.test(message)) {
        if (rateLimitWaits >= rateLimit.retries) {
          throw new CardEntryError(
            `Add Card was still rate-limited after ${rateLimitWaits} wait(s) of ${Math.round(rateLimit.waitMs / 1000)} s: ${message}`,
            true,
            cardsUsed,
          );
        }
        rateLimitWaits += 1;
        console.warn(
          `Add Card was rate-limited (${message}); waiting ${Math.round(rateLimit.waitMs / 1000)} s, then resubmitting `
          + `with a new card (wait ${rateLimitWaits} of ${rateLimit.retries}).`,
        );
        await waitOutRateLimit(rateLimit.waitMs);
        await this.restartSession();
      } else {
        errorAttempts += 1;
        if (errorAttempts >= maxAttempts) {
          throw new CardEntryError(
            `Add Card still shows an error after ${errorAttempts} attempts: ${message}`,
            RECAPTCHA_BLOCK.test(message),
            cardsUsed,
          );
        }
        console.warn(`Add Card attempt ${attempts} showed an error (${message}); retrying with a new card.`);
      }
      const card = await nextCard();
      cardsUsed += 1;
      await this.fillCard(card);
    }
  }

  /**
   * Error shown inside the card form: an alert, the hosted page's reCAPTCHA block
   * ("[ReCaptcha_Validation_Failed] The request is temporarily blocked due to security reason."),
   * or other validation/decline text.
   */
  get cardError(): Locator {
    return this.cardAlert
      .or(this.cardFrame.getByText(RECAPTCHA_BLOCK))
      .or(this.cardFrame.getByText(RATE_LIMITED))
      .or(this.cardFrame.getByText(/invalid|declined|error|failed|not valid/i))
      .first();
  }

  private async waitForCardOutcome(timeout: number): Promise<'accepted' | 'error'> {
    let outcome: 'accepted' | 'error' | 'pending' = 'pending';
    await expect.poll(async () => {
      if (await this.cardError.isVisible()) {
        outcome = 'error';
      } else if (await this.startUsingButton.isEnabled()) {
        outcome = 'accepted';
      } else {
        outcome = 'pending';
      }
      return outcome;
    }, { timeout, intervals: [1_000] }).not.toBe('pending');
    return outcome as 'accepted' | 'error';
  }

  private async cardErrorText(): Promise<string> {
    const text = (await this.cardError.textContent().catch(() => null))?.trim() || 'error shown';
    // Never echo card digits that a form might repeat in its message.
    return text.replace(/\d[\d\s-]{6,}\d/g, '[redacted]');
  }

  private async typeCardNumber(cardNumber: string): Promise<void> {
    // Right after a reload the hosted card form can reset the field while it is being typed into
    // (seen as only the first digit left). Re-type the whole number until it sticks.
    await expect(async () => {
      await this.cardNumber.clear();
      await this.cardNumber.pressSequentially(cardNumber, { delay: 120 });
      await expect(this.cardNumber).toHaveValue(new RegExp(`${cardNumber.slice(-4)}$`), { timeout: 5_000 });
    }).toPass({ timeout: 90_000 });
  }

  async startUsing(): Promise<void> {
    await this.startUsingButton.click();
  }
}
