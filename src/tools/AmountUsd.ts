/** "250", "19.9" or "19.99" to US cents, exactly: no floating point on the way. Null for anything else. */
export function centsOf(amountUsd: string): number | null {
  return minorUnitsOf(amountUsd, 2);
}

/** The most digits an amount has in its smallest unit: the API takes up to 10^15, and a number holds these exactly. */
export const MAX_AMOUNT_DIGITS = 15;

/** "49.99" with exponent 2 to 4999, "1500" with exponent 0 to 1500, exactly. Null for anything else, more decimals or digits included. */
export function minorUnitsOf(amount: string, exponent: number): number | null {
  const match = /^(\d{1,15})(?:\.(\d+))?$/.exec(amount.trim());
  if (match === null) return null;
  const [, whole = '0', fraction = ''] = match;
  if (fraction.length > exponent) return null;
  const units = BigInt(`${whole}${fraction.padEnd(exponent, '0')}`);
  return units.toString().length > MAX_AMOUNT_DIGITS ? null : Number(units);
}

/** 4999 with exponent 2 to "49.99", 1500 with exponent 0 to "1500". */
export function decimalOf(minorUnits: number, exponent: number): string {
  if (exponent === 0) return String(minorUnits);
  const scale = 10 ** exponent;
  return `${Math.trunc(minorUnits / scale)}.${String(minorUnits % scale).padStart(exponent, '0')}`;
}

/** Millionths of a dollar ("431200000") to dollars ("431.20"), exactly: at least two decimals, more only when they are not zero. */
export function usdOfMicros(micros: string | bigint): string {
  const value = BigInt(micros);
  const fraction = (value % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '').padEnd(2, '0');
  return `${value / 1_000_000n}.${fraction}`;
}

export function usdOf(cents: number): string {
  return decimalOf(cents, 2);
}

/** Token base units ("19990000") with the token's decimals (6) to a decimal ("19.99"), exactly: trailing zeros of the fraction dropped. */
export function tokenAmountOf(units: string, decimals: number): string {
  const value = BigInt(units);
  if (decimals === 0) return value.toString();
  const scale = 10n ** BigInt(decimals);
  const fraction = (value % scale).toString().padStart(decimals, '0').replace(/0+$/, '');
  return fraction === '' ? (value / scale).toString() : `${value / scale}.${fraction}`;
}
