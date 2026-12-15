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
    const scaleMin = row.querySelector<HTMLElement>("[data-scale-min]")!;
    const scaleMax = row.querySelector<HTMLElement>("[data-scale-max]")!;
    const bounds = row.querySelector<HTMLElement>(".sobolev-embedding__bounds")!;
    const startLabel = row.querySelector<HTMLElement>("[data-bound-start]")!;
    const endLabel = row.querySelector<HTMLElement>("[data-bound-end]")!;
    const value = row.querySelector<HTMLElement>("[data-value]")!;
    const formula = row.querySelector<HTMLElement>("[data-range-formula]")!;
    const exact = row.querySelector<HTMLElement>("[data-exact-range]")!;
    const coordinates = values.map(scaleCoordinate);
    const first = coordinates[0];
    const last = coordinates[coordinates.length - 1];
    const firstLabel = formatStop(values[0]);
    const lastLabel = formatStop(values[values.length - 1]);

    scaleMin.textContent = firstLabel;
    scaleMax.textContent = lastLabel;
    input.max = String(values.length - 1);
    const initialLabel = formatStop(current[name]);
    input.value = String(values.findIndex((stop) => formatStop(stop) === initialLabel));

    input.addEventListener("input", () => {
      current[name] = values[input.valueAsNumber];
      render();
    });

    function staggerBounds() {
      // Keep both labels centered under their markers even when their text overlaps.
      const overlap =
        !startLabel.hidden &&
        !endLabel.hidden &&
        startLabel.getBoundingClientRect().right + 4 > endLabel.getBoundingClientRect().left;
      bounds.classList.toggle("is-staggered", overlap);
    }

    const boundsObserver = new ResizeObserver(staggerBounds);
    boundsObserver.observe(bounds);
    boundsObserver.observe(startLabel);
    boundsObserver.observe(endLabel);

    return () => {
      const selected = formatStop(current[name]);
      value.textContent = ` = ${selected}`;
      input.setAttribute("aria-valuetext", selected === "∞" ? "infinity" : selected);

      const allowed = getRange(current);
      formula.textContent = allowed.formula;
      exact.textContent = formatRange(name, allowed);

      fill.hidden = true;
      startMark.hidden = true;
      endMark.hidden = true;
      startLabel.hidden = true;
      endLabel.hidden = true;
      if (!allowed.interval) return;

      const { min, max, open } = allowed.interval;
      const lower = scaleCoordinate(min);
      const upper = scaleCoordinate(max);
      if (upper < first || lower > last) return;

      const start = scalePosition(lower, coordinates);
      const end = scalePosition(upper, coordinates);
      const singlePoint = start === end;
      row.style.setProperty("--sobolev-start", `${100 * start}%`);
      row.style.setProperty("--sobolev-end", `${100 * end}%`);
      fill.hidden = singlePoint;
      startMark.classList.toggle("is-open", open === "min" && lower >= first);
      startMark.hidden = false;
      endMark.classList.toggle("is-open", open === "max" && upper <= last);
      endMark.hidden = singlePoint;
      startLabel.textContent = lower < first ? firstLabel : formatStop(min);
      endLabel.textContent = upper > last ? lastLabel : formatStop(max);
      startLabel.hidden = false;
      endLabel.hidden = singlePoint;
      staggerBounds();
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
    const { holds, reason, trivial } = embedding(current);
    sourceSpace.textContent = `${current.k},${formatStop(current.q)}`;
    targetSpace.textContent = `${current.ℓ},${formatStop(current.p)}`;
    arrow.textContent = holds ? "↪" : "↛";
    result.textContent = trivial
      ? "Embedding holds trivially"
      : `${holds ? "Embedding holds." : "Embedding fails."} ${reason}`;

    for (const renderControl of renderControls) renderControl();
  }

  explorer.hidden = false;
  render();
}

document.querySelectorAll<HTMLElement>("[data-sobolev-embedding]").forEach(mount);
