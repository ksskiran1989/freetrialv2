import { expect, type BrowserContext } from '@playwright/test';
import { parseVerificationCode } from '../setuMail';
import type { EmailInbox, EmailProvider, VerificationEmail } from './types';

interface MailinatorSummary {
  id: string;
  subject?: string;
  time?: number;
}

interface MailinatorInboxResponse {
  msgs?: MailinatorSummary[];
}

interface MailinatorMessage {
  subject?: string;
  time?: number;
  parts?: Array<{ body?: string }>;
}

export class MailinatorEmailProvider implements EmailProvider {
  readonly name = 'Mailinator';
  private readonly apiToken?: string;

  constructor(
    apiToken = process.env.MAILINATOR_API_TOKEN,
    private readonly request: typeof fetch = fetch,
  ) {
    this.apiToken = apiToken;
  }

  async createInbox(_context: BrowserContext, requestedEmail?: string): Promise<EmailInbox> {
    const email = requestedEmail ?? process.env.E2E_SIGNUP_EMAIL;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('Mailinator requires E2E_SIGNUP_EMAIL with the full inbox address to use.');
    }
    if (!this.apiToken) {
      throw new Error('Mailinator API access requires MAILINATOR_API_TOKEN from an authorized team subscription.');
    }
    return { email, provider: this.name };
  }

  async readVerificationCode(inbox: EmailInbox, submittedAt: number): Promise<VerificationEmail> {
    const message = await this.waitForMessage(inbox, submittedAt, /verify your email/i);
    return {
      code: parseVerificationCode(message.body),
      deliveryMs: Math.max(0, (message.time ?? Date.now()) - submittedAt),
    };
  }

  async activateAccount(context: BrowserContext, inbox: EmailInbox): Promise<void> {
    const message = await this.waitForMessage(inbox, Date.now() - 60_000, /welcome to rpost/i);
    const activationUrl = extractMailinatorActivationUrl(message.body);
    const allowedHost = process.env.ACTIVATION_ALLOWED_HOST ?? 'trial.qa.rpost.net';
    if (activationUrl.protocol !== 'https:' || activationUrl.hostname !== allowedHost) {
      throw new Error(`Unexpected activation link host. Expected HTTPS on ${allowedHost}.`);
    }

    const activationPage = await context.newPage();
    await activationPage.goto(activationUrl.toString());
    const successMessage = activationPage.getByRole('heading', {
      name: 'User activated successfully',
      exact: true,
    });
    await expect.poll(
      async () => (await successMessage.isVisible()) || /\/login(?:[/?#]|$)/i.test(activationPage.url()),
      { timeout: 180_000, intervals: [250, 500, 1_000] },
    ).toBe(true);
  }

  private async waitForMessage(
    inbox: EmailInbox,
    receivedAfter: number,
    subjectPattern: RegExp,
  ): Promise<{ body: string; time?: number }> {
    const { domain, inboxName } = parseMailinatorInboxAddress(inbox.email);
    const timeout = Number(process.env.E2E_EMAIL_DELIVERY_TIMEOUT_MS ?? 15 * 60 * 1000);
    let foundMessage: { body: string; time?: number } | undefined;

    await expect.poll(
      async () => {
        const summaries = await this.apiRequest<MailinatorInboxResponse>(
          `/domains/${encodeURIComponent(domain)}/inboxes/${encodeURIComponent(inboxName)}?limit=50&sort=descending`,
          true,
        );
        const summary = summaries?.msgs?.find((candidate) =>
          subjectPattern.test(candidate.subject ?? '')
          && (candidate.time === undefined || candidate.time >= receivedAfter - 60_000),
        );
        if (!summary) {
          return false;
        }

        const message = await this.apiRequest<MailinatorMessage>(
          `/domains/${encodeURIComponent(domain)}/messages/${encodeURIComponent(summary.id)}`,
        );
        const body = (message.parts ?? []).map((part) => part.body ?? '').join('\n');
        if (!body) {
          throw new Error(`Mailinator message "${summary.id}" had no readable body parts.`);
        }
        foundMessage = { body, time: message.time ?? summary.time };
        return true;
      },
      { timeout, intervals: [2_000, 5_000, 10_000] },
    ).toBe(true);

    if (!foundMessage) {
      throw new Error('Mailinator polling completed without a matching message.');
    }
    return foundMessage;
  }

  private apiRequest<T>(path: string): Promise<T>;
  private apiRequest<T>(path: string, missingInboxIsEmpty: true): Promise<T | undefined>;
  private async apiRequest<T>(path: string, missingInboxIsEmpty = false): Promise<T | undefined> {
    const response = await this.request(`https://api.mailinator.com/api/v2${path}`, {
      headers: { Authorization: this.apiToken! },
    });
    if (response.status === 404 && missingInboxIsEmpty) {
      return undefined;
    }
    if (!response.ok) {
      throw new Error(`Mailinator API request failed with HTTP ${response.status} for ${path.split('?')[0]}.`);
    }
    return response.json() as Promise<T>;
  }
}

export function parseMailinatorInboxAddress(email: string): { domain: string; inboxName: string } {
  const [inboxName, emailDomain] = email.split('@');
  if (!inboxName || !emailDomain) {
    throw new Error('Mailinator inbox address must include a local name and domain.');
  }
  return {
    domain: emailDomain.toLowerCase() === 'mailinator.com' ? 'public' : emailDomain.toLowerCase(),
    inboxName,
  };
}

export function extractMailinatorActivationUrl(body: string): URL {
  const links = [...body.matchAll(/https?:\/\/[^\s"'<>]+/gi)]
    .map(([value]) => value.replace(/&amp;/g, '&').replace(/[),.;]+$/, ''));
  const allowedHost = process.env.ACTIVATION_ALLOWED_HOST ?? 'trial.qa.rpost.net';
  const activationUrl = links
    .map((link) => {
      try {
        return new URL(link);
      } catch {
        return undefined;
      }
    })
    .find((url) => url?.protocol === 'https:' && url.hostname === allowedHost);

  if (!activationUrl) {
    throw new Error(`Mailinator welcome email did not contain an HTTPS activation link for ${allowedHost}.`);
  }
  return activationUrl;
}
