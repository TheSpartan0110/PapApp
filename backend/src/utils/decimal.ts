import { Decimal } from 'decimal.js';

Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

export type DecimalInput = Decimal | string | number;

export function D(value: DecimalInput | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') {
    return new Decimal(0);
  }
  return new Decimal(value.toString());
}

export function roundMoney(value: DecimalInput): Decimal {
  return D(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function roundBultos(value: DecimalInput): Decimal {
  return D(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function roundUnitPrice(value: DecimalInput): Decimal {
  return D(value).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
}

export function toMoneyString(value: DecimalInput): string {
  return roundMoney(value).toFixed(2);
}

export function toBultosString(value: DecimalInput): string {
  return roundBultos(value).toFixed(2);
}

export function toUnitPriceString(value: DecimalInput): string {
  return roundUnitPrice(value).toFixed(4);
}
