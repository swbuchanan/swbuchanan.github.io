/*
 * Amounts of money in the Kelly criterion betting game (assets/ts/kelly_game.ts):
 * how they are shown, and how a bet typed by the player is read. Every amount
 * is a whole number of cents held as a BigInt. This file touches neither the
 * page nor the browser, so tests/kelly_money.test.mjs runs it under Node.
 */

// An amount of money as it is shown: its text, and for amounts of a thousand
// trillion dollars or more the power of ten that the text ends in, which is
// set as a superscript ("$1.23 × 10" and 15 for $1.23 × 10¹⁵).
export interface Money {
  text: string;
  power?: number;
}

// Amounts below a million dollars are shown exactly, in US dollars, the
// experiment's currency, such as $1,234.50.
export const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const EXACT_BELOW_CENTS = 100_000_000n;

// The short-scale suffixes for millions, billions and trillions of dollars.
export const SCALE_SUFFIXES = ["M", "B", "T"];

// Formats a number of cents as US dollars. Below a million dollars it shows
// the exact amount, such as $1,234.50; from a million it shows three
// significant figures and a suffix, such as $1.23M, $45.6B or $789T; and from
// a thousand trillion a power of ten, such as $1.23 × 10¹⁵. A balance tops
// out near $2 × 10¹⁸² after the most flips a game allows, so the widest
// amount has a three-digit power of ten, which the stylesheet makes room for
// (sizing for "$8.88 × 10¹⁸⁴"), and every figure in the game keeps its place.
// A shortened amount is cut down, never rounded up, so it is never more than
// the balance it shows: typed in as it reads (see parseCents), it is always
// a bet that can be placed. (Intl's compact notation would round up in
// browsers without its roundingMode option, and runs out of suffixes after T,
// writing $1,000,000T for a quintillion.)
export function money(cents: bigint): Money {
  if (cents < EXACT_BELOW_CENTS) {
    // Below 10^8 cents, cents / 100 as a Number rounds back to the exact
    // amount at two decimal places.
    return { text: dollars.format(Number(cents) / 100) };
  }
  // The whole dollars' digits: at least seven, as the amount is at least a
  // million dollars.
  const digits = (cents / 100n).toString();
  const exponent = digits.length - 1;
  if (exponent < 6 + 3 * SCALE_SUFFIXES.length) {
    const scale = Math.floor(exponent / 3) * 3;
    const whole = exponent - scale + 1;
    const figure = trimDecimals(`${digits.slice(0, whole)}.${digits.slice(whole, 3)}`);
    return { text: `$${figure}${SCALE_SUFFIXES[(scale - 6) / 3]}` };
  }
  return powerOfTen(trimDecimals(`${digits[0]}.${digits.slice(1, 3)}`), exponent);
}

// Drops trailing zeros after a decimal point, and the point if nothing is
// left after it: 1.20 becomes 1.2, and 1.00 and 100. become 1 and 100. A
// figure with no point is left alone, so 100 stays 100.
export function trimDecimals(figure: string): string {
  return figure.includes(".") ? figure.replace(/0+$/, "").replace(/\.$/, "") : figure;
}

// A number of dollars as a figure times a power of ten: $10¹⁵ for 1, and
// $1.23 × 10¹⁵ otherwise.
export function powerOfTen(figure: string, power: number): Money {
  return { text: figure === "1" ? "$10" : `$${figure} × 10`, power };
}

// Writes cents as plain dollars and cents with no separators, such as
// 1234567.50, as the player would type them into the amount field.
export function plainDollars(cents: bigint): string {
  return `${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`;
}

// The superscript digits 0 to 9, in order.
const SUPERSCRIPT_DIGITS = "⁰¹²³⁴⁵⁶⁷⁸⁹";

// Reads a bet as the player types it, with or without a leading $, and
// returns it in cents, or null when it is not an amount in whole cents. It
// takes plain dollars and cents ("5", "5.", "5.5", "5.50", ".5"), and every
// shortened amount the game shows, typed as it reads: a figure and a suffix,
// in either case ("4.06M", "45.6b", "789T"), or a figure times a power of ten,
// with × or x for the sign and the power after a caret or in superscript
// digits ("1.23 × 10^15", "1.23x10¹⁵", "10^15"). Commas
// are refused rather than guessed at, since "2,5" could mean 2.5 or 25
// depending on where the player lives; the field shows each bet placed as
// plain digits (see plainDollars), however large. A power of ten has at most
// three digits, which is far more than any balance can reach.
export function parseCents(text: string): bigint | null {
  const amount = text.trim().replace(/^\$\s*/, "");
  const scaled = /^(\d*)(?:\.(\d*))?([MBT]?)$/i.exec(amount);
  if (scaled) {
    const [, whole, fraction = "", suffix] = scaled;
    const power = suffix === "" ? 0 : 6 + 3 * SCALE_SUFFIXES.indexOf(suffix.toUpperCase());
    return figureCents(whole, fraction, power);
  }
  const powered = /^(?:(\d*)(?:\.(\d*))?\s*[×x]\s*)?10(?:\^(\d{1,3})|([⁰¹²³⁴-⁹]{1,3}))$/.exec(
    amount,
  );
  if (powered) {
    const [, whole = "1", fraction = "", caret, superscript = ""] = powered;
    const power =
      caret ?? Array.from(superscript, (digit) => SUPERSCRIPT_DIGITS.indexOf(digit)).join("");
    return figureCents(whole, fraction, Number(power));
  }
  return null;
}

// The cents in a figure (its whole and fractional digits) times a power of
// ten dollars, or null when the figure is empty or comes to a fraction of a
// cent.
function figureCents(whole: string, fraction: string, power: number): bigint | null {
  const zeros = power + 2 - fraction.length;
  if ((whole === "" && fraction === "") || zeros < 0) {
    return null;
  }
  return BigInt(whole + fraction) * 10n ** BigInt(zeros);
}
