import { expect, test } from '@playwright/test';
import { createEmailProvider } from '../utils/emailProviders';
import { extractMailinatorActivationUrl, MailinatorEmailProvider, parseMailinatorInboxAddress } from '../utils/emailProviders/mailinator';
import { EmailCapturePage } from '../pages/emailCapturePage';

test.describe('Email provider adapters', () => {
  test('selects SetuMail by default and rejects non-SetuMail providers', () => {
    expect(createEmailProvider('setumail').name).toBe('SetuMail');
    expect(() => createEmailProvider('mailinator'))
      .toThrow('Only SetuMail (@setumail.com) is allowed.');
  });

  test('uses the public Mailinator API domain for public inboxes', () => {
    expect(parseMailinatorInboxAddress('kiran.qa@mailinator.com'))
      .toEqual({ domain: 'public', inboxName: 'kiran.qa' });
  });

  test('uses a supplied private Mailinator domain and inbox name', () => {
    expect(parseMailinatorInboxAddress('kiran.qa@team.testinator.com'))
      .toEqual({ domain: 'team.testinator.com', inboxName: 'kiran.qa' });
  });

  test('accepts only the configured HTTPS activation host from message content', () => {
    expect(extractMailinatorActivationUrl(
      'Activate: https://trial.qa.rpost.net/free-trial/activate?code=example',
    ).hostname).toBe('trial.qa.rpost.net');
    expect(() => extractMailinatorActivationUrl('Activate: https://attacker.example/activate'))
      .toThrow('Mailinator welcome email did not contain an HTTPS activation link for trial.qa.rpost.net.');
  });

  test('reads a verification message through Mailinator API and records delivery time without a threshold', async () => {
    const submittedAt = Date.now();
    const requests: Array<{ url: string; authorization: string | null }> = [];
    const provider = new MailinatorEmailProvider('test-api-token', async (input, init) => {
      requests.push({
        url: String(input),
        authorization: new Headers(init?.headers).get('Authorization'),
      });
      if (requests.length === 1) {
        return new Response(JSON.stringify({
          msgs: [{ id: 'qa-message', subject: 'Verify your email', time: submittedAt + 2_500 }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        time: submittedAt + 2_500,
        parts: [{ body: 'Enter this code to verify your email address: 4827' }],
      }), { status: 200 });
    });

    const verification = await provider.readVerificationCode({
      email: 'qa-inbox@team.testinator.com',
      provider: 'Mailinator',
    }, submittedAt);

    expect(verification.code).toBe('4827');
    expect(verification.deliveryMs).toBe(2_500);
    expect(requests[0].url).toContain('https://api.mailinator.com/api/v2/domains/team.testinator.com/inboxes/qa-inbox');
    expect(requests.every(({ authorization }) => authorization === 'test-api-token')).toBe(true);
  });

  test('recognizes an existing-account route and returns a new account outcome for verification', async ({ page }) => {
    const emailCapture = new EmailCapturePage(page);
    await page.setContent('<p>This account already exists. Please sign in.</p>');
    await expect(emailCapture.detectExistingAccountAfterSubmit()).resolves.toBe('existing-account');

    await page.setContent('<h1>Verify your email</h1>');
    await expect(emailCapture.detectExistingAccountAfterSubmit()).resolves.toBe('new-account');
  });
});
