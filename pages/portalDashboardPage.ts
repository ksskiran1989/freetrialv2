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
    await expect(this.planDetailsHeading).toBeVisible({ timeout: 60_000 });
  }

  async expectPlanVisible(planName: string): Promise<void> {
    await expect(this.page.getByRole('rowheader', { name: planName, exact: true })).toBeVisible();
  }

  async completePersonalizationIfPresent(): Promise<void> {
    const dialog = this.page.getByRole('dialog');
    await expect.poll(
      async () => (await dialog.isVisible()) || (await this.planDetailsHeading.isVisible()),
      { timeout: 60_000 },
    ).toBe(true);

    if (!(await dialog.isVisible())) {
      return;
    }

    const scope = dialog;
    const personalChoice = scope.getByText('Personal', { exact: true }).first();
    const businessChoice = scope.getByText('Business', { exact: true }).first();
    const hasPersonal = await personalChoice.isVisible();
    const hasBusiness = await businessChoice.isVisible();
    const contactReasonOption = scope.getByRole('option', { name: 'Select Contact Reason', exact: true });
    const isContactStep = (await contactReasonOption.count()) > 0;

    if (!isContactStep && hasPersonal !== hasBusiness) {
      throw new Error('The dashboard personalization form showed only one account-type choice.');
    }

    if (!isContactStep && hasPersonal && hasBusiness) {
      const selectedType = Math.random() < 0.5 ? 'Personal' : 'Business';
      await scope.getByText(selectedType, { exact: true }).first().click();
      await this.selectRandomDropdownValues(scope);

      // The app pre-fills Phone Number with a truncated value it then rejects as "Phone number is required".
      const phoneInput = scope.getByRole('textbox', { name: 'Phone Number', exact: true });
      if (await phoneInput.isVisible()) {
        const phone = String(Math.floor(2_000_000_000 + Math.random() * 7_999_999_999));
        await phoneInput.fill(phone);
        await expect(phoneInput).not.toHaveValue('');
      }

      const nextButton = scope.getByRole('button', { name: /next/i }).first();
      await expect(nextButton).toBeEnabled();
      await nextButton.click();
      await expect(contactReasonOption).toHaveCount(1);
    } else if (!isContactStep) {
      return;
    }

    await this.selectRandomDropdownValues(scope);

    const textboxes = scope.getByRole('textbox');
    for (const textbox of await textboxes.all()) {
      if (await textbox.isVisible() && await textbox.isEnabled()) {
        await textbox.fill('QA dashboard personalization');
      }
    }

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
    await expect(this.planDetailsHeading).toBeVisible({ timeout: 60_000 });
  }

  async openBilling(): Promise<void> {
    // Right after sign-in the menu can ignore the first click while the dashboard finishes initializing.
    await expect(async () => {
      await this.billingMenuItem.click();
      await expect(this.page).toHaveURL(/\/Billing\/Dashboard$/, { timeout: 5_000 });
    }).toPass({ timeout: 30_000 });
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
        const selectedLabelText = selectedLabel.trim();
        const isPlaceholder = isPlaceholderLabel(selectedLabelText);
        const selectedIsOther = /^other\b/i.test(selectedLabelText);
        if (selectedLabelText && !isPlaceholder && !selectedIsOther) {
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
        const availableChoices = options.filter((option) =>
          !option.disabled
          && option.value.trim().length > 0
          && !isPlaceholderLabel(option.label.trim()),
        );
        const standardChoices = availableChoices.filter((option) => !/^other\b/i.test(option.label.trim()));
        if (selectedIsOther && standardChoices.length === 0) {
          continue;
        }
        const choices = standardChoices.length > 0 ? standardChoices : availableChoices;
        if (choices.length === 0) {
          continue;
        }

        const choice = choices[Math.floor(Math.random() * choices.length)];
        await dropdown.selectOption(choice.value);
        await expect(dropdown).toHaveValue(choice.value);
        selectedAnOption = true;
      }

      if (!selectedAnOption) {
        break;
      }
    }

    const incompleteFields: number[] = [];
    for (let index = 0; index < dropdownCount; index += 1) {
      const dropdown = dropdowns.nth(index);
      if (!(await dropdown.isVisible()) || !(await dropdown.isEnabled())) {
        continue;
      }
      const selectedLabel = (await dropdown.locator('option:checked').textContent() ?? '').trim();
      if (!selectedLabel || isPlaceholderLabel(selectedLabel)) {
        incompleteFields.push(index + 1);
      }
    }
    if (incompleteFields.length > 0) {
      throw new Error(`Could not select values for visible dashboard fields: ${incompleteFields.join(', ')}.`);
    }
  }
}

/** Prompt rows such as "Select Industry" or "Where are you primarily located?" are not real choices. */
function isPlaceholderLabel(label: string): boolean {
  return /^(select|choose)\b/i.test(label) || label.endsWith('?');
}
