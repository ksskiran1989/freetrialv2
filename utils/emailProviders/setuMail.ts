import { expect, type BrowserContext } from '@playwright/test';
import { activateFromSetuMail, generateFreshSetuMailInbox, openSetuMailInbox, parseVerificationCode } from '../setuMail';
import type { EmailInbox, EmailProvider, VerificationEmail } from './types';

export class SetuMailEmailProvider implements EmailProvider {
  readonly name = 'SetuMail';

  async createInbox(context: BrowserContext, requestedEmail?: string): Promise<EmailInbox> {
    const inbox = requestedEmail
      ? await openSetuMailInbox(context, requestedEmail)
      : await generateFreshSetuMailInbox(context);
    return { ...inbox, provider: this.name };
  }

  async readVerificationCode(inbox: EmailInbox, submittedAt: number): Promise<VerificationEmail> {
    const page = this.requireInboxPage(inbox);
    await page.bringToFront();
    await returnToMessages(page);
    const deliveryMs = await openMessage(page, /Verify your email/i, submittedAt);

    await expect(page.getByRole('heading', { name: /Verify your email/i })).toBeVisible();
    const messageBody = page.frameLocator('iframe').locator('body');
    await expect(messageBody).toContainText(inbox.email);
    const bodyText = await messageBody.innerText();
    return {
      code: parseVerificationCode(bodyText),
      deliveryMs,
    };
  }

  async activateAccount(context: BrowserContext, inbox: EmailInbox): Promise<void> {
    await activateFromSetuMail(context, this.requireInboxPage(inbox), inbox.email);
  }

  private requireInboxPage(inbox: EmailInbox) {
    if (!inbox.page) {
      throw new Error('SetuMail inbox is missing its browser page.');
    }
    return inbox.page;
  }
}

async function returnToMessages(page: EmailInbox['page']): Promise<void> {
  if (!page) {
    throw new Error('SetuMail inbox is missing its browser page.');
  }
  const backButton = page.getByRole('button', { name: 'Back to Messages', exact: true });
  if (await backButton.count()) {
    await backButton.click();
  }
}

async function openMessage(
  page: NonNullable<EmailInbox['page']>,
  preview: RegExp,
  observedAfter: number,
): Promise<number> {
  const messagePreview = page.getByText(preview).first();
  const refreshButton = page.getByRole('button', { name: 'Refresh', exact: true });
  const timeout = Number(process.env.E2E_EMAIL_DELIVERY_TIMEOUT_MS ?? 15 * 60 * 1000);

  await expect.poll(
    async () => {
      if (await messagePreview.isVisible()) {
        return Math.max(0, Date.now() - observedAfter);
      }
      await refreshButton.click();
      return -1;
    },
    { timeout, intervals: [1_000, 3_000, 5_000] },
  ).toBeGreaterThanOrEqual(0);

  await messagePreview.click();
  return Math.max(0, Date.now() - observedAfter);
}
