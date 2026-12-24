import test from "node:test";
import assert from "node:assert/strict";
import { normalizeString, truncateString } from "../src/lib/utils/string";
import { clamp, roundTo } from "../src/lib/utils/number";
import { chunk, unique } from "../src/lib/utils/array";
import { omit, pick } from "../src/lib/utils/object";

test("string primitives normalize and truncate", () => {
  assert.equal(normalizeString("  hello   world  "), "hello world");
  assert.equal(truncateString("abcdef", 4), "abc…");
});
test("number primitives clamp and round", () => {
  assert.equal(clamp(12, 0, 10), 10);
  assert.equal(roundTo(1.235, 2), 1.24);
});
test("array primitives preserve order", () => {
  assert.deepEqual(unique([1, 1, 2, 1]), [1, 2]);
  assert.deepEqual(chunk([1, 2, 3], 2), [[1, 2], [3]]);
});
test("object primitives pick and omit", () => {
  assert.deepEqual(pick({ a: 1, b: 2 }, ["b"]), { b: 2 });
  assert.deepEqual(omit({ a: 1, b: 2 }, ["a"]), { b: 2 });
});
import { isNonEmptyString } from "../src/lib/validations/primitives/string";
import { isFiniteNumber, isPositiveNumber } from "../src/lib/validations/primitives/number";
import { isNonEmptyArray } from "../src/lib/validations/primitives/array";
import { isPlainObject } from "../src/lib/validations/primitives/object";

test("generic validation primitives do not encode business rules", () => {
  assert.equal(isNonEmptyString("  ok "), true);
  assert.equal(isNonEmptyString("   "), false);
  assert.equal(isFiniteNumber(Number.NaN), false);
  assert.equal(isPositiveNumber(3), true);
  assert.equal(isNonEmptyArray([1]), true);
  assert.equal(isNonEmptyArray([]), false);
  assert.equal(isPlainObject({ value: 1 }), true);
  assert.equal(isPlainObject([]), false);
});
