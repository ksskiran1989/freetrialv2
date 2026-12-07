import { SetuMailEmailProvider } from './setuMail';
import type { EmailProvider } from './types';

export type { EmailInbox, EmailProvider, VerificationEmail } from './types';

export function createEmailProvider(name = process.env.E2E_EMAIL_PROVIDER ?? 'setumail'): EmailProvider {
  switch (name.trim().toLowerCase()) {
    case 'setumail':
      return new SetuMailEmailProvider();
    default:
      throw new Error(`Unsupported E2E_EMAIL_PROVIDER "${name}". Only SetuMail (@setumail.com) is allowed.`);
  }
}
