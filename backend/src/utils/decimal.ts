import { Decimal } from 'decimal.js';

Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

export function toDecimal(value: Decimal.Value): Decimal {
  return new Decimal(value);
}

export function round2(value: Decimal.Value): string {
  return new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

export function decimalToNumber(value: unknown): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'number') return value;
  return new Decimal(String(value)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

export function decimalOrNullToNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  return decimalToNumber(value);
}
