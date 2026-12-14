// Store a/b as [a, b], with [1, 0] representing infinity.
export type Exponent = readonly [number, number];

export interface Parameters {
  k: number;
  q: Exponent;
  ℓ: number;
  p: Exponent;
  n: number;
}

export function embedding({ k, q, ℓ, p, n }: Parameters) {
  const gap = k - ℓ;
  if (gap < 0) {
    return { holds: false, reason: "The target order exceeds the source order." };
  }

  const [qNumerator, qDenominator] = q;
  const [pNumerator, pDenominator] = p;
  if (pNumerator * qDenominator <= qNumerator * pDenominator) {
    return { holds: true, reason: "Finite volume allows p ≤ q." };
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

export function targetExponentRange({ k, q, ℓ, n }: Parameters): string {
  if (k < ℓ) return "Requires k ≥ ℓ.";

  const [numerator, denominator] = q;
  const reciprocalNumerator = n * denominator - (k - ℓ) * numerator;
  if (reciprocalNumerator > 0) {
    return `Exact range 1 ≤ p ≤ ${formatFraction(n * numerator, reciprocalNumerator)}.`;
  }
  if (reciprocalNumerator === 0 && denominator > 0 && numerator !== denominator) {
    return "Exact range 1 ≤ p < ∞.";
  }
  return "All p from 1 to ∞.";
}

export function sourceExponentRange({ k, ℓ, p, n }: Parameters): string {
  if (k < ℓ) return "Requires k ≥ ℓ.";

  const [numerator, denominator] = p;
  const lowerNumerator = n * numerator;
  const lowerDenominator = n * denominator + (k - ℓ) * numerator;
  if (lowerDenominator === 0) return "Only q = ∞.";
  if (lowerDenominator >= lowerNumerator) return "All q from 1 to ∞.";

  const lower = formatFraction(lowerNumerator, lowerDenominator);
  return `Exact range ${lower} ${denominator === 0 ? "<" : "≤"} q ≤ ∞.`;
}
