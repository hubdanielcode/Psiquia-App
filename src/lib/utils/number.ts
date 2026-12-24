/** Restricts a number to an inclusive range. */
export function clamp(value: number, min: number, max: number): number {
  if (min > max) throw new RangeError("min must be less than or equal to max");
  return Math.min(Math.max(value, min), max);
}
/** Rounds a number to a fixed number of decimal places. */
export function roundTo(value: number, decimals = 0): number {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 100) throw new RangeError("decimals must be an integer between 0 and 100");
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}
