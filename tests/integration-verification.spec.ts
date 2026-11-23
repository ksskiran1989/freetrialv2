import { expect, test } from '@playwright/test';
import { expectRawEmail, type ObservedRequest } from '../utils/integrationVerification';

const expectedEmail = 'qa@example.test';

test('finds raw_email in nested JSON request bodies', () => {
  const requests: ObservedRequest[] = [{
    url: 'https://api.example.test/identity',
    method: 'POST',
    postData: JSON.stringify({ identity: { raw_email: expectedEmail } }),
  }];

  expectRawEmail(requests, expectedEmail);
});

test('finds raw_email in request query parameters', () => {
  const requests: ObservedRequest[] = [{
    url: `https://api.example.test/identity?raw_email=${encodeURIComponent(expectedEmail)}`,
    method: 'GET',
    postData: null,
  }];

  expectRawEmail(requests, expectedEmail);
});

test('finds raw_email in JSON embedded in form-encoded bodies', () => {
  const postData = new URLSearchParams({
    payload: JSON.stringify({ raw_email: expectedEmail }),
  }).toString();
  const requests: ObservedRequest[] = [{
    url: 'https://api.example.test/identity',
    method: 'POST',
    postData,
  }];

  expectRawEmail(requests, expectedEmail);
});

test('reports sanitized request shape when raw_email is missing', () => {
  const requests: ObservedRequest[] = [{
    url: 'https://api.example.test/identity?mode=trial',
    method: 'POST',
    postData: JSON.stringify({ email: expectedEmail }),
  }];

  expect(() => expectRawEmail(requests, expectedEmail)).toThrow(/fields=\[email\]/);
});
