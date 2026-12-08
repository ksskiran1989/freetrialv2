import { expect, test } from '@playwright/test';
import { assertSetuMailAddress, expectSetuMailInboxAddress, parseVerificationCode, uniqueSetuMailAddress } from '../utils/setuMail';

test('accepts a SetuMail inbox only when its displayed address matches', async ({ page }) => {
  await page.setContent('<div>Email: inbox@example.test</div>');

  await expectSetuMailInboxAddress(page, 'inbox@example.test');
  await expect(expectSetuMailInboxAddress(page, 'different@example.test')).rejects.toThrow(
    'The displayed SetuMail inbox address does not match the requested email address.',
  );
});

test('parses the four-digit code from the observed SetuMail verification message', () => {
  const message = 'Enter this code within the next 10 minutes to verify your email address:\n4827';

  expect(parseVerificationCode(message)).toBe('4827');
});

test('fails explicitly when a SetuMail message has no verification code', () => {
  expect(() => parseVerificationCode('Your email address has been verified.')).toThrow(
    'Could not find a 4-digit verification code in the SetuMail message.',
  );
});

test('allows only SetuMail inbox addresses', () => {
  expect(() => assertSetuMailAddress('qa@setumail.com')).not.toThrow();
  expect(() => assertSetuMailAddress('qa@example.com'))
    .toThrow('Only @setumail.com email addresses are allowed.');
});

test('builds the Kiran address from the current DDMMHHmmss on the SetuMail domain', () => {
  expect(uniqueSetuMailAddress(new Date(2026, 11, 8, 20, 46, 52))).toBe('kiran0812204652@setumail.com');
  expect(uniqueSetuMailAddress(new Date(2026, 0, 3, 7, 5, 9))).toBe('kiran0301070509@setumail.com');
  expect(() => assertSetuMailAddress(uniqueSetuMailAddress())).not.toThrow();
});
