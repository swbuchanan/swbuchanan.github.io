// Store a/b as [a, b], with [1, 0] representing infinity.
export type Exponent = readonly [number, number];

export interface Parameters {
  k: number;
  q: Exponent;
  ℓ: number;
  p: Exponent;
  n: number;
}

export interface ParameterRange<T> {
  formula: string;
  interval?: { min: T; max: T; open?: "min" | "max" };
}

const one: Exponent = [1, 1];
const infinity: Exponent = [1, 0];
const impossibleOrder = { formula: "Requires k ≥ ℓ." };

export function embedding({ k, q, ℓ, p, n }: Parameters) {
  const gap = k - ℓ;
  if (gap < 0) {
    return { holds: false, reason: "The target order exceeds the source order." };
  }

  const [qNumerator, qDenominator] = q;
  const [pNumerator, pDenominator] = p;
  if (pNumerator * qDenominator <= qNumerator * pDenominator) {
    return { holds: true, trivial: true, reason: "Finite volume allows p ≤ q." };
  }

  // Cross-multiply to test the index inequality exactly at rational stops.
  const margin =
    gap * qNumerator * pNumerator - n * (qDenominator * pNumerator - pDenominator * qNumerator);

  if (pDenominator > 0) {
    if (margin === 0) {
      return { holds: true, reason: "The two Sobolev indices are equal at finite p." };
    }
    return margin > 0
      ? { holds: true, reason: "The source Sobolev index exceeds the target index." }
      : { holds: false, reason: "The source Sobolev index is below the target index." };
  }

  if (margin === 0 && qNumerator === qDenominator) {
    return { holds: true, reason: "The critical endpoint q = 1 and k − ℓ = n allows p = ∞." };
  }
  return margin > 0
    ? { holds: true, reason: "The gap k − ℓ exceeds n/q." }
    : { holds: false, reason: "At this q, moving to p = ∞ requires k − ℓ > n/q." };
}

function formatFraction(numerator: number, denominator: number): string {
  let a = numerator;
  let b = denominator;
  while (b !== 0) {
    [a, b] = [b, a % b];
  }
  return denominator === a ? String(numerator / a) : `${numerator / a}/${denominator / a}`;
}

export function formatStop(stop: number | Exponent): string {
  if (typeof stop === "number") return String(stop);
  const [numerator, denominator] = stop;
  return denominator === 0 ? "∞" : formatFraction(numerator, denominator);
}

export function formatRange(
  name: keyof Parameters,
  { interval }: ParameterRange<number | Exponent>,
): string {
  if (!interval) return "No valid values.";

  const { min, max, open } = interval;
  const first = formatStop(min);
  const last = formatStop(max);
  if (max === Infinity) return `Exact range ${name} ≥ ${first}.`;
  if (first === last) return `Exact range ${name} = ${first}.`;
  return `Exact range ${first} ${open === "min" ? "<" : "≤"} ${name} ${open === "max" ? "<" : "≤"} ${last}.`;
}

// Interpolate in reciprocal exponent within each gap so the final gap ends at infinity.
export function scaleCoordinate(value: number | Exponent): number {
  return typeof value === "number" ? value : -value[1] / value[0];
}

export function scalePosition(coordinate: number, stops: readonly number[]): number {
  if (coordinate <= stops[0]) return 0;
  const last = stops.length - 1;
  if (coordinate >= stops[last]) return 1;
  const hi = stops.findIndex((stop) => stop >= coordinate);
  const fraction = (coordinate - stops[hi - 1]) / (stops[hi] - stops[hi - 1]);
  return (hi - 1 + fraction) / last;
}

function requiredOrderGap({ q, p, n }: Parameters) {
  const [qNumerator, qDenominator] = q;
  const [pNumerator, pDenominator] = p;
  const reciprocalDifference = qDenominator * pNumerator - pDenominator * qNumerator;
  if (reciprocalDifference <= 0) return { value: 0, expression: "" };
  if (pDenominator === 0 && qNumerator !== qDenominator) {
    return { value: Math.floor((n * qDenominator) / qNumerator) + 1, expression: "⌊n/q⌋ + 1" };
  }
  if (pDenominator === 0) return { value: n, expression: "n" };
  return {
    value: Math.ceil((n * reciprocalDifference) / (qNumerator * pNumerator)),
    expression: "⌈n(1/q − 1/p)⌉",
  };
}

