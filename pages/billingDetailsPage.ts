import { expect, type Locator, type Page } from '@playwright/test';

export interface CompanyBillingDetails {
  firstName: string;
  lastName: string;
  phone: string;
  companyName?: string;
  companyAddress: string;
  country: string;
  state: string;
  city: string;
  postalCode: string;
}

export class BillingDetailsPage {
  readonly heading: Locator;
  readonly countrySelect: Locator;
  readonly termsCheckbox: Locator;
  readonly proceedButton: Locator;

  constructor(private readonly page: Page) {
    this.heading = page.getByRole('heading', { name: 'Billing Details' });
    this.countrySelect = page.getByRole('combobox').nth(0);
    this.termsCheckbox = page.getByRole('checkbox', { name: /I agree and accept the Terms of Use/ });
    this.proceedButton = page.getByRole('button', { name: 'Proceed to Billing' });
  }

  async expectVisible(): Promise<void> {
    await expect(this.heading).toBeVisible();
  }

  async fillCompanyDetails(details: CompanyBillingDetails): Promise<void> {
    await this.page.getByPlaceholder('First Name *', { exact: true }).filter({ visible: true }).fill(details.firstName);
    await this.page.getByPlaceholder('Last Name *', { exact: true }).filter({ visible: true }).fill(details.lastName);
    await this.page.getByPlaceholder('Phone Number *', { exact: true }).filter({ visible: true }).fill(details.phone);
    if (details.companyName) {
      await this.page.getByPlaceholder('Company Name', { exact: true }).filter({ visible: true }).fill(details.companyName);
    }
    await this.page.getByPlaceholder('Company Address *', { exact: true }).filter({ visible: true }).fill(details.companyAddress);
    await this.countrySelect.selectOption({ label: details.country });

    const stateSelect = this.page.getByRole('combobox').nth(1);
    if (await stateSelect.count()) {
      await stateSelect.selectOption({ label: details.state });
    } else {
      await this.page.getByPlaceholder('State *', { exact: true }).filter({ visible: true }).fill(details.state);
    }
    await this.page.getByPlaceholder('City *', { exact: true }).filter({ visible: true }).fill(details.city);
    await this.page.getByPlaceholder('ZIP / Postal code *', { exact: true }).filter({ visible: true }).fill(details.postalCode);
  }

  async acceptRecurringBillingTerms(): Promise<void> {
    const visibleCheckbox = this.termsCheckbox.filter({ visible: true });
    await visibleCheckbox.locator('..').click();
    await expect(visibleCheckbox).toBeChecked();
  }

  async proceedToPayment(): Promise<void> {
    await this.proceedButton.click();
  }
}
