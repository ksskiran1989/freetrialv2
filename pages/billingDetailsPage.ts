import { randomInt } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';

export interface CompanyBillingDetails {
  firstName: string;
  lastName: string;
  phone: string;
  companyName?: string;
  companyAddress: string;
  country?: string;
  state?: string;
  city: string;
  postalCode: string;
}

export class BillingDetailsPage {
  readonly heading: Locator;
  readonly countrySelect: Locator;
  readonly postalCodeInput: Locator;
  readonly termsCheckbox: Locator;
  readonly proceedButton: Locator;

  constructor(private readonly page: Page) {
    this.heading = page.getByRole('heading', { name: 'Billing Details' });
    this.countrySelect = page.getByRole('combobox').nth(0);
    this.postalCodeInput = page.getByPlaceholder('ZIP / Postal code *', { exact: true }).filter({ visible: true });
    this.termsCheckbox = page.getByRole('checkbox', { name: /I agree and accept the Terms of Use/ });
    this.proceedButton = page.getByRole('button', { name: 'Proceed to Billing' });
  }

  async expectVisible(timeout = 90_000): Promise<void> {
    await expect(this.heading).toBeVisible({ timeout });
  }

  async switchToTab(tabIndex: number): Promise<Page> {
    const tabs = this.page.context().pages();
    if (!Number.isInteger(tabIndex) || tabIndex < 0 || tabIndex >= tabs.length) {
      throw new Error(`Browser tab index ${tabIndex} is out of range. Available tabs: ${tabs.length}.`);
    }

    const tab = tabs[tabIndex];
    await tab.bringToFront();
    return tab;
  }

  async fillCompanyDetails(details: CompanyBillingDetails): Promise<void> {
    await this.page.getByPlaceholder('First Name *', { exact: true }).filter({ visible: true }).fill(details.firstName);
    await this.page.getByPlaceholder('Last Name *', { exact: true }).filter({ visible: true }).fill(details.lastName);
    await this.page.getByPlaceholder('Phone Number *', { exact: true }).filter({ visible: true }).fill(details.phone);
    if (details.companyName) {
      await this.page.getByPlaceholder('Company Name', { exact: true }).filter({ visible: true }).fill(details.companyName);
    }
    await this.page.getByPlaceholder('Company Address *', { exact: true }).filter({ visible: true }).fill(details.companyAddress);
    await expect.poll(
      async () => (await this.selectableOptions(this.countrySelect)).length > 0,
      { timeout: 30_000 },
    ).toBe(true);
    const countries = await this.selectableOptions(this.countrySelect);
    const country = details.country
      ? countries.find((option) => option.label === details.country)
      : this.randomOption(countries, 'country');
    if (!country) {
      throw new Error(`Billing country is not available in the form: ${details.country ?? 'no country choices'}.`);
    }
    await this.countrySelect.selectOption(country.value);
    await expect(this.countrySelect).toHaveValue(country.value);

    const stateSelect = this.page.getByRole('combobox').nth(1);
    const stateInput = this.page.getByPlaceholder('State *', { exact: true }).filter({ visible: true });
    if (await stateSelect.isVisible()) {
      await expect.poll(
        async () => (await this.selectableOptions(stateSelect)).length > 0 || await stateInput.isVisible(),
        { timeout: 30_000 },
      ).toBe(true);
      const states = await this.selectableOptions(stateSelect);
      if (states.length > 0) {
        const state = details.state
          ? states.find((option) => option.label === details.state)
          : this.randomOption(states, 'state');
        if (!state) {
          throw new Error(`Billing state is not available in the form: ${details.state ?? 'no state choices'}.`);
        }
        await stateSelect.selectOption(state.value);
        await expect(stateSelect).toHaveValue(state.value);
      } else if (await stateInput.isVisible()) {
        await stateInput.fill(details.state ?? `QA${randomInt(100, 1000)}`);
      } else {
        throw new Error('Billing state field has no selectable options or visible text input.');
      }
    } else if (await stateInput.isVisible()) {
      await stateInput.fill(details.state ?? `QA${randomInt(100, 1000)}`);
    } else {
      throw new Error('Billing state field is not available.');
    }
    await this.page.getByPlaceholder('City *', { exact: true }).filter({ visible: true }).fill(details.city);
    await this.postalCodeInput.fill(details.postalCode);
  }

  async acceptRecurringBillingTerms(): Promise<void> {
    const visibleCheckbox = this.termsCheckbox.filter({ visible: true });
    await visibleCheckbox.locator('..').click();
    await expect(visibleCheckbox).toBeChecked();
  }

  async proceedToPayment(): Promise<void> {
    await this.proceedButton.click();
  }

  private async selectableOptions(select: Locator): Promise<Array<{ value: string; label: string }>> {
    const options = await select.locator('option').evaluateAll((elements) =>
      elements.map((element) => {
        const option = element as HTMLOptionElement;
        return {
          value: option.value,
          label: option.label || option.textContent?.trim() || '',
          disabled: option.disabled,
        };
      }),
    );
    return options.filter((option) =>
      !option.disabled
      && option.value.trim().length > 0
      && !/^(select|choose)\b/i.test(option.label.trim()),
    );
  }

  private randomOption<T extends { value: string; label: string }>(
    options: readonly T[],
    fieldName: string,
  ): T {
    if (options.length === 0) {
      throw new Error(`No valid ${fieldName} options are available.`);
    }
    return options[randomInt(options.length)];
  }
}
