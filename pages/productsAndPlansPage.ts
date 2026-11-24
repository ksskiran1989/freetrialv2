import { expect, type Locator, type Page } from '@playwright/test';

export type Product = 'RMail' | 'RSign' | 'RDocs';
export type PlanTier = 'Personal' | 'Standard' | 'Business';
export type BillingPeriod = 'Monthly' | 'Annually';

const productOrder: Product[] = ['RMail', 'RSign', 'RDocs'];
const planOrder: PlanTier[] = ['Personal', 'Standard', 'Business'];

export class ProductsAndPlansPage {
  readonly heading: Locator;
  readonly productTabs: Locator;
  readonly planHeadings: Locator;
  readonly addToCartButtons: Locator;
  readonly saveAndContinueButton: Locator;

  constructor(private readonly page: Page) {
    this.heading = page.getByRole('heading', { name: 'Choose your plan and start your 30-day free trial' });
    this.productTabs = page.getByRole('tab');
    this.planHeadings = page.getByRole('heading', { level: 2 });
    this.addToCartButtons = page.getByRole('button', { name: 'Add to cart', exact: true });
    this.saveAndContinueButton = page.getByRole('button', { name: 'Save and Continue' });
  }

  async expectVisible(timeout = 90_000): Promise<void> {
    await expect(this.heading).toBeVisible({ timeout });
    await expect(this.productTabs).toHaveCount(3, { timeout });
    await expect(this.planHeadings).toHaveCount(3, { timeout });
  }

  async selectProduct(product: Product): Promise<void> {
    const tab = this.productTabs.nth(productOrder.indexOf(product));
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
  }

  async selectBillingPeriod(period: BillingPeriod): Promise<void> {
    const pattern = period === 'Monthly'
      ? /\bmonthly\b|\bper month\b/i
      : /\bannually\b|\bannual\b|\byearly\b|\bper year\b/i;
    const radio = this.page.getByRole('radio', { name: pattern }).filter({ visible: true }).first();
    if (await radio.count()) {
      await radio.check();
      return;
    }

    const checkbox = this.page.getByRole('checkbox', { name: pattern }).filter({ visible: true }).first();
    if (await checkbox.count()) {
      await checkbox.check();
      return;
    }

    for (const control of [
      this.page.getByRole('button', { name: pattern }).filter({ visible: true }).first(),
      this.page.getByRole('tab', { name: pattern }).filter({ visible: true }).first(),
    ]) {
      if (await control.count()) {
        await control.click();
        return;
      }
    }

    const selects = this.page.getByRole('combobox');
    for (let index = 0; index < await selects.count(); index += 1) {
      const select = selects.nth(index);
      const option = select.getByRole('option', { name: pattern }).first();
      if (!(await option.count())) {
        continue;
      }
      const value = await option.getAttribute('value');
      const label = (await option.textContent())?.trim();
      if (value) {
        await select.selectOption(value);
        await expect(select).toHaveValue(value);
      } else if (label) {
        await select.selectOption({ label });
      } else {
        throw new Error(`Billing-period option "${period}" has no selectable value or label.`);
      }
      return;
    }

    throw new Error(`The plan page has no selectable ${period} billing-period control.`);
  }

  async addPlan(plan: PlanTier): Promise<void> {
    await this.addToCartButtons.nth(planOrder.indexOf(plan)).click();
  }

  async continue(): Promise<void> {
    await this.saveAndContinueButton.click();
  }
}
