/** True when a value is an array with at least one item. */
export function isNonEmptyArray<T>(value: readonly T[] | unknown): value is readonly [T, ...T[]] {
  return Array.isArray(value) && value.length > 0;
}
