import { test, expect } from '@playwright/test';
import {
  ACTIVE_TRIAL,
  BUCKETS,
  cancellationFeedbackSchedule,
  initialState,
  missingFlags,
  parseSeededAccounts,
  parseStopBucket,
  paymentFailedSchedule,
  reminderSchedule,
  remindersDue,
  transition,
  trialEndingDue,
  trialEndingSchedule,
  type Bucket,
  type ContactState,
} from '../utils/pardotBuckets';

// Rule-model checks for the Pardot automation note (QA suite TS019–TS024). They pin down the
// expected behaviour the live inbox checks compare against; they do not read Pardot or Salesforce.

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const trialStart = Date.UTC(2026, 10, 18); // 18/11/2026, as in the suite's trial-ending cases
const day = (n: number) => trialStart + n * DAY;

function walk(buckets: Bucket[]): ContactState[] {
  const states: ContactState[] = [initialState(buckets[0])];
  for (const next of buckets.slice(1)) {
    states.push(transition(states[states.length - 1], next));
  }
  return states;
}

const signupWalk: Bucket[] = ['Email Verified', 'Billing', 'Password Pending', 'Pending Activation', 'Post Activation', 'Completed'];

test.describe('TS019 Pardot bucket model and single-bucket rule (rule model)', () => {
  test('TC117 rule model: one bucket at every signup step, previous bucket replaced', async () => {
    const states = walk(signupWalk);
    await test.step('Each step holds exactly the bucket for that step', async () => {
      expect(states.map(({ bucket }) => bucket)).toEqual(signupWalk);
    });
    await test.step('The walk ends in Completed', async () => {
      expect(states[states.length - 1].bucket).toBe('Completed');
    });
  });

  test('TC118 rule model: Billing -> Password Pending -> Pending Activation, one Lead throughout', async () => {
    const [billing, passwordPending, pendingActivation] = walk(['Billing', 'Password Pending', 'Pending Activation']);
    expect(billing.leadCreated).toBe(true);
    expect(passwordPending.bucket).toBe('Password Pending');
    expect(passwordPending.leadCreated).toBe(true);
    expect(pendingActivation.bucket).toBe('Pending Activation');
  });

  test('TC119 rule model: Active Trial covers buckets 3 to 6 only', async () => {
    expect(ACTIVE_TRIAL).toEqual(['Password Pending', 'Pending Activation', 'Post Activation', 'Completed']);
    for (const bucket of BUCKETS) {
      await test.step(`${bucket}`, async () => {
        expect(initialState(bucket).activeTrial).toBe(ACTIVE_TRIAL.includes(bucket));
      });
    }
  });

  test('TC120 rule model: Purchased adds Ever Purchased and leaves Active Trial', async () => {
    const purchased = transition(initialState('Completed'), 'Purchased');
    expect(purchased.everPurchased).toBe(true);
    expect(purchased.activeTrial).toBe(false);
  });

  test('TC121 rule model: Payment Failed adds Ever Purchased, not in Active Trial', async () => {
    for (const from of ['Billing', 'Completed'] as const) {
      await test.step(`From ${from}`, async () => {
        const failed = transition(initialState(from), 'Payment Failed');
        expect(failed.bucket).toBe('Payment Failed');
        expect(failed.everPurchased).toBe(true);
        expect(failed.activeTrial).toBe(false);
      });
    }
  });

  test('TC122 rule model: Ever Purchased survives a later cancellation', async () => {
    const cancelled = transition(transition(initialState('Completed'), 'Purchased'), 'Cancellation');
    expect(cancelled.bucket).toBe('Cancellation');
    expect(cancelled.everPurchased).toBe(true);
  });

  test('TC123 rule model: trial cancellation does not add Ever Purchased', async () => {
    const cancelled = transition(initialState('Completed'), 'Cancellation');
    expect(cancelled.bucket).toBe('Cancellation');
    expect(cancelled.everPurchased).toBe(false);
  });
});

test.describe('TS020 Lead Creation robot (rule model)', () => {
  test('TC124 rule model: no Lead at Email Verified', async () => {
    expect(initialState('Email Verified').leadCreated).toBe(false);
  });

  test('TC125 rule model: Lead created when the contact reaches Billing', async () => {
    expect(transition(initialState('Email Verified'), 'Billing').leadCreated).toBe(true);
  });

  test('TC128 rule model: Lead stays created across later buckets', async () => {
    const states = walk([...signupWalk, 'Purchased']).slice(1);
    expect(states.every(({ leadCreated }) => leadCreated)).toBe(true);
  });

  test('TC129 rule model: card decline after Billing keeps the Lead and moves to Payment Failed', async () => {
    const failed = transition(transition(initialState('Email Verified'), 'Billing'), 'Payment Failed');
    expect(failed.bucket).toBe('Payment Failed');
    expect(failed.leadCreated).toBe(true);
  });
});

