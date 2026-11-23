import { expect, type Locator, type Page } from '@playwright/test';

export class PortalDashboardPage {
  readonly dashboardLink: Locator;
  readonly billingMenuItem: Locator;
  readonly planDetailsHeading: Locator;
  readonly productHeadings: Locator[];

  constructor(private readonly page: Page) {
    this.dashboardLink = page.getByRole('link', { name: /Dashboard/ });
    this.billingMenuItem = page.getByText('Billing', { exact: true });
    this.planDetailsHeading = page.getByRole('heading', { name: 'Plan Details', exact: true });
    this.productHeadings = [
      page.getByRole('heading', { name: 'RMail: Encrypt Email & More', exact: true }),
      page.getByRole('heading', { name: 'RDocs: Document Security', exact: true }),
      page.getByRole('heading', { name: 'RSign: E-Sign Made Simple', exact: true }),
    ];
  }

  async expectVisible(): Promise<void> {
    await expect(this.dashboardLink).toBeVisible();
    await expect(this.billingMenuItem).toBeVisible();
    await expect(this.planDetailsHeading).toBeVisible();
  }

  async expectPlanVisible(planName: string): Promise<void> {
    await expect(this.page.getByRole('rowheader', { name: planName, exact: true })).toBeVisible();
  }

  async completePersonalizationIfPresent(): Promise<void> {
    const dialog = this.page.getByRole('dialog');
    const scope = (await dialog.count()) > 0 ? dialog : this.page.locator('body');
    const personalChoice = scope.getByText('Personal', { exact: true }).first();
    const businessChoice = scope.getByText('Business', { exact: true }).first();
    const hasPersonal = await personalChoice.isVisible();
    const hasBusiness = await businessChoice.isVisible();
    const contactReason = scope.getByText('Contact Reason', { exact: true });

    if (hasPersonal !== hasBusiness) {
      throw new Error('The dashboard personalization form showed only one account-type choice.');
    }

    if (hasPersonal && hasBusiness) {
      const selectedType = Math.random() < 0.5 ? 'Personal' : 'Business';
      await scope.getByText(selectedType, { exact: true }).first().click();
      await this.selectRandomDropdownValues(scope);

      const nextButton = scope.getByRole('button', { name: /next/i }).first();
      await expect(nextButton).toBeEnabled();
      await nextButton.click();
      await expect(contactReason).toBeVisible();
    } else if (!(await contactReason.isVisible())) {
      return;
    }

    await this.selectRandomDropdownValues(scope);

    const termsCheckbox = scope.getByRole('checkbox', { name: /terms/i });
    if (await termsCheckbox.count()) {
      if (!(await termsCheckbox.isChecked())) {
        await termsCheckbox.locator('..').click();
      }
      await expect(termsCheckbox).toBeChecked();
    }

    const submitButton = scope.getByRole('button', { name: /submit/i }).last();
    await expect(submitButton).toBeEnabled();
    await submitButton.click();
    await expect(this.planDetailsHeading).toBeVisible();
  }

  async openBilling(): Promise<void> {
    await this.billingMenuItem.click();
    await expect(this.page).toHaveURL(/\/Billing\/Dashboard$/);
  }

  private async selectRandomDropdownValues(scope: Locator): Promise<void> {
    const dropdowns = scope.getByRole('combobox');
    const dropdownCount = await dropdowns.count();

    for (let pass = 0; pass < dropdownCount; pass += 1) {
      let selectedAnOption = false;
      for (let index = 0; index < dropdownCount; index += 1) {
        const dropdown = dropdowns.nth(index);
        if (!(await dropdown.isVisible()) || !(await dropdown.isEnabled())) {
          continue;
        }

        const selectedLabel = await dropdown.locator('option:checked').textContent() ?? '';
        if (selectedLabel.trim() && !/^(select|choose)\b/i.test(selectedLabel.trim())) {
          continue;
        }

        const options = await dropdown.locator('option').evaluateAll((elements) =>
          elements.map((element) => {
            const option = element as HTMLOptionElement;
            return {
              value: option.value,
              label: option.label || option.textContent?.trim() || '',
              disabled: option.disabled,
            };
          }),
        );
        const choices = options.filter((option) =>
          !option.disabled
          && option.value.trim().length > 0
          && !/^(select|choose)\b/i.test(option.label.trim()),
        );
        if (choices.length === 0) {
          continue;
        }

        const choice = choices[Math.floor(Math.random() * choices.length)];
        await dropdown.selectOption(choice.value);
        selectedAnOption = true;
      }

      if (!selectedAnOption) {
        break;
      }
    }
  }
}
