import {
  embedding,
  sourceExponentRange,
  targetExponentRange,
  type Exponent,
  type Parameters,
} from "./sobolev_embedding_rule";

const exponents: readonly Exponent[] = [
  [1, 1],
  [5, 4],
  [4, 3],
  [3, 2],
  [5, 3],
  [2, 1],
  [5, 2],
  [3, 1],
  [4, 1],
  [5, 1],
  [6, 1],
  [8, 1],
  [10, 1],
  [12, 1],
  [16, 1],
  [24, 1],
  [1, 0],
];
const orders = [0, 1, 2, 3, 4, 5, 6];
const dimensions = [1, 2, 3, 4, 5, 6, 7, 8];
const initial: Parameters = { k: 1, q: [2, 1], ℓ: 0, p: [6, 1], n: 3 };

function formatStop(stop: number | Exponent): string {
  if (typeof stop === "number") return String(stop);
  const [numerator, denominator] = stop;
  if (denominator === 0) return "∞";
  return denominator === 1 ? String(numerator) : `${numerator}/${denominator}`;
}

function mount(explorer: HTMLElement) {
  const current = { ...initial };
  const sourceSpace = explorer.querySelector<HTMLElement>("[data-source-space]")!;
  const targetSpace = explorer.querySelector<HTMLElement>("[data-target-space]")!;
  const arrow = explorer.querySelector<HTMLElement>("[data-embedding-arrow]")!;
  const result = explorer.querySelector<HTMLElement>("[data-embedding-result]")!;

  function setupControl<Key extends keyof Parameters>(
    name: Key,
    values: readonly Parameters[Key][],
    exactRange?: (parameters: Parameters) => string,
  ) {
    const row = explorer.querySelector<HTMLElement>(`[data-parameter="${name}"]`)!;
    const input = row.querySelector("input")!;
    const track = row.querySelector(".sobolev-embedding__track")!;
    const value = row.querySelector<HTMLElement>("[data-value]")!;
    const validStops = row.querySelector<HTMLElement>("[data-valid-stops]")!;
    const exact = row.querySelector<HTMLElement>("[data-exact-range]")!;

    input.max = String(values.length - 1);
    const initialLabel = formatStop(current[name]);
    input.value = String(values.findIndex((stop) => formatStop(stop) === initialLabel));
    const bands = values.map(() => document.createElement("span"));
    track.append(...bands);

    input.addEventListener("input", () => {
      current[name] = values[input.valueAsNumber];
      render();
    });

    return () => {
      const selected = formatStop(current[name]);
      value.textContent = selected;
      input.setAttribute("aria-valuetext", selected === "∞" ? "infinity" : selected);

      const valid: Parameters[Key][] = [];
      for (const [index, stop] of values.entries()) {
        const { holds } = embedding({ ...current, [name]: stop });
        bands[index].classList.toggle("is-valid", holds);
        if (holds) valid.push(stop);
      }

      // The valid stops for each parameter always form a contiguous interval.
      let range = "none";
      if (valid.length === 1) range = formatStop(valid[0]);
      if (valid.length > 1)
        range = `${formatStop(valid[0])} to ${formatStop(valid[valid.length - 1])}`;
      validStops.textContent = `Valid stops: ${range}.`;
      if (exactRange) exact.textContent = exactRange(current);
    };
  }

  const renderControls = [
    setupControl("k", orders),
    setupControl("q", exponents, sourceExponentRange),
    setupControl("ℓ", orders),
    setupControl("p", exponents, targetExponentRange),
    setupControl("n", dimensions),
  ];

  function render() {
    const { holds, reason } = embedding(current);
    sourceSpace.textContent = `${current.k},${formatStop(current.q)}`;
    targetSpace.textContent = `${current.ℓ},${formatStop(current.p)}`;
    arrow.textContent = holds ? "↪" : "↛";
    result.textContent = `${holds ? "Embedding holds." : "Embedding fails."} ${reason}`;

    for (const renderControl of renderControls) renderControl();
  }

  render();
  explorer.hidden = false;
}

document.querySelectorAll<HTMLElement>("[data-sobolev-embedding]").forEach(mount);
