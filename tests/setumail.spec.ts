import { expect, test } from '@playwright/test';
import { parseVerificationCode } from '../utils/setuMail';

test('parses the four-digit code from the observed SetuMail verification message', () => {
  const message = 'Enter this code within the next 10 minutes to verify your email address:\n4827';

  expect(parseVerificationCode(message)).toBe('4827');
});

test('fails explicitly when a SetuMail message has no verification code', () => {
  expect(() => parseVerificationCode('Your email address has been verified.')).toThrow(
    'Could not find a 4-digit verification code in the SetuMail message.',
  );
});
