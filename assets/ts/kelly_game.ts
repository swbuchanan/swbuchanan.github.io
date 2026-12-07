/*
 * Kelly criterion betting game.
 *
 * A play-money copy of the biased-coin game in Victor Haghani and Richard
 * Dewey, "Rational Decision-Making Under Uncertainty: Observed Betting
 * Patterns on a Biased Coin" (Elm Partners, working draft of 19 October 2016;
 * SSRN 2856963, arXiv:1701.01427). The markup lives in
 * layouts/shortcodes/kelly_game.html; this file only runs it.
 *
 * The rules, and where in the paper each one comes from:
 *
 * - Stake: $25 of starting capital (section 1, section 2).
 * - Coin: heads 60%, tails 40%, stated in bold in the description players
 *   read before starting (section 2).
 * - Bets: heads or tails on each flip (section 1, section 2), any amount in
 *   the account in increments of $0.01 (section 2), and never less than
 *   $0.01 (footnote 11).
 * - Payoff: even money, which the paper never states outright but which its
 *   Kelly fraction 2p - 1 (section 3) and its worked bets (footnote 11: a 60%
 *   chance of winning $5 and a 40% chance of losing $5 on a $5 bet) assume.
 * - Session: thirty minutes in the paper (section 1, section 2); five here.
 * - Flip: the coin stays "in a flipping mode for about 4 seconds" in the
 *   paper (footnote 10), which is also what limits its sessions to about 300
 *   flips; half a second here.
 * - Maximum payout: $250, ten times the stake (section 2). Players were told
 *   that a maximum existed but not its size (section 2, footnote 4); it "would
 *   be revealed if and when subjects placed a bet that if successful would
 *   make their balance greater than or equal to the cap" (section 2).
 * - Payout: the ending balance, subject to the maximum (section 1, section 2).
 *
 * Two of those depart from the paper at Steven's request: a session lasts
 * five minutes instead of thirty, and a flip takes half a second instead of
 * about four, so a game is quicker to play.
 *
 * Where the paper is silent, this takes the simplest reading:
 *
 * - Reaching the maximum ends the game, with the balance held at $250. The
 *   paper never says so in as many words, but footnote 5 lists hitting the cap
 *   beside going bust as a way a session finishes, and the section 5
 *   simulations stop "when the cap was exceeded with a successful bet".
 * - Going bust (a balance below the $0.01 minimum bet, which in whole cents
 *   means $0.00) ends the game, since no further bet is possible.
 * - The cap is revealed as the bet is placed, before its flip, win or lose,
 *   and stays on screen for the rest of the game.
 * - A flip already in the air when the five minutes run out still lands and
 *   counts; no new bet can be placed after that.
 * - The paper does not describe the betting screen beyond the description
 *   and the cap's reveal, so it shows only what a player needs: the balance,
 *   the time left, the number of flips, the maximum payout once revealed, the
 *   coin and the last result.
 * - The pre- and post-game questionnaires (section 2) are left out, because
 *   this copy collects nothing.
 * - A finished game can be played again from the start.
 * - A chart under the controls traces the balance after every flip, from the
 *   $25 start, beside two strategies replaying the same flips: Kelly's 20%
 *   and a bolder 50% of the balance (see STRATEGIES). It is this copy's
 *   addition, not the paper's.
 *
 * Everything runs in the browser: there are no network requests and nothing
 * is stored, not even in localStorage.
 */

// Which way a bet or a flip went.
type Side = "heads" | "tails";

// Where a game is: reading the rules, waiting for a bet, waiting for a coin
// to land, or finished.
type Phase = "intro" | "betting" | "flipping" | "over";

// Why a game finished.
type EndReason = "time" | "bust" | "cap";

// All money is held in whole cents, so that bets and balances are exact.
const STARTING_BALANCE_CENTS = 2_500;
const MAXIMUM_PAYOUT_CENTS = 25_000;
const MINIMUM_BET_CENTS = 1;

// The chance that the simulated coin comes up heads.
const HEADS_PROBABILITY = 0.6;

