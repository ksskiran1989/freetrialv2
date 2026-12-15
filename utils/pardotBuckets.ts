/**
 * Pardot bucket model for the Free Trial V2 automation (QA suite TS019–TS024).
 *
 * The rules here restate the Pardot automation note: nine buckets, one bucket per contact,
 * the Active Trial and Ever Purchased collections, Lead creation, and the reminder,
 * trial-ending, cancellation and payment-failed robot schedules. They are the expected
 * behaviour used by tests; they do not read Pardot itself.
 *
 * The same module defines the workflow stop points (`E2E_STOP_AT_BUCKET`) so the spec,
 * scripts/full-workflow.js and the Jenkinsfile all use one list of slugs.
 */

export const TRIAL_LENGTH_DAYS = 30;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Pardot buckets in signup order (1–9). */
export const BUCKETS = [
  'Email Verified',
  'Billing',
  'Password Pending',
  'Pending Activation',
  'Post Activation',
  'Completed',
  'Purchased',
  'Cancellation',
  'Payment Failed',
] as const;

export type Bucket = (typeof BUCKETS)[number];

/** Active Trial collection: buckets 3–6. */
export const ACTIVE_TRIAL: readonly Bucket[] = ['Password Pending', 'Pending Activation', 'Post Activation', 'Completed'];

/** Buckets that send step reminders: 1–5. */
export const REMINDER_BUCKETS: readonly Bucket[] = BUCKETS.slice(0, 5);

export interface ContactState {
  bucket: Bucket;
  activeTrial: boolean;
  everPurchased: boolean;
  leadCreated: boolean;
}

export function isActiveTrial(bucket: Bucket): boolean {
  return ACTIVE_TRIAL.includes(bucket);
}

/** Reaching Purchased or Payment Failed adds the contact to Ever Purchased (by rule, never by hand). */
export function addsToEverPurchased(bucket: Bucket): boolean {
  return bucket === 'Purchased' || bucket === 'Payment Failed';
}

/** The Lead Creation robot creates a Salesforce Lead at Billing or any later bucket, never at Email Verified. */
export function getsLead(bucket: Bucket): boolean {
  return bucket !== 'Email Verified';
}

export function initialState(bucket: Bucket = 'Email Verified'): ContactState {
  return {
    bucket,
    activeTrial: isActiveTrial(bucket),
    everPurchased: addsToEverPurchased(bucket),
    leadCreated: getsLead(bucket),
  };
}

/**
 * Moves a contact to its next bucket. The contact holds exactly one bucket (the old one is replaced),
 * Active Trial follows the new bucket, Ever Purchased is never removed, and at most one Lead exists.
 */
export function transition(state: ContactState, next: Bucket): ContactState {
  return {
    bucket: next,
    activeTrial: isActiveTrial(next),
    everPurchased: state.everPurchased || addsToEverPurchased(next),
    leadCreated: state.leadCreated || getsLead(next),
  };
}

/** Offsets after entering a bucket at which step reminders go out (1 day, 2 days), buckets 1–5 only. */
export function reminderSchedule(bucket: Bucket): number[] {
  return REMINDER_BUCKETS.includes(bucket) ? [1 * DAY_MS, 2 * DAY_MS] : [];
}

/**
 * Number of step reminders a contact should have received for one bucket stay.
 * `leftAt` is when the contact moved on (reminders stop then); omit it if still in the bucket.
 */
export function remindersDue(bucket: Bucket, enteredAt: number, now: number, leftAt?: number): number {
  const until = Math.min(now, leftAt ?? Number.POSITIVE_INFINITY);
  return reminderSchedule(bucket).filter((offset) => enteredAt + offset <= until).length;
}

export type TrialEndingEmail = 'ends-in-7-days' | 'ends-in-2-days';

/** Trial Ending robot: "ends in 7 days" on about day 23 and "ends in 2 days" on about day 28 of the 30-day trial. */
export function trialEndingSchedule(trialStart: number): ReadonlyArray<{ email: TrialEndingEmail; at: number }> {
  return [
    { email: 'ends-in-7-days', at: trialStart + (TRIAL_LENGTH_DAYS - 7) * DAY_MS },
    { email: 'ends-in-2-days', at: trialStart + (TRIAL_LENGTH_DAYS - 2) * DAY_MS },
  ];
}

/**
 * Trial-ending emails due by `now`. The robot checks the current bucket at send time, so a contact
 * outside Active Trial when a milestone comes (bought, cancelled, never reached the trial) gets none,
 * and each milestone is sent once.
 */
export function trialEndingDue(
  trialStart: number,
  now: number,
  bucketAt: (time: number) => Bucket,
): TrialEndingEmail[] {
  return trialEndingSchedule(trialStart)
    .filter(({ at }) => at <= now && isActiveTrial(bucketAt(at)))
    .map(({ email }) => email);
}

/** Coming soon: Cancellation robot feedback emails at 2 hours and 14 days, skipping Ever Purchased contacts. */
export function cancellationFeedbackSchedule(state: ContactState): number[] {
  if (state.bucket !== 'Cancellation' || state.everPurchased) {
    return [];
  }
  return [2 * HOUR_MS, 14 * DAY_MS];
}

