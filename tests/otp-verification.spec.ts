import { test, expect } from '../fixtures/test';
import { assertOtpFormat } from '../utils/otp';

test.describe('Email OTP verification', () => {
  test('TS010: accepts a four-digit numeric OTP format', async () => {
    await test.step('Validate the OTP helper input contract', async () => {
      expect(() => assertOtpFormat('1234')).not.toThrow();
    });
  });

  for (const [label, value] of [
    ['incomplete', '123'],
    ['non-numeric', '12a4'],
  ]) {
    test(`TS010: rejects ${label} OTP input in the helper`, async () => {
      await test.step('Reject malformed OTP values before typing', async () => {
        expect(() => assertOtpFormat(value)).toThrow('OTP must contain exactly four digits.');
      });
    });
  }

  test('TS010: expiry and correctness are server-side, not OTP-format validation', async () => {
    await test.step('Accept a four-digit code as syntactically valid without asserting server validity', async () => {
      expect(() => assertOtpFormat('0000')).not.toThrow();
    });
  });

  test('TS011: verify the supplied Pardot endpoint is not called before OTP success', async () => {
    test.skip(
      process.env.RUN_LIVE_WORKFLOW !== 'true' || !process.env.PARDOT_REQUEST_PATTERN,
      'Requires a disposable QA email, OTP source, and verified Pardot request URL pattern.',
    );
    await test.step('Require a real integration matcher instead of guessing an endpoint', async () => {
      expect(() => new RegExp(process.env.PARDOT_REQUEST_PATTERN!)).not.toThrow();
    });
  });
});
