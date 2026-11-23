import { test, expect } from '../fixtures/test';
import { emailValidationMatrix } from '../data/emailValidationMatrix';
import { normalizeEmailForDeduplication } from '../utils/emailNormalization';

test.describe('Email capture — browser-side validation', () => {
  for (const scenario of emailValidationMatrix) {
    test(`${scenario.id}: ${scenario.label} (no form submission)`, async ({ pages }) => {
      await test.step('Open the observed free-trial email capture form', async () => {
        await pages.emailCapture.goto();
        await pages.emailCapture.expectVisible();
      });

      await test.step('Check value and native browser validity without submitting', async () => {
        await pages.emailCapture.fillEmail(scenario.value);
        const validity = await pages.emailCapture.nativeValidity();
        expect((await pages.emailCapture.emailInput.inputValue()).trim()).toBe(scenario.value.trim());

        if (scenario.expectedBrowserValidity === 'missing') {
          expect(validity.valueMissing).toBe(true);
        } else if (scenario.expectedBrowserValidity === 'type-mismatch') {
          expect(validity.typeMismatch).toBe(true);
        } else if (scenario.expectedBrowserValidity === 'invalid') {
          expect(validity.valid).toBe(false);
        } else {
          expect(validity.typeMismatch).toBe(false);
        }
      });
    });
  }
});

test.describe('Gmail alias comparison utility', () => {
  test('normalizes dot, plus-tag, and googlemail aliases for deduplication only', async () => {
    await test.step('Compare aliases with the dedicated normalization helper', async () => {
      expect(normalizeEmailForDeduplication('First.Last+trial@gmail.com'))
        .toBe(normalizeEmailForDeduplication('firstlast@googlemail.com'));
    });

    await test.step('Preserve non-Gmail plus addressing and dots', async () => {
      expect(normalizeEmailForDeduplication('First.Last+trial@example.com'))
        .toBe('First.Last+trial@example.com');
    });
  });
});
