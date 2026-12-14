import assert from "node:assert/strict";
import { test } from "node:test";
import {
  embedding,
  sourceExponentRange,
  targetExponentRange,
} from "../assets/ts/sobolev_embedding_rule.ts";

const one = [1, 1];
const two = [2, 1];
const infinity = [1, 0];
const defaults = { k: 1, q: two, ℓ: 0, p: [6, 1], n: 3 };

const cases = [
  ["equal orders, equal exponents", { ℓ: 1, p: two }, true],
  ["equal orders cannot gain integrability", { ℓ: 1 }, false],
  ["lower integrability through finite volume", { ℓ: 1, p: one }, true],
  ["higher target order even with lower integrability", { ℓ: 2, p: one }, false],
  ["finite target from an infinity source", { ℓ: 1, q: infinity }, true],
  ["both exponents infinity at equal orders", { ℓ: 1, q: infinity, p: infinity }, true],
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

for (const [name, parameters, holds] of cases) {
  test(name, () => {
    assert.equal(embedding({ ...defaults, ...parameters }).holds, holds);
  });
}

test("gives an exact target cutoff between slider stops", () => {
  assert.equal(targetExponentRange({ ...defaults, n: 5, q: [3, 1] }), "Exact range 1 ≤ p ≤ 15/2.");
});

test("reports open source and target thresholds at ordinary critical infinity", () => {
  const parameters = { ...defaults, n: 2, p: infinity };
  assert.equal(sourceExponentRange(parameters), "Exact range 2 < q ≤ ∞.");
  assert.equal(targetExponentRange(parameters), "Exact range 1 ≤ p < ∞.");
});

test("includes endpoints at q = 1 critical infinity and at equal infinity orders", () => {
  const endpoint = { ...defaults, k: 3, q: one, p: infinity };
  assert.equal(sourceExponentRange(endpoint), "All q from 1 to ∞.");
  assert.equal(targetExponentRange(endpoint), "All p from 1 to ∞.");
  assert.equal(sourceExponentRange({ ...endpoint, ℓ: 3 }), "Only q = ∞.");
});
