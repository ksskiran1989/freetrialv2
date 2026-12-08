import { expect, type BrowserContext, type Page } from '@playwright/test';

export interface SetuMailInbox {
  page: Page;
  email: string;
}

const inboxPollTimeout = Number(process.env.E2E_EMAIL_DELIVERY_TIMEOUT_MS ?? 15 * 60 * 1000);

export function assertSetuMailAddress(email: string): void {
  const match = /^([^@\s]+)@([^\s]+)$/i.exec(email.trim());
  if (!match) {
    throw new Error('E2E_SIGNUP_EMAIL must be a valid email address.');
  }
  if (match[2].toLowerCase() !== 'setumail.com') {
    throw new Error('Only @setumail.com email addresses are allowed.');
  }
}

export async function expectSetuMailInboxAddress(page: Page, email: string): Promise<void> {
  const addressLabel = page.getByText(/^Email:\s*/).first();
  await expect(addressLabel).toBeVisible({ timeout: 30_000 });
  const displayedAddress = (await addressLabel.innerText()).replace(/^Email:\s*/, '').trim();
  if (displayedAddress !== email) {
    throw new Error('The displayed SetuMail inbox address does not match the requested email address.');
  }
}

/**
 * SetuMail's "Generate New Address" button can return other domains (e.g. patrabox.com),
 * so build a unique @setumail.com address ourselves and open its inbox directly.
 */
export async function generateFreshSetuMailInbox(context: BrowserContext): Promise<SetuMailInbox> {
  return openSetuMailInbox(context, uniqueSetuMailAddress());
}

/** `kiran` + local DDMMHHmmss, e.g. kiran0812204652@setumail.com on 8 Dec at 20:46:52. */
export function uniqueSetuMailAddress(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const date = `${pad(now.getDate())}${pad(now.getMonth() + 1)}`;
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `kiran${date}${time}@setumail.com`;
}

export async function openSetuMailInbox(context: BrowserContext, email: string): Promise<SetuMailInbox> {
  assertSetuMailAddress(email);

  const page = await context.newPage();
  const inboxUrl = new URL('/inbox', 'https://setumail.com/');
  inboxUrl.searchParams.set('address', email);
  await page.goto(inboxUrl.toString());
  await page.waitForURL(/https:\/\/setumail\.com\/inbox\?address=/);

  const loadedEmail = new URL(page.url()).searchParams.get('address');
  if (loadedEmail !== email) {
    throw new Error('SetuMail did not open the requested existing inbox.');
  }
  await expectSetuMailInboxAddress(page, email);
  await expect(page.getByRole('button', { name: 'Refresh', exact: true })).toBeVisible();

  return { page, email };
}

export async function readVerificationCode(page: Page, email: string): Promise<string> {
  await returnToMessages(page);
  await openMessage(page, /Verify your email/i);

  await expect(page.getByRole('heading', { name: /Verify your email/i })).toBeVisible();
  const messageBody = page.frameLocator('iframe').locator('body');
  await expect(messageBody).toContainText(email);
  const bodyText = await messageBody.innerText();
  return parseVerificationCode(bodyText);
}

export async function activateFromSetuMail(
  context: BrowserContext,
  page: Page,
  email: string,
): Promise<void> {
  await page.bringToFront();
  await returnToMessages(page);
  await openMessage(page, /Welcome to RPost!/i);

  await expect(page.getByRole('heading', { name: 'User Activation', exact: true })).toBeVisible();
  await expect(page.getByText(`Email: ${email}`, { exact: true })).toBeVisible();

  const activationLink = page.frameLocator('iframe').getByRole('link', {
    name: /Click Here to Accept Invitation/i,
  });
  await expect(activationLink).toBeVisible();
  const href = await activationLink.getAttribute('href');
  if (!href) {
    throw new Error('The activation email did not contain a link.');
  }

  const activationUrl = new URL(href, page.url());
  const allowedHost = process.env.ACTIVATION_ALLOWED_HOST ?? 'trial.qa.rpost.net';
  if (activationUrl.protocol !== 'https:' || activationUrl.hostname !== allowedHost) {
    throw new Error(`Unexpected activation link host. Expected HTTPS on ${allowedHost}.`);
  }

  let openedPage: Page | undefined;
  const onPage = (newPage: Page) => { openedPage = newPage; };
  context.on('page', onPage);
  try {
    await activationLink.click();
    await confirmRiskyLinkWarning(page, href);
    const activatedHere = page.getByRole('heading', { name: 'User activated successfully', exact: true });
    await expect.poll(
      async () => Boolean(openedPage)
        || (await activatedHere.isVisible())
        || /\/login(?:[/?#]|$)/i.test(page.url()),
      { timeout: 180_000, intervals: [250, 500, 1_000] },
    ).toBe(true);
  } finally {
    context.off('page', onPage);
  }

  const activationPage = openedPage ?? page;
  await activationPage.bringToFront();
  await expectActivationResult(activationPage);
}

/**
 * SetuMail shows a "This link looks risky" dialog for QA emails that fail its sender check.
 * Approved for QA testing: continue only when the dialog shows the exact, already host-verified activation link.
 */
async function confirmRiskyLinkWarning(page: Page, expectedHref: string): Promise<void> {
  const warning = page.getByText('This link looks risky', { exact: true });
  try {
    await warning.waitFor({ state: 'visible', timeout: 15_000 });
  } catch {
    return;
  }
  await expect(page.getByText(expectedHref, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Open anyway', exact: true }).click();
}

export function parseVerificationCode(messageBody: string): string {
  const match = messageBody.match(/verify your email address:\s*(\d{4})\b/i);
  if (!match) {
    throw new Error('Could not find a 4-digit verification code in the SetuMail message.');
  }
  return match[1];
}

async function returnToMessages(page: Page): Promise<void> {
  const backButton = page.getByRole('button', { name: 'Back to Messages', exact: true });
  if (await backButton.count()) {
    await backButton.click();
  }
}

async function openMessage(page: Page, preview: RegExp, observedAfter = Date.now()): Promise<number> {
  const messagePreview = page.getByText(preview).first();
  const refreshButton = page.getByRole('button', { name: 'Refresh', exact: true });

  await expect.poll(
    async () => {
      if (await messagePreview.isVisible()) {
        return Math.max(0, Date.now() - observedAfter);
      }
      await refreshButton.click();
      return -1;
    },
    { timeout: inboxPollTimeout, intervals: [1_000, 3_000, 5_000] },
  ).toBeGreaterThanOrEqual(0);

  await messagePreview.click();
  return Math.max(0, Date.now() - observedAfter);
}

async function expectActivationResult(page: Page): Promise<void> {
  const successMessage = page.getByRole('heading', {
    name: 'User activated successfully',
    exact: true,
  });
  await expect.poll(
    async () => (await successMessage.isVisible()) || /\/login(?:[/?#]|$)/i.test(page.url()),
    { timeout: 180_000, intervals: [250, 500, 1_000] },
  ).toBe(true);
}
