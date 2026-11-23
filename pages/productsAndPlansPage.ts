import { expect, type Locator, type Page } from '@playwright/test';

export type Product = 'RMail' | 'RSign' | 'RDocs';
export type PlanTier = 'Personal' | 'Standard' | 'Business';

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

  async addPlan(plan: PlanTier): Promise<void> {
    await this.addToCartButtons.nth(planOrder.indexOf(plan)).click();
  }

  async continue(): Promise<void> {
    await this.saveAndContinueButton.click();
  }
}
