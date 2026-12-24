/** Creates a shallow copy without the selected own properties. */
export function omit<T extends Record<PropertyKey, unknown>, K extends keyof T>(value: T, keys: readonly K[]): Omit<T, K> {
  const result = { ...value };
  for (const key of keys) delete result[key];
  return result;
}
/** Creates a shallow object containing only the selected own properties. */
export function pick<T extends Record<PropertyKey, unknown>, K extends keyof T>(value: T, keys: readonly K[]): Pick<T, K> {
  const result = {} as Pick<T, K>;
  for (const key of keys) if (Object.prototype.hasOwnProperty.call(value, key)) result[key] = value[key];
  return result;
}
