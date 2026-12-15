import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dimensionRange,
  embedding,
  formatRange,
  scaleCoordinate,
  scalePosition,
  sourceExponentRange,
  sourceOrderRange,
  targetExponentRange,
  targetOrderRange,
} from "../assets/ts/sobolev_embedding_rule.ts";

const one = [1, 1];
const two = [2, 1];
const infinity = [1, 0];
const defaults = { k: 1, q: two, ℓ: 0, p: [6, 1], n: 3 };

const cases = [
  ["equal orders, equal exponents", { ℓ: 1, p: two }, true, true],
  ["equal orders cannot gain integrability", { ℓ: 1 }, false],
  ["lower integrability through finite volume", { ℓ: 1, p: one }, true, true],
  ["lower order and integrability through the basic inclusions", { p: one }, true, true],
  ["higher target order even with lower integrability", { ℓ: 2, p: one }, false],
  ["finite target from an infinity source", { ℓ: 1, q: infinity }, true, true],
  ["both exponents infinity at equal orders", { ℓ: 1, q: infinity, p: infinity }, true, true],
  ["finite critical equality", {}, true],
  ["fractional finite critical equality", { q: [3, 2], p: [5, 2], n: 5, k: 2 }, true],
  ["above the finite target cutoff", { p: [8, 1] }, false],
  ["below the finite target cutoff", { p: [5, 1] }, true],
  ["finite target in the critical case", { p: [24, 1], n: 2 }, true],
  ["ordinary critical infinity", { p: infinity, n: 2 }, false],
  ["supercritical infinity", { p: infinity, n: 1 }, true],
  ["q = 1 critical infinity endpoint", { q: one, p: infinity, ℓ: 1, k: 4 }, true],
  ["q = 1 below the infinity threshold", { q: one, p: infinity, k: 2 }, false],
];

for (const [name, parameters, holds, trivial = false] of cases) {
  test(name, () => {
    const result = embedding({ ...defaults, ...parameters });
    assert.equal(result.holds, holds);
    assert.equal(result.trivial ?? false, trivial);
  });
}

test("gives an exact target cutoff between slider stops", () => {
  const range = targetExponentRange({ ...defaults, n: 5, q: [3, 1] });
  assert.equal(formatRange("p", range), "Exact range 1 ≤ p ≤ 15/2.");
  const stops = [
    [6, 1],
    [8, 1],
  ].map(scaleCoordinate);
  // 1/(15/2) is four fifths of the way from 1/6 to 1/8.
  assert.ok(Math.abs(scalePosition(scaleCoordinate(range.interval.max), stops) - 0.8) < 1e-10);
});

test("reports open source and target thresholds at ordinary critical infinity", () => {
  const parameters = { ...defaults, n: 2, p: infinity };
  const lower = sourceExponentRange(parameters);
  const upper = targetExponentRange(parameters);
  assert.equal(formatRange("q", lower), "Exact range 2 < q ≤ ∞.");
  assert.equal(lower.interval.open, "min");
  assert.equal(formatRange("p", upper), "Exact range 1 ≤ p < ∞.");
  assert.equal(upper.interval.open, "max");
  assert.equal(scalePosition(scaleCoordinate(upper.interval.max), [-1 / 24, 0]), 1);
});

test("includes endpoints at q = 1 critical infinity and at equal infinity orders", () => {
  const endpoint = { ...defaults, k: 3, q: one, p: infinity };
  assert.equal(formatRange("q", sourceExponentRange(endpoint)), "Exact range 1 ≤ q ≤ ∞.");
  assert.equal(formatRange("p", targetExponentRange(endpoint)), "Exact range 1 ≤ p ≤ ∞.");
  assert.equal(formatRange("q", sourceExponentRange({ ...endpoint, ℓ: 3 })), "Exact range q = ∞.");
});

test("rounds the strict critical gap and dimension to the valid integers", () => {
  const parameters = { ...defaults, n: 2, p: infinity };
  assert.equal(formatRange("k", sourceOrderRange(parameters)), "Exact range k ≥ 2.");
  assert.equal(formatRange("ℓ", targetOrderRange(parameters)), "No valid values.");
  assert.equal(formatRange("n", dimensionRange(parameters)), "Exact range n = 1.");
});

test("allows the critical integers at q = 1 and finite equality", () => {
  const parameters = { ...defaults, n: 2, q: one, k: 2, p: infinity };
  assert.equal(formatRange("k", sourceOrderRange(parameters)), "Exact range k ≥ 2.");
  assert.equal(formatRange("ℓ", targetOrderRange(parameters)), "Exact range ℓ = 0.");
  assert.equal(formatRange("n", dimensionRange(parameters)), "Exact range 1 ≤ n ≤ 2.");
  assert.equal(formatRange("n", dimensionRange(defaults)), "Exact range 1 ≤ n ≤ 3.");
});
