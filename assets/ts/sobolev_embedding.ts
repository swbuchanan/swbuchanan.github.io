import {
  dimensionRange,
  embedding,
  formatRange,
  formatStop,
  scaleCoordinate,
  scalePosition,
  sourceExponentRange,
  sourceOrderRange,
  targetExponentRange,
  targetOrderRange,
  type Exponent,
  type ParameterRange,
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

function mount(explorer: HTMLElement) {
  const current = { ...initial };
  const sourceSpace = explorer.querySelector<HTMLElement>("[data-source-space]")!;
  const targetSpace = explorer.querySelector<HTMLElement>("[data-target-space]")!;
  const arrow = explorer.querySelector<HTMLElement>("[data-embedding-arrow]")!;
  const result = explorer.querySelector<HTMLElement>("[data-embedding-result]")!;

  function setupControl<Key extends keyof Parameters>(
    name: Key,
    values: readonly Parameters[Key][],
    getRange: (parameters: Parameters) => ParameterRange<Parameters[Key]>,
  ) {
    const row = explorer.querySelector<HTMLElement>(`[data-parameter="${name}"]`)!;
    const input = row.querySelector("input")!;
    const fill = row.querySelector<HTMLElement>("[data-track-fill]")!;
    const startMark = row.querySelector<HTMLElement>("[data-track-start]")!;
    const endMark = row.querySelector<HTMLElement>("[data-track-end]")!;
    const value = row.querySelector<HTMLElement>("[data-value]")!;
    const validStops = row.querySelector<HTMLElement>("[data-valid-stops]")!;
    const formula = row.querySelector<HTMLElement>("[data-range-formula]")!;
    const exact = row.querySelector<HTMLElement>("[data-exact-range]")!;
    const coordinates = values.map(scaleCoordinate);

    input.max = String(values.length - 1);
    const initialLabel = formatStop(current[name]);
    input.value = String(values.findIndex((stop) => formatStop(stop) === initialLabel));

    input.addEventListener("input", () => {
      current[name] = values[input.valueAsNumber];
      render();
    });

    return () => {
      const selected = formatStop(current[name]);
      value.textContent = selected;
      input.setAttribute("aria-valuetext", selected === "∞" ? "infinity" : selected);

      const valid = values.filter((stop) => embedding({ ...current, [name]: stop }).holds);

      // The valid stops for each parameter always form a contiguous interval.
      let range = "none";
      if (valid.length === 1) range = formatStop(valid[0]);
      if (valid.length > 1)
        range = `${formatStop(valid[0])} to ${formatStop(valid[valid.length - 1])}`;
      validStops.textContent = `Valid stops: ${range}.`;

      const allowed = getRange(current);
      formula.textContent = allowed.formula;
      exact.textContent = formatRange(name, allowed);

      fill.hidden = true;
      startMark.hidden = true;
      endMark.hidden = true;
      if (!allowed.interval) return;

      const { min, max, open } = allowed.interval;
      const lower = scaleCoordinate(min);
      const upper = scaleCoordinate(max);
      const first = coordinates[0];
      const last = coordinates[coordinates.length - 1];
      if (upper < first || lower > last) return;

      const start = scalePosition(lower, coordinates);
      const end = scalePosition(upper, coordinates);
      fill.style.insetInlineStart = `${100 * start}%`;
      fill.style.insetInlineEnd = `${100 * (1 - end)}%`;
      fill.hidden = start === end;
      startMark.style.insetInlineStart = `${100 * start}%`;
      startMark.classList.toggle("is-open", open === "min" && lower >= first);
      startMark.hidden = false;
      endMark.style.insetInlineStart = `${100 * end}%`;
      endMark.classList.toggle("is-open", open === "max" && upper <= last);
      endMark.hidden = start === end;
    };
  }

  const renderControls = [
    setupControl("k", orders, sourceOrderRange),
    setupControl("q", exponents, sourceExponentRange),
    setupControl("ℓ", orders, targetOrderRange),
    setupControl("p", exponents, targetExponentRange),
    setupControl("n", dimensions, dimensionRange),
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