test.describe('TS021 Step reminder robots, buckets 1 to 5 (rule model)', () => {
  const enteredAt = day(0);

  for (const [id, bucket] of [
    ['TC130', 'Email Verified'],
    ['TC131', 'Billing'],
    ['TC132', 'Password Pending'],
    ['TC133', 'Pending Activation'],
    ['TC134', 'Post Activation'],
  ] as const) {
    test(`${id} rule model: ${bucket} reminders at day 1 and day 2, none after`, async () => {
      expect(reminderSchedule(bucket)).toEqual([1 * DAY, 2 * DAY]);
      expect(remindersDue(bucket, enteredAt, enteredAt + 1 * DAY - 1)).toBe(0);
      expect(remindersDue(bucket, enteredAt, enteredAt + 1 * DAY)).toBe(1);
      expect(remindersDue(bucket, enteredAt, enteredAt + 2 * DAY)).toBe(2);
      expect(remindersDue(bucket, enteredAt, enteredAt + 3 * DAY)).toBe(2);
    });
  }

  test('TC135 rule model: reminders stop when the contact moves on', async () => {
    const movedOn = enteredAt + 1.5 * DAY;
    await test.step('Billing sends reminder 1 only', async () => {
      expect(remindersDue('Billing', enteredAt, enteredAt + 3 * DAY, movedOn)).toBe(1);
    });
    await test.step('Password Pending reminder 1 is timed from entering that bucket', async () => {
      expect(remindersDue('Password Pending', movedOn, movedOn + 1 * DAY - 1)).toBe(0);
      expect(remindersDue('Password Pending', movedOn, movedOn + 1 * DAY)).toBe(1);
    });
  });

  test('TC136 rule model: no step reminders for Completed, Purchased, Cancellation or Payment Failed', async () => {
    for (const bucket of ['Completed', 'Purchased', 'Cancellation', 'Payment Failed'] as const) {
      await test.step(bucket, async () => {
        expect(reminderSchedule(bucket)).toEqual([]);
        expect(remindersDue(bucket, enteredAt, enteredAt + 2 * DAY)).toBe(0);
      });
    }
  });

  test('TC137 rule model: Email Verified gets both reminders and no Lead', async () => {
    expect(remindersDue('Email Verified', enteredAt, enteredAt + 2 * DAY)).toBe(2);
    expect(initialState('Email Verified').leadCreated).toBe(false);
  });
});

test.describe('TS022 Trial Ending robot (rule model)', () => {
  const always = (bucket: Bucket) => () => bucket;

  test('TC138 rule model: "ends in 7 days" on day 23 (11/12/2026)', async () => {
    const [sevenDay] = trialEndingSchedule(trialStart);
    expect(sevenDay).toEqual({ email: 'ends-in-7-days', at: Date.UTC(2026, 11, 11) });
    expect(trialEndingDue(trialStart, day(23), always('Completed'))).toEqual(['ends-in-7-days']);
  });

  test('TC139 rule model: "ends in 2 days" on day 28 (16/12/2026)', async () => {
    const [, twoDay] = trialEndingSchedule(trialStart);
    expect(twoDay).toEqual({ email: 'ends-in-2-days', at: Date.UTC(2026, 11, 16) });
    expect(trialEndingDue(trialStart, day(28), always('Completed'))).toEqual(['ends-in-7-days', 'ends-in-2-days']);
  });

  test('TC140 rule model: purchase on day 25 stops the day 28 email', async () => {
    const bucketAt = (time: number): Bucket => (time >= day(25) ? 'Purchased' : 'Completed');
    expect(trialEndingDue(trialStart, day(28), bucketAt)).toEqual(['ends-in-7-days']);
  });

  test('TC141 rule model: cancellation on day 24 stops the day 28 email', async () => {
    const bucketAt = (time: number): Bucket => (time >= day(24) ? 'Cancellation' : 'Completed');
    expect(trialEndingDue(trialStart, day(28), bucketAt)).toEqual(['ends-in-7-days']);
  });

  test('TC142 rule model: no trial-ending email outside Active Trial', async () => {
    for (const bucket of ['Email Verified', 'Billing', 'Payment Failed'] as const) {
      await test.step(bucket, async () => {
        expect(trialEndingDue(trialStart, day(28), always(bucket))).toEqual([]);
      });
    }
  });

  test('TC143 rule model: each milestone email is due once', async () => {
    const due = trialEndingDue(trialStart, day(29), always('Completed'));
    expect(due).toEqual(['ends-in-7-days', 'ends-in-2-days']);
    expect(new Set(due).size).toBe(due.length);
  });

  test('TC155 rule model: activation on day 22 stops both trial-ending emails', async () => {
    const bucketAt = (time: number): Bucket => (time >= day(22) ? 'Purchased' : 'Completed');
    const purchased = transition(initialState('Completed'), 'Purchased');
    expect(purchased.activeTrial).toBe(false);
    expect(purchased.everPurchased).toBe(true);
    expect(trialEndingDue(trialStart, day(28), bucketAt)).toEqual([]);
  });
});

