// Tests for how the Kelly criterion betting game reads a typed bet
// (assets/ts/kelly_money.ts). Node strips the module's types as it loads it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { money, parseCents } from "../assets/ts/kelly_money.ts";

test("reads plain dollars and cents", () => {
  assert.equal(parseCents("5"), 500n);
  assert.equal(parseCents("5."), 500n);
  assert.equal(parseCents("5.5"), 550n);
  assert.equal(parseCents(" $ 5.50 "), 550n);
  assert.equal(parseCents(".05"), 5n);
  assert.equal(parseCents("4061234.56"), 406_123_456n);
});

test("refuses what is not dollars and whole cents", () => {
  for (const text of [
    "",
    "$",
    ".",
    "5.505",
    "2,5",
    "-5",
    "abc",
    "M",
    "1.23K",
    "4.06 M",
    "1.23 × 10",
    "1.23 × 1015",
    "1.23 X 10^15",
    "1.23 * 10^15",
    "1.23e15",
    "1.23 × 10^1¹",
  ]) {
    assert.equal(parseCents(text), null, JSON.stringify(text));
  }
});

test("reads a figure with a suffix, as the game shortens millions to trillions", () => {
  assert.equal(parseCents("$4.06M"), 406_000_000n);
  assert.equal(parseCents("4.06m"), 406_000_000n);
  assert.equal(parseCents("$45.6B"), 4_560_000_000_000n);
  assert.equal(parseCents("45.6b"), 4_560_000_000_000n);
  assert.equal(parseCents("$789T"), 78_900_000_000_000_000n);
  assert.equal(parseCents("789t"), 78_900_000_000_000_000n);
  assert.equal(parseCents("1.23456789M"), 123_456_789n);
  assert.equal(parseCents("1.234567891M"), null);
});

test("reads a figure times a power of ten, with a caret or superscript power", () => {
  const cents = 123n * 10n ** 15n;
  for (const text of ["$1.23 × 10^15", "1.23 × 10¹⁵", "1.23x10^15", "1.23x10¹⁵"]) {
    assert.equal(parseCents(text), cents, JSON.stringify(text));
  }
  assert.equal(parseCents("$10^15"), 10n ** 17n);
  assert.equal(parseCents("10¹⁵"), 10n ** 17n);
  assert.equal(parseCents("1 × 10^9999"), null);
});

// money() promises that a shortened amount, typed in as it reads, is never
// more than the balance it shows, and so is always a bet that can be placed.
test("every amount the game shows reads back as no more than itself", () => {
  const balances = [99_999_999n, 100_000_000n, 406_123_456n, 999_999_999_999n];
  for (let power = 13n; power <= 186n; power += 1n) {
    balances.push(10n ** power, 10n ** power * 7n - 1n);
  }
  for (const cents of balances) {
    const { text, power } = money(cents);
    const typed = power === undefined ? text.replaceAll(",", "") : `${text}^${power}`;
    const read = parseCents(typed);
    assert.ok(read !== null && read <= cents && read * 1000n > cents * 990n, `${cents}: ${typed}`);
  }
});
