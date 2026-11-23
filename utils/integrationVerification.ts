import { expect, type Page, type Request } from '@playwright/test';

export interface ObservedRequest {
  url: string;
  method: string;
  postData: string | null;
}

export async function captureMatchingRequests(
  page: Page,
  urlPattern: RegExp,
  action: () => Promise<void>,
): Promise<ObservedRequest[]> {
  const matches: ObservedRequest[] = [];
  const listener = (request: Request): void => {
    urlPattern.lastIndex = 0;
    if (urlPattern.test(request.url())) {
      matches.push({
        url: request.url(),
        method: request.method(),
        postData: request.postData(),
      });
    }
  };

  page.on('request', listener);
  try {
    await action();
  } finally {
    page.off('request', listener);
  }
  return matches;
}

export function expectRawEmail(requests: ObservedRequest[], expectedRawEmail: string): void {
  const found = hasRawEmail(requests, expectedRawEmail);
  const requestDetails = requests
    .filter(({ url, postData }) => Boolean(postData) || new URL(url).search.length > 0)
    .slice(0, 10)
    .map(({ url, method, postData }) => {
      const requestUrl = new URL(url);
      const fieldNames = postData ? getPayloadFieldNames(postData) : [];
      const queryKeys = [...requestUrl.searchParams.keys()];
      return `${method} ${requestUrl.pathname} fields=[${fieldNames.join(',')}] queryKeys=[${queryKeys.join(',')}]`;
    });

  expect(
    found,
    `A matching integration request should preserve raw_email (captured ${requests.length} requests; candidates: ${requestDetails.join('; ') || 'none'}).`,
  ).toBe(true);
}

export function hasRawEmail(requests: ObservedRequest[], expectedRawEmail: string): boolean {
  return requests.some(({ url, postData }) => {
    if (new URL(url).searchParams.get('raw_email') === expectedRawEmail) {
      return true;
    }
    if (!postData) {
      return false;
    }

    try {
      return containsRawEmail(JSON.parse(postData), expectedRawEmail);
    } catch {
      const parameters = new URLSearchParams(postData);
      if (parameters.get('raw_email') === expectedRawEmail) {
        return true;
      }

      for (const value of parameters.values()) {
        try {
          if (containsRawEmail(JSON.parse(value), expectedRawEmail)) {
            return true;
          }
        } catch {
          continue;
        }
      }
      return false;
    }
  });
}

function containsRawEmail(value: unknown, expectedRawEmail: string): boolean {
  if (Array.isArray(value)) {
    return value.some((entry) => containsRawEmail(entry, expectedRawEmail));
  }
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  return Object.entries(value).some(([key, entry]) =>
    (key === 'raw_email' && entry === expectedRawEmail)
    || containsRawEmail(entry, expectedRawEmail),
  );
}

function getPayloadFieldNames(postData: string): string[] {
  try {
    return getObjectFieldNames(JSON.parse(postData));
  } catch {
    return [...new URLSearchParams(postData).keys()];
  }
}

function getObjectFieldNames(value: unknown, prefix = ''): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((entry, index) => getObjectFieldNames(entry, `${prefix}[${index}]`));
  }
  if (typeof value !== 'object' || value === null) {
    return prefix ? [prefix] : [];
  }

  return Object.entries(value).flatMap(([key, entry]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return getObjectFieldNames(entry, path);
  });
}

export function expectNoMatchingRequest(requests: ObservedRequest[]): void {
  expect(requests, 'No matching integration request should occur before the verified checkpoint.').toHaveLength(0);
}

export function expectMatchingRequest(requests: ObservedRequest[]): void {
  expect(requests, 'At least one matching integration request should occur.').not.toHaveLength(0);
}
