/**
 * Pure patient normalization and serialization helpers.
 * Safe for reuse across `patients` and `appointments` without circular imports.
 */
export function normalizePatientNameKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}
