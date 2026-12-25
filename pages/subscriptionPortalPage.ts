import { expect, type Locator, type Page } from '@playwright/test';

export class SubscriptionPortalPage {
  readonly heading: Locator;
  readonly subscriptionStatusHeading: Locator;
  readonly freeTrialStatus: Locator;
  readonly freeTrialHeading: Locator;
  readonly daysRemaining: Locator;
  readonly activateNowButton: Locator;
  readonly cancelSubscriptionControl: Locator;
  readonly cancelDialogHeading: Locator;
  readonly continueCancellationButton: Locator;
  readonly cancellationStatus: Locator;
  readonly purchasedStatus: Locator;
  readonly noInvoicesMessage: Locator;
  private readonly assignedPlanSummary: Locator;
  private readonly subscriptionTable: Locator;
  private readonly paymentMethodsTable: Locator;
  private readonly invoicesTable: Locator;

  constructor(private readonly page: Page) {
    this.heading = page.getByRole('heading', { name: 'Subscription Portal', exact: true });
    this.subscriptionStatusHeading = page.getByRole('heading', { name: 'Subscription Status', exact: true });
    this.freeTrialStatus = page.getByText('Free Trial Active', { exact: false });
    this.freeTrialHeading = page.getByRole('heading', { name: 'You are on a Free Trial', exact: true });
    this.daysRemaining = page.getByText(/\d+\s+days?\s+remaining/);
    this.activateNowButton = page.getByRole('button', { name: 'Activate Now', exact: true });
    this.cancelSubscriptionControl = page.getByText('Cancel', { exact: true });
    this.cancelDialogHeading = page.getByRole('heading', { name: 'Cancel Subscription', exact: true });
    this.continueCancellationButton = page.getByRole('button', { name: 'Continue Cancellation', exact: true });
    // Subscription Status badge, rendered as "<span> ● <status> </span>". Exact match (whitespace is
    // normalized) so 'PAID SUBSCRIPTION STARTS ON' or the cancel dialog's text can't match.
    // Agreed definitions (match the live page): activated = 'Paid Subscription'; cancelled = 'Free Trial Cancelled'.
    this.cancellationStatus = page.getByText('● Free Trial Cancelled', { exact: true });
    this.purchasedStatus = page.getByText('● Paid Subscription', { exact: true });
    this.assignedPlanSummary = page.getByText('Plan(s) to be Assigned:', { exact: true }).locator('..');
    this.subscriptionTable = page.getByRole('table').filter({ hasText: 'SUBSCRIPTION PLAN' });
    this.paymentMethodsTable = page.getByRole('table').filter({
      has: page.getByRole('columnheader', { name: 'Card Type', exact: true }),
    });
    this.invoicesTable = page.getByRole('table').filter({ hasText: 'INVOICE NO.' });
    this.noInvoicesMessage = page.getByText('No matching invoices found.', { exact: true });
  }

  async expectVisible(): Promise<void> {
    await expect(this.heading).toBeVisible();
    // The status section renders only after the portal's subscription data loads (spinner meanwhile).
    await expect(this.subscriptionStatusHeading).toBeVisible({ timeout: 60_000 });
  }

  async expectFreeTrialSummary(expectedPlan: string): Promise<void> {
    await expect(this.freeTrialStatus).toBeVisible();
    await expect(this.freeTrialHeading).toBeVisible();
    await expect(this.daysRemaining).toBeVisible();
    await expect(this.assignedPlanSummary).toContainText(expectedPlan);
  }

  async expectActiveSubscription(expectedPlan: string): Promise<void> {
    await this.expectSubscriptionState(expectedPlan, 'Active', 'Active');
  }

  async expectSubscriptionState(
    expectedPlan: string,
    expectedStatus: string,
    expectedAutoRenew: string,
  ): Promise<void> {
    const row = this.subscriptionRow(expectedPlan);
    await expect(row).toBeVisible();
    const cells = row.getByRole('cell');
    await expect(cells).toHaveCount(5);
    await expect(cells.nth(3)).toHaveText(expectedStatus);
    await expect(cells.nth(4)).toHaveText(expectedAutoRenew);
  }

  async expectSubscriptionNotInactive(expectedPlan: string): Promise<void> {
    const row = this.subscriptionRow(expectedPlan);
    await expect(row).toBeVisible();
    const cells = row.getByRole('cell');
    await expect(cells).toHaveCount(5);
    await expect(cells.nth(3)).not.toHaveText(/^Inactive$/i);
    await expect(cells.nth(4)).not.toHaveText(/^Inactive$/i);
  }

  /**
   * Cancel opens a "Cancel Subscription – Free Trial Cancellation Request" dialog: a required reason
   * (radio, first one pre-selected), optional comments, then Keep Free Trial / Continue Cancellation.
   */
  async cancelFreeTrial(reason = 'Only needed it for a short-term trial test'): Promise<void> {
    await this.cancelSubscriptionControl.click();
    await expect(this.cancelDialogHeading).toBeVisible();
    await this.page.getByRole('radio', { name: reason, exact: true }).check();
    await this.continueCancellationButton.click();
    await expect(this.cancelDialogHeading).toBeHidden();
  }

  async expectCancellationResult(expectedPlan: string): Promise<void> {
    await expect(this.cancellationStatus).toBeVisible();
    const row = this.subscriptionRow(expectedPlan);
    await expect(row).toBeVisible();
    const cells = row.getByRole('cell');
    await expect(cells).toHaveCount(5);
    await expect(cells.nth(3)).toHaveText('Cancelled');
    await expect(cells.nth(4)).not.toHaveText(/^Inactive$/i);
    await expect(this.activateNowButton).toBeHidden();
    await expect(this.cancelSubscriptionControl).toBeHidden();
  }

  async expectPaidActivationResult(expectedPlan: string): Promise<void> {
    // After Activate Now the portal takes several seconds to process the payment before the badge changes.
    await expect(this.purchasedStatus).toBeVisible({ timeout: 60_000 });
    await expect(this.freeTrialStatus).toBeHidden();
    await this.expectSubscriptionState(expectedPlan, 'Active', 'Active');
    await this.expectInvoiceUpdated();
  }

  async expectInvoiceUpdated(): Promise<void> {
    const firstInvoiceRow = this.invoicesTable.getByRole('row').nth(1);
    await expect(firstInvoiceRow).toBeVisible();
    await expect(firstInvoiceRow).not.toContainText('No matching invoices found.');
  }

  async expectVerifiedPaymentMethod(): Promise<void> {
    const verifiedRow = this.paymentMethodsTable.getByRole('row').filter({ hasText: 'Verified' });
    await expect(verifiedRow.first()).toBeVisible({ timeout: 30_000 });
  }

  async expectNoInvoices(): Promise<void> {
    await expect(this.invoicesTable).toBeVisible();
    await expect(this.noInvoicesMessage).toBeVisible({ timeout: 30_000 });
  }

  private subscriptionRow(expectedPlan: string): Locator {
    return this.subscriptionTable.getByRole('row').filter({ hasText: expectedPlan });
  }
}
