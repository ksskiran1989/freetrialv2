import { test, expect } from '@playwright/test';
import { NeaPayCardGeneratorPage } from '../pages/neaPayCardGeneratorPage';

test('generates a fresh Mastercard from the NEAPay page', async ({ page }) => {
  const generator = await NeaPayCardGeneratorPage.open(page.context());
  const first = await generator.generateFreshCard('MasterCard');
  const second = await generator.generateFreshCard('MasterCard');
  await generator.close();

  expect(first.cardNumber).not.toBe(second.cardNumber);
  for (const card of [first, second]) {
    expect(card.brand).toBe('MasterCard');
    expect(card.cardNumber).toMatch(/^(5[1-5]|2[2-7])\d{14}$/);
    expect(card.expirationMonth).toMatch(/^(0[1-9]|1[0-2])$/);
    expect(card.expirationYear).toMatch(/^20\d{2}$/);
    expect(card.cvv).toMatch(/^\d{3}$/);
    expect(card.cardholderName).toMatch(/\S \S/);
  }

  console.info(
    `Generated Mastercard cards ending ${first.cardNumber.slice(-4)} and ${second.cardNumber.slice(-4)}.`,
  );
});