/** Coming soon: Payment Failed robot notices at 1 hour, 7 days and 23 days, timed from the decline. */
export function paymentFailedSchedule(bucket: Bucket): number[] {
  return bucket === 'Payment Failed' ? [1 * HOUR_MS, 7 * DAY_MS, 23 * DAY_MS] : [];
}

// ---------------------------------------------------------------------------
// Workflow stop points (E2E_STOP_AT_BUCKET)
// ---------------------------------------------------------------------------

export const STOP_BUCKET_SLUGS = [
  'email-verified',
  'billing',
  'password-pending',
  'pending-activation',
  'post-activation',
  'completed',
  'purchased',
  'cancellation',
  'payment-failed',
] as const;

export type StopBucketSlug = (typeof STOP_BUCKET_SLUGS)[number];

export const SLUG_TO_BUCKET: Readonly<Record<StopBucketSlug, Bucket>> = {
  'email-verified': 'Email Verified',
  billing: 'Billing',
  'password-pending': 'Password Pending',
  'pending-activation': 'Pending Activation',
  'post-activation': 'Post Activation',
  completed: 'Completed',
  purchased: 'Purchased',
  cancellation: 'Cancellation',
  'payment-failed': 'Payment Failed',
};

/** Buckets the workflow can stop in; Payment Failed needs a declining test card, which the suite does not have yet. */
export const SUPPORTED_STOP_SLUGS: readonly StopBucketSlug[] = STOP_BUCKET_SLUGS.filter((slug) => slug !== 'payment-failed');

/**
 * Reads the requested stop bucket. Unset or empty means a full run (`completed`).
 * `E2E_STOP_AT_PASSWORD=true` is kept as an alias for `password-pending`.
 */
export function parseStopBucket(env: NodeJS.ProcessEnv = process.env): StopBucketSlug {
  const raw = env.E2E_STOP_AT_BUCKET?.trim().toLowerCase();
  if (!raw) {
    return env.E2E_STOP_AT_PASSWORD === 'true' ? 'password-pending' : 'completed';
  }
  if (!STOP_BUCKET_SLUGS.some((slug) => slug === raw)) {
    throw new Error(`E2E_STOP_AT_BUCKET must be one of: ${STOP_BUCKET_SLUGS.join(', ')}. Got "${raw}".`);
  }
  const slug = raw as StopBucketSlug;
  if (slug === 'payment-failed') {
    throw new Error('E2E_STOP_AT_BUCKET=payment-failed needs a declining test card, which is not configured yet.');
  }
  return slug;
}

/** Position of a stop bucket in the signup walk; later buckets run every earlier step. */
export function stopOrder(slug: StopBucketSlug): number {
  return STOP_BUCKET_SLUGS.indexOf(slug);
}

/** Environment flags each stop bucket needs, beyond RUN_LIVE_WORKFLOW and the plan/billing selections. */
export function requiredFlags(slug: StopBucketSlug): string[] {
  const order = stopOrder(slug);
  const flags: string[] = [];
  // Billing submits the billing details, which accepts the recurring-billing terms; no card is entered.
  if (order >= stopOrder('password-pending')) {
    flags.push('QA_PAYMENT_TEST_MODE', 'ACCEPT_RECURRING_TERMS');
  } else if (slug === 'billing') {
    flags.push('ACCEPT_RECURRING_TERMS');
  }
  if (order >= stopOrder('pending-activation')) {
    flags.push('E2E_PASSWORD');
  }
  if (slug === 'purchased') {
    flags.push('PORTAL_ALLOW_PAID_CONVERSION');
  }
  if (slug === 'cancellation') {
    flags.push('PORTAL_ALLOW_CANCELLATION');
  }
  return flags;
}

/** Names of required flags that are unset (`E2E_PASSWORD` must be non-empty; the rest must be `true`). */
export function missingFlags(slug: StopBucketSlug, env: NodeJS.ProcessEnv = process.env): string[] {
  return requiredFlags(slug).filter((name) => (name === 'E2E_PASSWORD' ? !env[name] : env[name] !== 'true'));
}

/** Contacts seeded at a bucket, for the live robot checks: `PARDOT_SEEDED_ACCOUNTS` JSON. */
export interface SeededAccount {
  email: string;
  bucket: Bucket;
  /** ISO time the contact entered the bucket. */
  enteredAt: string;
  /** ISO trial start, for trial-ending checks. */
  trialStart?: string;
}

export function parseSeededAccounts(raw: string | undefined): SeededAccount[] {
  if (!raw) {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('PARDOT_SEEDED_ACCOUNTS must be a JSON array of {email, bucket, enteredAt, trialStart?}.');
  }
  if (!Array.isArray(parsed)) {
    throw new Error('PARDOT_SEEDED_ACCOUNTS must be a JSON array.');
  }
  return parsed.map((entry, index) => {
    const value = entry as Partial<SeededAccount>;
    if (typeof value.email !== 'string' || !BUCKETS.includes(value.bucket as Bucket)
      || typeof value.enteredAt !== 'string' || Number.isNaN(Date.parse(value.enteredAt))
      || (value.trialStart !== undefined && Number.isNaN(Date.parse(value.trialStart)))) {
      throw new Error(`PARDOT_SEEDED_ACCOUNTS[${index}] needs email, a bucket from ${BUCKETS.join(', ')}, and ISO enteredAt.`);
    }
    return value as SeededAccount;
  });
}