export function sourceOrderRange(parameters: Parameters): ParameterRange<number> {
  const { value, expression } = requiredOrderGap(parameters);
  return {
    formula: expression ? `k ≥ ℓ + ${expression}` : "k ≥ ℓ",
    interval: { min: parameters.ℓ + value, max: Infinity },
  };
}

export function targetOrderRange(parameters: Parameters): ParameterRange<number> {
  const { value, expression } = requiredOrderGap(parameters);
  const max = parameters.k - value;
  return {
    formula: expression ? `0 ≤ ℓ ≤ k − (${expression})` : "0 ≤ ℓ ≤ k",
    interval: max < 0 ? undefined : { min: 0, max },
  };
}

export function dimensionRange({ k, q, ℓ, p }: Parameters): ParameterRange<number> {
  if (k < ℓ) return impossibleOrder;

  const [qNumerator, qDenominator] = q;
  const [pNumerator, pDenominator] = p;
  const reciprocalDifference = qDenominator * pNumerator - pDenominator * qNumerator;
  if (reciprocalDifference <= 0) return { formula: "n ≥ 1", interval: { min: 1, max: Infinity } };

  const limit = ((k - ℓ) * qNumerator * pNumerator) / reciprocalDifference;
  const strict = pDenominator === 0 && qNumerator !== qDenominator;
  const max = strict ? Math.ceil(limit) - 1 : Math.floor(limit);
  const formula =
    pDenominator > 0
      ? "1 ≤ n ≤ (k − ℓ)/(1/q − 1/p)"
      : strict
        ? "1 ≤ n < q(k − ℓ)"
        : "1 ≤ n ≤ k − ℓ";
  return { formula, interval: max < 1 ? undefined : { min: 1, max } };
}

export function targetExponentRange({ k, q, ℓ, n }: Parameters): ParameterRange<Exponent> {
  if (k < ℓ) return impossibleOrder;

  const [numerator, denominator] = q;
  const reciprocalNumerator = n * denominator - (k - ℓ) * numerator;
  if (reciprocalNumerator > 0) {
    return {
      formula: "1 ≤ p ≤ 1/(1/q − (k − ℓ)/n)",
      interval: { min: one, max: [n * numerator, reciprocalNumerator] },
    };
  }
  if (reciprocalNumerator === 0 && denominator > 0 && numerator !== denominator) {
    return {
      formula: "k − ℓ = n/q with 1 < q < ∞ ⇒ 1 ≤ p < ∞",
      interval: { min: one, max: infinity, open: "max" },
    };
  }
  const formula =
    denominator === 0
      ? "q = ∞ ⇒ 1 ≤ p ≤ ∞"
      : reciprocalNumerator === 0
        ? "q = 1 and k − ℓ = n ⇒ 1 ≤ p ≤ ∞"
        : "k − ℓ > n/q ⇒ 1 ≤ p ≤ ∞";
  return { formula, interval: { min: one, max: infinity } };
}

export function sourceExponentRange({ k, ℓ, p, n }: Parameters): ParameterRange<Exponent> {
  if (k < ℓ) return impossibleOrder;

  const [numerator, denominator] = p;
  const lowerNumerator = n * numerator;
  const lowerDenominator = n * denominator + (k - ℓ) * numerator;
  if (lowerDenominator === 0) {
    return { formula: "k = ℓ and p = ∞ ⇒ q = ∞", interval: { min: infinity, max: infinity } };
  }
  if (denominator > 0) {
    return {
      formula: "max(1, 1/(1/p + (k − ℓ)/n)) ≤ q ≤ ∞",
      interval: {
        min: lowerDenominator >= lowerNumerator ? one : [lowerNumerator, lowerDenominator],
        max: infinity,
      },
    };
  }
  if (lowerDenominator >= lowerNumerator) {
    return { formula: "k − ℓ ≥ n ⇒ 1 ≤ q ≤ ∞", interval: { min: one, max: infinity } };
  }
  return {
    formula: "n/(k − ℓ) < q ≤ ∞",
    interval: { min: [lowerNumerator, lowerDenominator], max: infinity, open: "min" },
  };
}
