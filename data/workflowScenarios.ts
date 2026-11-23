export type UserState = 'brand-new' | 'existing-paid' | 'active-v1-v2-trial' | 'expired-v1-v2-trial';
export type SubscriptionState = 'Pending Activation' | 'Post Activation' | 'Completed' | 'Purchased' | 'Cancellation';

export const userStateScenarios: ReadonlyArray<{ id: string; state: UserState }> = [
  { id: 'TS006', state: 'brand-new' },
  { id: 'TS007', state: 'existing-paid' },
  { id: 'TS008', state: 'active-v1-v2-trial' },
  { id: 'TS009', state: 'expired-v1-v2-trial' },
];

export const products = ['RMail', 'RSign', 'RDocs'] as const;
export const planTiers = ['Personal', 'Standard', 'Business'] as const;

export const billingScenarioIds = ['TS013', 'TS014', 'TS015', 'TS016', 'TS017', 'TS018'] as const;

export const lifecycleStates: readonly SubscriptionState[] = [
  'Pending Activation',
  'Post Activation',
  'Completed',
  'Purchased',
  'Cancellation',
];