// How long a game lasts and how long each flip takes, in milliseconds. The
// paper's are thirty minutes and about four seconds; these are shorter at
// Steven's request (see the top of this file).
const SESSION_MS = 5 * 60 * 1000;
const FLIP_MS = 500;

// How many whole turns the coin makes before landing; with the easing below
// this reads as a quick toss that slows to a stop over the half second. The
// easing starts at about four and a half times the average speed, so one turn
// (one and a half when it lands on tails) keeps every frame under a quarter
// turn at 60 frames a second; more would spin the coin so far between frames
// that it could seem to turn backwards.
const COIN_TURNS = 1;
const COIN_EASING = "cubic-bezier(0.12, 0.55, 0.2, 1)";

// How often the clock is redrawn. The time left is always worked out from a
// fixed deadline rather than by counting ticks, so a tick that a background
// tab delays or skips never makes the clock drift.
const CLOCK_TICK_MS = 250;

// Formats a number of cents as US dollars, the experiment's currency, such
// as $1,234.50.
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function formatCents(cents: number): string {
  return dollars.format(cents / 100);
}

// Formats a number of milliseconds as minutes and seconds, such as 09:05.
// It rounds up, so the clock shows 05:00 for the whole first second and
// reaches 00:00 only when the time has really run out.
function formatClock(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

// Reads a bet typed as dollars and cents ("5", "5.", "5.5", "5.50", ".5",
// with or without a leading $) and returns it in cents, or null when it is
// not such an amount. Commas are refused rather than guessed at, since "2,5"
// could mean 2.5 or 25 depending on where the player lives; no bet in this
// game is large enough to need a thousands separator.
function parseCents(text: string): number | null {
  const amount = text.trim().replace(/^\$\s*/, "");
  const match = /^(\d*)(?:\.(\d{0,2}))?$/.exec(amount);
  if (!match) {
    return null;
  }
  const [, whole, fraction = ""] = match;
  if (whole === "" && fraction === "") {
    return null;
  }
  const cents = Number(whole || "0") * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
}

// Flips the simulated coin. crypto.getRandomValues gives a uniformly random
// 32-bit integer, so heads comes up with probability 0.6 to within 2^-32.
function flipCoin(): Side {
  const sample = new Uint32Array(1);
  crypto.getRandomValues(sample);
  return sample[0] / 2 ** 32 < HEADS_PROBABILITY ? "heads" : "tails";
}

// Capitalises "heads" or "tails" for the start of a sentence.
function sideName(side: Side): string {
  return side === "heads" ? "Heads" : "Tails";
}

// Finds one element of the game's markup. Every element it asks for is in the
// shortcode, so a miss is a template bug and is reported as one.
function find<T extends Element>(root: Element, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Kelly game: the markup has no ${selector}`);
  }
  return element;
}

// Formats a number of cents as whole US dollars for the chart's axis, such
// as $250.
const wholeDollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

// Makes an SVG element with the given class and attributes.
function svgElement<K extends keyof SVGElementTagNameMap>(
  tag: K,
  className: string,
  attributes: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG_NAMESPACE, tag);
  element.setAttribute("class", className);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, String(value));
  }
  return element;
}

// Picks the gap between gridlines or labels: the smallest of the steps that
// splits the range into at most the given number of intervals.
function niceStep(range: number, steps: readonly number[], maxIntervals: number): number {
  return steps.find((step) => range / step <= maxIntervals) ?? steps[steps.length - 1];
}

// The balance axis steps, in cents ($5 to $100), and the flip axis steps.
const BALANCE_STEPS = [500, 1_000, 2_000, 2_500, 5_000, 10_000];
const FLIP_STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1_000];

// The flip axis always spans at least this many flips, so the first few do
// not each take a fifth of the chart's width.
const MINIMUM_FLIP_SPAN = 10;

// The chart's margins around the plot, in multiples of the root font size:
// room for the balance labels on the left and the flip labels underneath, and
// for the dots and their rings at the top and right.
const CHART_MARGIN = { left: 2.6, right: 0.5, top: 0.5, bottom: 1.3 };

// The two strategies the chart sets beside the player's own balance. Each
// replays the player's flips, betting heads every time with a fixed share of
// its balance, under the game's own rules (see Strategy below).
//
// - Kelly: 2p - 1 = 20% of the balance, the Kelly criterion. The paper's
//   section 3, "Optimal Strategy", sets it out as "an optimal betting
//   strategy for maximizing the rate of growth of wealth", while granting
//   that it "may not be the optimal approach" for this game (footnote 6).
//   The paper computes no strategy that is optimal for the capped game:
//   section 5 offers only "a simple (but not strictly optimal)" heuristic
//   for the cap. So this draws the Kelly fraction, the strategy the paper
//   itself sets out.
// - Half: 50% of the balance, a bolder fixed share for comparison.
//
// Both lines are drawn live, so a strategy that reaches the maximum shows
// $250 on the chart while the Maximum payout figure may still say Hidden.
// Steven chose to accept that hint at the cap's size; the figure itself
// still follows the paper's rule and is revealed only by the player's bet.
//
// Each share is a whole percentage, so that bets are worked out exactly in
// whole cents: 2p - 1 in floating point is 0.19999999999999996, which would
// round a $5.00 bet down to $4.99. The keys pick out the shortcode's legend
// entries, whose names match these.
const STRATEGIES = [
  { key: "kelly", name: "Kelly 20%", percent: Math.round((2 * HEADS_PROBABILITY - 1) * 100) },
  { key: "half", name: "Bet 50%", percent: 50 },
] as const;

// A strategy playing along on the player's flips. Each bet is its share of
// the balance, rounded down to whole cents but never under the $0.01 minimum,
// so a balance of $0.01 is bet whole, as footnote 11 describes. Like the
// player's game it stops at the maximum payout, holding the balance there,
// and when the balance falls below the minimum bet; from then on its balance
// stays where it stopped.
class Strategy {
  readonly balances: number[] = [STARTING_BALANCE_CENTS];
  private over = false;

  constructor(private readonly percent: number) {}

  play(outcome: Side): void {
    let balance = this.balances[this.balances.length - 1];
    if (!this.over) {
      const bet = Math.max(MINIMUM_BET_CENTS, Math.floor((balance * this.percent) / 100));
      balance += outcome === "heads" ? bet : -bet;
      if (balance >= MAXIMUM_PAYOUT_CENTS) {
        balance = MAXIMUM_PAYOUT_CENTS;
        this.over = true;
      } else if (balance < MINIMUM_BET_CENTS) {
        this.over = true;
      }
    }
    this.balances.push(balance);
  }
}

// One line on the chart: its legend entry, its line and its dot.
interface Series {
  name: string;
  balances: () => readonly number[];
  value: HTMLElement;
  line: SVGPolylineElement;
  dot: SVGCircleElement;
}

// The chart of the balance after each flip, starting from the $25 stake,
// with the two strategies beside it. It is drawn in plain SVG sized to the
// chart's box, so lines and text keep their size whatever the width, and is
// redrawn after every flip and whenever the box changes width.
//
// It is also a slider over the flips: hovering or dragging across it, or
// focusing it and pressing the arrow keys (Home and End jump to the start and
// the latest flip, Page Up and Page Down move ten), marks one flip and shows
// the three balances after it in the legend above, and in the slider's value
// for screen readers. Otherwise it marks the latest flip.
class BalanceChart {
  private readonly flipText: HTMLElement;
  private readonly svg: SVGSVGElement;

  // The player's balance at the start and after each flip, in cents, and
  // the strategies playing along.
  private history: number[] = [STARTING_BALANCE_CENTS];
  private strategies: Strategy[] = [];

  // The flip a pointer is over, and the flip picked with the keyboard; the
  // pointer wins while it is over the chart.
  private hovered: number | undefined;
  private picked: number | undefined;

  // The plot's geometry from the last full drawing, which the marker for the
  // chosen flip is placed by.
  private plot = { left: 0, top: 0, width: 0, height: 0, flipSpan: 1, balanceTop: 1 };
  private readonly series: Series[];
  private readonly crosshair: SVGLineElement;

  constructor(
    root: HTMLElement,
    private readonly chart: HTMLElement,
  ) {
    this.flipText = find(root, ".kelly-game__history-flip");
    this.svg = find(chart, ".kelly-game__plot");
    this.crosshair = svgElement("line", "kelly-game__crosshair");

    // The strategies are drawn first, so the player's line is on top.
    const entry = (key: string, name: string, balances: () => readonly number[]): Series => ({
      name,
      balances,
      value: find(root, `.kelly-game__series--${key} .kelly-game__series-value`),
      line: svgElement("polyline", `kelly-game__line kelly-game__line--${key}`),
      dot: svgElement("circle", `kelly-game__dot kelly-game__dot--${key}`, { r: 4 }),
    });
    this.series = [
      ...STRATEGIES.map((strategy, index) =>
        entry(strategy.key, strategy.name, () => this.strategies[index].balances),
      ),
      entry("you", "you", () => this.history),
    ];
    this.reset();

    new ResizeObserver(() => this.draw()).observe(chart);

    // A tap on a touch screen fires pointerdown but no pointermove, so both
    // mark the flip under the pointer.
    const mark = (event: PointerEvent): void => {
      this.hovered = this.flipAt(event.clientX);
      this.drawMarker();
    };
    chart.addEventListener("pointerdown", mark);
    chart.addEventListener("pointermove", mark);
    chart.addEventListener("pointerleave", () => {
      this.hovered = undefined;
      this.drawMarker();
    });
    chart.addEventListener("keydown", (event) => this.onKey(event));
    // Focusing the chart holds it on the latest flip, so that a flip landing
    // meanwhile does not change what a screen reader is reading; leaving it
    // lets it follow the latest flip again.
    chart.addEventListener("focus", () => {
      this.picked = this.history.length - 1;
      this.drawMarker();
    });
    chart.addEventListener("blur", () => {
      this.picked = undefined;
      this.drawMarker();
    });
  }

  // Starts the chart afresh at the $25 stake.
  reset(): void {
    this.history = [STARTING_BALANCE_CENTS];
    this.strategies = STRATEGIES.map((strategy) => new Strategy(strategy.percent));
    this.hovered = undefined;
    this.picked = undefined;
    this.draw();
  }

  // Adds the player's balance after a flip, and plays the strategies on the
  // same flip.
  record(balanceCents: number, outcome: Side): void {
    this.history.push(balanceCents);
    for (const strategy of this.strategies) {
      strategy.play(outcome);
    }
    this.draw();
  }

  // The flip the marker is on: the one under the pointer, else the one picked
  // with the keyboard, else the latest.
  private get shown(): number {
    return this.hovered ?? this.picked ?? this.history.length - 1;
  }

  private onKey(event: KeyboardEvent): void {
    const last = this.history.length - 1;
    const current = this.picked ?? last;
    const moves: Record<string, number> = {
      ArrowLeft: current - 1,
      ArrowDown: current - 1,
      ArrowRight: current + 1,
      ArrowUp: current + 1,
      PageDown: current - 10,
      PageUp: current + 10,
      Home: 0,
      End: last,
    };
    const next = moves[event.key];
    if (next === undefined) {
      return;
    }
    event.preventDefault();
    this.picked = Math.min(last, Math.max(0, next));
    this.drawMarker();
  }

  // Finds the flip nearest a point across the screen.
  private flipAt(clientX: number): number {
    const x = clientX - this.svg.getBoundingClientRect().left - this.plot.left;
    const flip = Math.round((x / this.plot.width) * this.plot.flipSpan);
    return Math.min(this.history.length - 1, Math.max(0, flip));
  }

  private xOf(flip: number): number {
    return this.plot.left + (flip / this.plot.flipSpan) * this.plot.width;
  }

  private yOf(balanceCents: number): number {
    return this.plot.top + this.plot.height * (1 - balanceCents / this.plot.balanceTop);
  }

  // Draws the gridlines, the labels and the three lines, then the marker.
  private draw(): void {
    const width = this.chart.clientWidth;
    const height = this.chart.clientHeight;
    if (width === 0 || height === 0) {
      // The game screen is hidden; it is drawn again when it is shown.
      return;
    }
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const left = CHART_MARGIN.left * rem;
    const top = CHART_MARGIN.top * rem;
    const plotWidth = width - left - CHART_MARGIN.right * rem;
    const plotHeight = height - top - CHART_MARGIN.bottom * rem;

    // The balance axis runs from $0 to a round amount at or above the
    // highest balance on any line so far; the flip axis from 0 to the
    // latest flip.
    const highest = Math.max(...this.series.flatMap((series) => series.balances()));
    const balanceStep = niceStep(highest, BALANCE_STEPS, 5);
    const balanceTop = Math.ceil(highest / balanceStep) * balanceStep;
    const flipSpan = Math.max(MINIMUM_FLIP_SPAN, this.history.length - 1);
    // Flip labels get at least 3rem each, so they never crowd.
    const flipStep = niceStep(flipSpan, FLIP_STEPS, Math.max(1, Math.floor(plotWidth / (3 * rem))));
    this.plot = { left, top, width: plotWidth, height: plotHeight, flipSpan, balanceTop };

    this.svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const grid = svgElement("g", "kelly-game__grid");
    const labels = svgElement("g", "kelly-game__axis");
    for (let cents = 0; cents <= balanceTop; cents += balanceStep) {
      const y = this.yOf(cents);
      grid.append(svgElement("line", "", { x1: left, x2: left + plotWidth, y1: y, y2: y }));
      const label = svgElement("text", "", {
        x: left - 0.4 * rem,
        y,
        "text-anchor": "end",
        dy: "0.35em",
      });
      label.textContent = wholeDollars.format(cents / 100);
      labels.append(label);
    }
    for (let flip = 0; flip <= flipSpan; flip += flipStep) {
      const label = svgElement("text", "", {
        x: this.xOf(flip),
        y: height,
        "text-anchor": "middle",
        dy: "-0.25em",
      });
      label.textContent = String(flip);
      labels.append(label);
    }

    for (const series of this.series) {
      const points = series
        .balances()
        .map((cents, flip) => `${this.xOf(flip).toFixed(1)},${this.yOf(cents).toFixed(1)}`);
      series.line.setAttribute("points", points.join(" "));
    }
    this.svg.replaceChildren(
      grid,
      labels,
      this.crosshair,
      ...this.series.map((series) => series.line),
      ...this.series.map((series) => series.dot),
    );
    this.drawMarker();
  }

  // Moves the marker to the chosen flip and updates the legend and the
  // slider's value. The crosshair shows only while a flip is being chosen.
  private drawMarker(): void {
    const flip = this.shown;
    const x = this.xOf(flip);
    this.crosshair.setAttribute("x1", String(x));
    this.crosshair.setAttribute("x2", String(x));
    this.crosshair.setAttribute("y1", String(this.plot.top));
    this.crosshair.setAttribute("y2", String(this.plot.top + this.plot.height));
    this.crosshair.classList.toggle(
      "is-shown",
      this.hovered !== undefined || this.picked !== undefined,
    );

    const when = flip === 0 ? "Start" : `Flip ${flip}`;
    this.flipText.textContent = when;
    const values: string[] = [];
    for (const series of this.series) {
      const cents = series.balances()[flip];
      series.dot.setAttribute("cx", String(x));
      series.dot.setAttribute("cy", String(this.yOf(cents)));
      series.value.textContent = formatCents(cents);
      values.push(`${series.name} ${formatCents(cents)}`);
    }
    // Read the player's balance first, as the legend shows it.
    values.unshift(values.pop() ?? "");
    this.chart.setAttribute("aria-valuemax", String(this.history.length - 1));
    this.chart.setAttribute("aria-valuenow", String(flip));
    this.chart.setAttribute("aria-valuetext", `${when}: ${values.join(", ")}`);
  }
}

class KellyGame {
  // The two screens: the rules shown before a game, and the game itself.
  private readonly introScreen: HTMLElement;
  private readonly playScreen: HTMLElement;

  // The figures across the top of the game screen.
  private readonly balanceText: HTMLElement;
  private readonly clockText: HTMLElement;
  private readonly flipsText: HTMLElement;
  private readonly capText: HTMLElement;

  // The coin, the element that turns, and the line under it that reports
  // each bet and flip to sighted and screen-reader users alike.
  private readonly coin: HTMLElement;
  private readonly coinBody: HTMLElement;
  private readonly status: HTMLElement;

  // The betting controls, and the end-of-game message that takes their place.
  private readonly controls: HTMLElement;
  private readonly amountInput: HTMLInputElement;
  private readonly hint: HTMLElement;
  private readonly betButtons: HTMLButtonElement[];
  private readonly summary: HTMLElement;
  private readonly summaryReason: HTMLElement;
  private readonly summaryPayout: HTMLElement;
  private readonly startButton: HTMLButtonElement;
  private readonly againButton: HTMLButtonElement;

  // The chart of the balance after each flip, under the controls.
  private readonly balanceChart: BalanceChart;

  // The state of the game in progress.
  private phase: Phase = "intro";
  private balanceCents = STARTING_BALANCE_CENTS;
  private flips = 0;
  private capRevealed = false;
  private deadline = 0;
  private clockTimer: number | undefined;

  // The angle the coin rests at: 0 shows heads and 180 shows tails.
  private coinAngle = 0;
  private coinAnimation: Animation | undefined;

  constructor(private readonly root: HTMLElement) {
    this.introScreen = find(root, '[data-kelly-screen="intro"]');
    this.playScreen = find(root, '[data-kelly-screen="play"]');
    this.balanceText = find(root, ".kelly-game__balance");
    this.clockText = find(root, ".kelly-game__clock");
    this.flipsText = find(root, ".kelly-game__flips");
    this.capText = find(root, ".kelly-game__cap");
    this.coin = find(root, ".kelly-game__coin");
    this.coinBody = find(root, ".kelly-game__coin-body");
    this.status = find(root, ".kelly-game__status");
    this.controls = find(root, '[data-kelly-panel="controls"]');
    this.amountInput = find(root, ".kelly-game__amount");
    this.hint = find(root, ".kelly-game__hint");
    this.betButtons = Array.from(root.querySelectorAll<HTMLButtonElement>(".kelly-game__bet"));
    this.summary = find(root, '[data-kelly-panel="summary"]');
    this.summaryReason = find(root, ".kelly-game__summary-reason");
    this.summaryPayout = find(root, ".kelly-game__summary-payout");
    this.startButton = find(root, ".kelly-game__start");
    this.againButton = find(root, ".kelly-game__again");
    this.balanceChart = new BalanceChart(root, find(root, ".kelly-game__chart"));

    this.startButton.addEventListener("click", () => this.start());
    this.againButton.addEventListener("click", () => this.showRules());
    for (const button of this.betButtons) {
      button.addEventListener("click", () => {
        this.placeBet(button.dataset.side === "tails" ? "tails" : "heads");
      });
    }
    // Typing a new amount clears any complaint about the last one.
    this.amountInput.addEventListener("input", () => this.showHint());
  }

  // Starts a fresh five-minute game from the rules screen.
  private start(): void {
    this.phase = "betting";
    this.balanceCents = STARTING_BALANCE_CENTS;
    this.flips = 0;
    this.capRevealed = false;
    this.deadline = Date.now() + SESSION_MS;

    // The coin starts heads up and still.
    this.coinAnimation?.cancel();
    this.coinAnimation = undefined;
    this.coinAngle = 0;
    this.coinBody.style.transform = "rotateX(0deg)";
    this.coin.classList.remove("is-flipping");

    this.amountInput.value = "";
    this.amountInput.readOnly = false;
    this.setBetButtonsEnabled(true);
    this.status.textContent = "Choose an amount, then bet on heads or tails.";
    this.showHint();
    this.renderFigures();
    this.renderClock();
    this.balanceChart.reset();

    this.swap(this.controls, this.summary);
    this.swap(this.playScreen, this.introScreen);

    // On a phone the rules are much taller than the game, so a player who
    // scrolled down to Start would otherwise find the balance and the clock
    // above the top of the screen. Bring the top of the game into view, then
    // focus the amount, which scrolls further only if the field is still off
    // screen.
    if (this.root.getBoundingClientRect().top < 0) {
      this.root.scrollIntoView({ block: "start" });
    }
    this.amountInput.focus();

    window.clearInterval(this.clockTimer);
    this.clockTimer = window.setInterval(() => this.tick(), CLOCK_TICK_MS);
  }

  // Goes back to the rules screen after a game, ready to start another.
  private showRules(): void {
    this.phase = "intro";
    this.swap(this.introScreen, this.playScreen);
    this.startButton.focus();
  }

  // Redraws the clock and ends the game once the time is up. A flip that is
  // still in the air is left to land; settle() ends the game after it.
  private tick(): void {
    this.renderClock();
    if (this.phase === "betting" && Date.now() >= this.deadline) {
      this.end("time");
    }
  }

  // Checks the amount typed and, if it is a valid bet, flips the coin.
  private placeBet(side: Side): void {
    if (this.phase !== "betting") {
      return;
    }
    // The clock ticks only four times a second, so a bet placed in the last
    // moment before it notices that time is up is refused here instead.
    if (Date.now() >= this.deadline) {
      this.end("time");
      return;
    }

    const betCents = parseCents(this.amountInput.value);
    const problem =
      betCents === null
        ? this.amountInput.value.trim() === ""
          ? "Enter an amount to bet."
          : "Enter dollars and whole cents."
        : betCents < MINIMUM_BET_CENTS
          ? `The smallest bet is ${formatCents(MINIMUM_BET_CENTS)}.`
          : betCents > this.balanceCents
            ? `You can bet at most ${formatCents(this.balanceCents)}.`
            : undefined;
    if (betCents === null || problem !== undefined) {
      this.showHint(problem);
      this.amountInput.focus();
      return;
    }

    // Tidy what was typed ("5" becomes "5.00") so the field shows the bet
    // exactly as placed, and leave it there as the default for the next flip.
    this.amountInput.value = (betCents / 100).toFixed(2);
    this.showHint();

    // A bet that would reach the maximum if it won reveals the maximum, as in
    // the paper; it stays revealed from then on. The messages are kept short:
    // the stylesheet reserves room for the longest, "Flipping $249.99 on
    // heads. Maximum payout: $250.00.", so that the controls below never move.
    let message = `Flipping ${formatCents(betCents)} on ${side}.`;
    if (!this.capRevealed && this.balanceCents + betCents >= MAXIMUM_PAYOUT_CENTS) {
      this.capRevealed = true;
      this.renderFigures();
      message += ` Maximum payout: ${formatCents(MAXIMUM_PAYOUT_CENTS)}.`;
    }
    this.status.textContent = message;

    // Lock the controls for the flip. The buttons are marked aria-disabled
    // rather than disabled, because disabling the button that has focus would
    // drop the keyboard user's place on the page.
    this.phase = "flipping";
    this.amountInput.readOnly = true;
    this.setBetButtonsEnabled(false);

    const outcome = flipCoin();
    this.spinCoin(outcome);
    window.setTimeout(() => this.settle(side, betCents, outcome), FLIP_MS);
  }

  // Turns the coin for the length of a flip so that it lands showing the
  // outcome. With reduced motion it stays still and dims instead.
  private spinCoin(outcome: Side): void {
    const landing = outcome === "heads" ? 0 : 180;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.coin.classList.add("is-flipping");
    if (reduceMotion || typeof this.coinBody.animate !== "function") {
      return;
    }

    // Spin forwards from wherever the coin rests through whole turns, then on
    // by however much more brings the outcome's face up.
    const from = this.coinAngle;
    const to = from + COIN_TURNS * 360 + ((landing - from + 360) % 360);
    this.coinAnimation = this.coinBody.animate(
      [{ transform: `rotateX(${from}deg)` }, { transform: `rotateX(${to}deg)` }],
      { duration: FLIP_MS, easing: COIN_EASING, fill: "forwards" },
    );
  }

  // Lands the coin, pays or collects the bet, and ends the game if it is over.
  private settle(side: Side, betCents: number, outcome: Side): void {
    // Rest the coin on the outcome's face. The resting angle is set before
    // the animation is cancelled so the coin never shows a frame in between.
    this.coinAngle = outcome === "heads" ? 0 : 180;
    this.coinBody.style.transform = `rotateX(${this.coinAngle}deg)`;
    this.coinAnimation?.cancel();
    this.coinAnimation = undefined;
    this.coin.classList.remove("is-flipping");

    this.flips += 1;
    const won = side === outcome;
    this.balanceCents += won ? betCents : -betCents;
    this.status.textContent = `${sideName(outcome)}: you ${won ? "won" : "lost"} ${formatCents(betCents)}.`;

    // The maximum holds the balance at $250 and ends the game.
    const capped = this.balanceCents >= MAXIMUM_PAYOUT_CENTS;
    if (capped) {
      this.balanceCents = MAXIMUM_PAYOUT_CENTS;
    }
    this.renderFigures();
    this.balanceChart.record(this.balanceCents, outcome);
    if (capped) {
      this.end("cap");
      return;
    }
    if (this.balanceCents < MINIMUM_BET_CENTS) {
      this.end("bust");
      return;
    }
    if (Date.now() >= this.deadline) {
      this.end("time");
      return;
    }

    this.phase = "betting";
    this.amountInput.readOnly = false;
    this.setBetButtonsEnabled(true);
    this.showHint();
  }

  // Finishes the game and puts the payout where the betting controls were.
  private end(reason: EndReason): void {
    this.phase = "over";
    window.clearInterval(this.clockTimer);
    this.clockTimer = undefined;
    this.renderClock();

    this.summaryReason.textContent =
      reason === "cap"
        ? "You reached the maximum payout."
        : reason === "bust"
          ? "You went bust."
          : "Time is up.";
    const flipCount = `${this.flips} ${this.flips === 1 ? "flip" : "flips"}`;
    this.summaryPayout.textContent = `Your payout: ${formatCents(this.balanceCents)} after ${flipCount}.`;

    // Only take focus if it was inside the game, which the panel being
    // swapped out would otherwise strand; never pull it away from elsewhere.
    const focusWasInGame = this.root.contains(document.activeElement);
    this.swap(this.summary, this.controls);
    if (focusWasInGame) {
      this.againButton.focus();
    }
  }

  // Shows the balance, the flip count and the maximum payout once revealed.
  private renderFigures(): void {
    this.balanceText.textContent = formatCents(this.balanceCents);
    this.flipsText.textContent = String(this.flips);
    this.capText.textContent = this.capRevealed ? formatCents(MAXIMUM_PAYOUT_CENTS) : "Hidden";
    this.capText.classList.toggle("is-revealed", this.capRevealed);
  }

  // Shows the time left, touching the page only when the text changes.
  private renderClock(): void {
    const text = formatClock(this.deadline - Date.now());
    if (this.clockText.textContent !== text) {
      this.clockText.textContent = text;
    }
  }

  // Shows the range of bets allowed under the amount field, or, given a
  // problem, shows that instead and marks the field invalid.
  private showHint(problem?: string): void {
    const range = `Any amount from ${formatCents(MINIMUM_BET_CENTS)} to ${formatCents(this.balanceCents)}.`;
    this.hint.textContent = problem ?? range;
    this.hint.classList.toggle("is-error", problem !== undefined);
    if (problem === undefined) {
      this.amountInput.removeAttribute("aria-invalid");
    } else {
      this.amountInput.setAttribute("aria-invalid", "true");
    }
  }

  // Marks the two bet buttons usable or not, without moving focus.
  private setBetButtonsEnabled(enabled: boolean): void {
    for (const button of this.betButtons) {
      button.setAttribute("aria-disabled", String(!enabled));
    }
  }

  // Shows one of a pair (the two screens, or the betting controls and the
  // end-of-game message) and hides the other. The two panels both stay in
  // the layout (see the stylesheet), so the game keeps its size when one
  // replaces the other.
  private swap(shown: HTMLElement, hidden: HTMLElement): void {
    shown.hidden = false;
    hidden.hidden = true;
  }
}

// Starts every game on the page once, however many times this runs.
function initializeKellyGames(): void {
  document.querySelectorAll<HTMLElement>("[data-kelly-game]").forEach((root) => {
    if (root.dataset.kellyInitialized === "true") {
      return;
    }
    root.dataset.kellyInitialized = "true";
    new KellyGame(root);
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeKellyGames, { once: true });
} else {
  initializeKellyGames();
}