test.describe('TS023 Cancellation feedback robot, coming soon (rule model)', () => {
  test('TC144/TC145 rule model: feedback at 2 hours and 14 days after a trial cancellation', async () => {
    expect(cancellationFeedbackSchedule(transition(initialState('Completed'), 'Cancellation'))).toEqual([2 * HOUR, 14 * DAY]);
  });

  test('TC146 rule model: Ever Purchased contact who cancels gets no feedback emails', async () => {
    const state = transition(transition(initialState('Completed'), 'Purchased'), 'Cancellation');
    expect(cancellationFeedbackSchedule(state)).toEqual([]);
  });

  test('TC147 rule model: Payment Failed then cancel gets no feedback emails', async () => {
    const state = transition(transition(initialState('Billing'), 'Payment Failed'), 'Cancellation');
    expect(cancellationFeedbackSchedule(state)).toEqual([]);
  });
});

test.describe('TS024 Payment Failed robot, coming soon (rule model)', () => {
  test('TC148 rule model: decline at Billing moves to Payment Failed and Ever Purchased', async () => {
    const state = transition(initialState('Billing'), 'Payment Failed');
    expect(state.bucket).toBe('Payment Failed');
    expect(state.everPurchased).toBe(true);
  });

  test('TC149-TC151 rule model: notices at 1 hour, 7 days and 23 days', async () => {
    expect(paymentFailedSchedule('Payment Failed')).toEqual([1 * HOUR, 7 * DAY, 23 * DAY]);
  });

  test('TC152 rule model: no notices without a declined card', async () => {
    expect(paymentFailedSchedule('Billing')).toEqual([]);
    expect(paymentFailedSchedule('Completed')).toEqual([]);
  });

  test('TC153 rule model: notice timer starts at the decline, not at sign-up', async () => {
    const declinedAt = day(5);
    const [firstNotice] = paymentFailedSchedule('Payment Failed').map((offset) => declinedAt + offset);
    expect(firstNotice).toBe(day(5) + 1 * HOUR);
  });
});

test.describe('Workflow stop bucket selector (E2E_STOP_AT_BUCKET)', () => {
  test('unset runs the full workflow; E2E_STOP_AT_PASSWORD stays an alias', async () => {
    expect(parseStopBucket({})).toBe('completed');
    expect(parseStopBucket({ E2E_STOP_AT_PASSWORD: 'true' })).toBe('password-pending');
    expect(parseStopBucket({ E2E_STOP_AT_BUCKET: ' Billing ' })).toBe('billing');
  });

  test('unknown slug and payment-failed fail before any account is created', async () => {
    expect(() => parseStopBucket({ E2E_STOP_AT_BUCKET: 'card' })).toThrow('E2E_STOP_AT_BUCKET must be one of: email-verified, billing,');
    expect(() => parseStopBucket({ E2E_STOP_AT_BUCKET: 'payment-failed' })).toThrow('needs a declining test card');
  });

  test('email-verified needs no flags; billing needs only recurring-terms consent', async () => {
    expect(missingFlags('email-verified', {})).toEqual([]);
    expect(missingFlags('billing', {})).toEqual(['ACCEPT_RECURRING_TERMS']);
    expect(missingFlags('billing', { ACCEPT_RECURRING_TERMS: 'true' })).toEqual([]);
  });

  test('later buckets add payment, password and portal opt-ins', async () => {
    expect(missingFlags('password-pending', {})).toEqual(['QA_PAYMENT_TEST_MODE', 'ACCEPT_RECURRING_TERMS']);
    expect(missingFlags('completed', {})).toEqual(['QA_PAYMENT_TEST_MODE', 'ACCEPT_RECURRING_TERMS', 'E2E_PASSWORD']);
    expect(missingFlags('purchased', {})).toContain('PORTAL_ALLOW_PAID_CONVERSION');
    expect(missingFlags('cancellation', {})).toContain('PORTAL_ALLOW_CANCELLATION');
  });

  test('seeded accounts parse and reject unknown buckets', async () => {
    expect(parseSeededAccounts('[{"email":"kiran0101010101@setumail.com","bucket":"Billing","enteredAt":"2026-12-12T06:00:00Z"}]'))
      .toEqual([{ email: 'kiran0101010101@setumail.com', bucket: 'Billing', enteredAt: '2026-12-12T06:00:00Z' }]);
    expect(() => parseSeededAccounts('[{"email":"a@setumail.com","bucket":"Card","enteredAt":"2026-12-12"}]')).toThrow('PARDOT_SEEDED_ACCOUNTS[0]');
  });
});
