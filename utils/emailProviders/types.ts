import type { BrowserContext, Page } from '@playwright/test';

export interface EmailInbox {
  email: string;
  provider: string;
  page?: Page;
}

export interface VerificationEmail {
  code: string;
  deliveryMs: number;
}

export interface EmailProvider {
  readonly name: string;
  createInbox(context: BrowserContext, requestedEmail?: string): Promise<EmailInbox>;
  readVerificationCode(inbox: EmailInbox, submittedAt: number): Promise<VerificationEmail>;
  activateAccount(context: BrowserContext, inbox: EmailInbox): Promise<void>;
}
