import { test, expect } from '@playwright/test';
import { cardExpiresInTheFuture, chooseCardBrand, parseGeneratedCard } from '../pages/neaPayCardGeneratorPage';

const mastercardFront = [
  '5555 5555 5555 4444',
  '07/30',
  'Joan Byron',
];

test.describe('NEAPay test card parsing', () => {
  test('reads PAN, expiry, cardholder, and CVV from the generator card', () => {
    const card = parseGeneratedCard(mastercardFront, '573', 'MasterCard');

    expect(card).toEqual({
      brand: 'MasterCard',
      cardNumber: '5555555555554444',
      expirationMonth: '07',
      expirationYear: '2030',
      cvv: '573',
      cardholderName: 'Joan Byron',
    });
  });

  test('rejects a card number that does not match the selected brand', () => {
    expect(() => parseGeneratedCard(['4111111111111111', '07/30', 'Ada Lovelace'], '123', 'MasterCard'))
      .toThrow('The NEAPay generator returned a test card that is not a MasterCard number.');
  });

  test('rejects an incomplete generator result', () => {
    expect(() => parseGeneratedCard(['5555', '7/30', ''], '12', 'MasterCard'))
      .toThrow('The NEAPay generator did not return a complete test card.');
  });

  test('reads a Visa card and rejects a non-Visa number', () => {
    expect(parseGeneratedCard(['4111 1111 1111 1111', '07/30', 'Ada Lovelace'], '123', 'Visa').cardNumber).toBe('4111111111111111');
    expect(() => parseGeneratedCard(['5555555555554444', '07/30', 'Ada Lovelace'], '123', 'Visa'))
      .toThrow('The NEAPay generator returned a test card that is not a Visa number.');
  });

  test('picks Visa or MasterCard at random unless E2E_CARD_BRAND is set', () => {
    expect(chooseCardBrand({}, () => 0)).toBe('Visa');
    expect(chooseCardBrand({}, () => 0.99)).toBe('MasterCard');
    expect(chooseCardBrand({ E2E_CARD_BRAND: 'mastercard' }, () => 0)).toBe('MasterCard');
    expect(() => chooseCardBrand({ E2E_CARD_BRAND: 'Amex' })).toThrow('E2E_CARD_BRAND must be one of: Visa, MasterCard.');
  });

  test('accepts an expiry that is still in the future and rejects a past month', () => {
    expect(cardExpiresInTheFuture('07', '2030', new Date('2026-12-05T00:00:00Z'))).toBe(true);
    expect(cardExpiresInTheFuture('01', '2020', new Date('2026-12-05T00:00:00Z'))).toBe(false);
  });
});
