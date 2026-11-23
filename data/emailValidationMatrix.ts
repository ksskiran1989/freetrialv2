export interface EmailValidationCase {
  id: string;
  label: string;
  value: string;
  expectedBrowserValidity: 'valid' | 'missing' | 'invalid' | 'type-mismatch';
}

const local64 = 'a'.repeat(64);
const domainAt189 = `${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(61)}`;

export const emailValidationMatrix: EmailValidationCase[] = [
  { id: 'TS001', label: 'blank email', value: '', expectedBrowserValidity: 'missing' },
  { id: 'TS001', label: 'whitespace-only email', value: '   ', expectedBrowserValidity: 'invalid' },
  { id: 'TS002', label: 'invalid RFC syntax', value: 'not-an-email', expectedBrowserValidity: 'type-mismatch' },
  { id: 'TS003', label: '254-character email boundary', value: `${local64}@${domainAt189}`, expectedBrowserValidity: 'valid' },
  { id: 'TS004', label: '255-character email boundary', value: `${local64}@${domainAt189}e`, expectedBrowserValidity: 'valid' },
  { id: 'TS005', label: 'disposable mailinator domain', value: 'trial-user@mailinator.com', expectedBrowserValidity: 'valid' },
  { id: 'TS005', label: 'disposable tempmail domain', value: 'trial-user@tempmail.com', expectedBrowserValidity: 'valid' },
  { id: 'TS005', label: 'corporate domain syntax', value: 'trial-user@example-corp.com', expectedBrowserValidity: 'valid' },
  { id: 'TS012', label: 'SQL injection-like input', value: "' OR 1=1 --", expectedBrowserValidity: 'type-mismatch' },
  { id: 'TS012', label: 'HTML/script-like input', value: '<script>alert(1)</script>', expectedBrowserValidity: 'type-mismatch' },
];
