/** Returns the first occurrence of each value, preserving insertion order. */
export function unique<T>(items: readonly T[]): T[] {
  return [...new Set(items)];
}
/** Splits an array into consecutive chunks of the requested size. */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  if (!Number.isInteger(size) || size <= 0) throw new RangeError("size must be a positive integer");
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}
