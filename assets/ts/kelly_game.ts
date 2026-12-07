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
 * - Payout: the ending balance (section 1, section 2), with no maximum.
 *
 * Three things depart from the paper at Steven's request: a session lasts
 * five minutes instead of thirty, and a flip takes half a second instead of
 * about four, so a game is quicker to play; and there is no maximum payout.
 * The paper capped payouts at $250, ten times the stake (section 2), told
 * players that a maximum existed but not its size until a bet could reach it
 * (section 2, footnote 4), and ended a session that reached it (footnote 5).
 * Here a balance can grow without limit, so money is held in BigInt cents,
 * exact at any size, and the chart's balance axis is logarithmic.
 *
 * Where the paper is silent, this takes the simplest reading:
 *
 * - Going bust (a balance below the $0.01 minimum bet, which in whole cents
 *   means $0.00) ends the game, since no further bet is possible.
 * - A flip already in the air when the five minutes run out still lands and
 *   counts; no new bet can be placed after that.
 * - The paper does not describe the betting screen beyond the description
 *   and the cap's reveal, so it shows only what a player needs: the balance,
 *   the time left, the number of flips, the coin and the last result.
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
type EndReason = "time" | "bust";

// All money is held in whole cents, as BigInt, so that bets and balances are
// exact however large they grow: with no maximum payout, 600 winning flips
// could take a balance far past the 2^53 cents (about $90 trillion) up to
// which a Number holds whole cents exactly.
const STARTING_BALANCE_CENTS = 2_500n;
const MINIMUM_BET_CENTS = 1n;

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

// An amount of money as it is shown: its text, and for amounts of a thousand
// trillion dollars or more the power of ten that the text ends in, which is
// set as a superscript ("$1.23 × 10" and 15 for $1.23 × 10¹⁵).
interface Money {
  text: string;
  power?: number;
}

// Amounts below a million dollars are shown exactly, in US dollars, the
// experiment's currency, such as $1,234.50.
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const EXACT_BELOW_CENTS = 100_000_000n;

// The short-scale suffixes for millions, billions and trillions of dollars.
const SCALE_SUFFIXES = ["M", "B", "T"];

// Formats a number of cents as US dollars. Below a million dollars it shows
// the exact amount, such as $1,234.50; from a million it shows three
// significant figures and a suffix, such as $1.23M, $45.6B or $789T; and from
// a thousand trillion a power of ten, such as $1.23 × 10¹⁵. So no amount,
// however large, takes more room than $999,999.99, and every figure in the
// game keeps its place. A shortened amount is cut down, never rounded up, so
// it is never more than the balance it shows: typed in as it reads, it is
// always a bet that can be placed. (Intl's compact notation would round up
// in browsers without its roundingMode option, and runs out of suffixes
// after T, writing $1,000,000T for a quintillion.)
function money(cents: bigint): Money {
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
function trimDecimals(figure: string): string {
  return figure.includes(".") ? figure.replace(/0+$/, "").replace(/\.$/, "") : figure;
}

// A number of dollars as a figure times a power of ten: $10¹⁵ for 1, and
// $1.23 × 10¹⁵ otherwise.
function powerOfTen(figure: string, power: number): Money {
  return { text: figure === "1" ? "$10" : `$${figure} × 10`, power };
}

// An amount as plain text, for screen readers: the power of ten in words.
function spokenMoney(cents: bigint): string {
  const { text, power } = money(cents);
  return power === undefined ? text : `${text.replace("×", "times")} to the power ${power}`;
}

// An amount as nodes to put on the page, with the power of ten in a <sup>.
function moneyNodes({ text, power }: Money): (string | Node)[] {
  if (power === undefined) {
    return [text];
  }
  const superscript = document.createElement("sup");
  superscript.textContent = String(power);
  return [text, superscript];
}

// Shows an amount of cents, among other text, as an element's content.
function showText(element: Element, ...parts: (string | bigint)[]): void {
  element.replaceChildren(
    ...parts.flatMap((part) => (typeof part === "bigint" ? moneyNodes(money(part)) : [part])),
  );
}

// Writes cents as plain dollars and cents with no separators, such as
// 1234567.50, as the player would type them into the amount field.
function plainDollars(cents: bigint): string {
  return `${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`;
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
// could mean 2.5 or 25 depending on where the player lives; the field shows
// each bet placed as plain digits (see plainDollars), however large.
function parseCents(text: string): bigint | null {
  const amount = text.trim().replace(/^\$\s*/, "");
  const match = /^(\d*)(?:\.(\d{0,2}))?$/.exec(amount);
  if (!match) {
    return null;
  }
  const [, whole, fraction = ""] = match;
  if (whole === "" && fraction === "") {
    return null;
  }
  return BigInt(whole || "0") * 100n + BigInt(fraction.padEnd(2, "0"));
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

// The flip axis steps.
const FLIP_STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1_000];

// The balance axis is logarithmic unless the player switches it to linear
// with the buttons under the chart. With no maximum payout the three lines
// can end a game powers of ten apart (Kelly's 20% often reaches millions of
// dollars while Bet 50% sinks towards $0), and on a linear axis every line but
// the highest would lie flat along the bottom. On a log axis equal heights are
// equal ratios, so every line keeps its shape, and a line's slope is its
// growth rate, which is what the Kelly criterion makes largest.
//
// The log axis runs between whole powers of ten, from the one at or below the lowest
// balance above $0 to the one at or above the highest, so always at least $10
// to $100 around the $25 stake. On a short range it has gridlines and labels
// at the powers of ten and the twos and fives between ($10, $20, $50, $100).
// On a taller one it has them at every power of ten, or, counting from $1,
// every few (every third gives $1, $1K, $1M, $1B), with the top moved up to
// the next labelled power; the lowest power of ten keeps its gridline and is
// labelled when there is room. $0 has no place on a log axis, so once a line
// falls to $0 the plot gives it a row of its own at the bottom, a label's
// height below the lowest power of ten.
const DECADE_STEPS = [1, 2, 3, 6, 9, 12, 15, 30, 60, 90, 150, 300];

// The smallest gap between two labels on the balance axis, in multiples of
// the root font size.
const BALANCE_LABEL_GAP = 1.25;

// The base-10 logarithm of a number of cents, which may be too large for a
// Number to hold exactly or at all; -Infinity for $0.
function log10Cents(cents: bigint): number {
  if (cents <= 0n) {
    return -Infinity;
  }
  const digits = cents.toString();
  return digits.length - 15 + Math.log10(Number(digits.slice(0, 15).padEnd(15, "0")));
}

// Writes a whole number times a power of ten as a decimal: 15 and -1 give
// 1.5, and 5 and 2 give 500.
function shiftDecimal(figure: number, power: number): string {
  const digits = String(figure);
  if (power >= 0) {
    return digits + "0".repeat(power);
  }
  const padded = digits.padStart(1 - power, "0");
  return trimDecimals(`${padded.slice(0, power)}.${padded.slice(power)}`);
}

// The label for a gridline at a whole number times a power of ten cents:
// $0, $0.01, $0.20, $5, $25, $500, $1K, $1.5M, $10¹⁵, $2 × 10¹⁵. Unlike the
// figures above the chart, it shortens thousands too, so labels stay short.
function axisLabel(figure: number, powerCents: number): Money {
  if (figure === 0) {
    return { text: "$0" };
  }
  let power = powerCents - 2;
  while (figure % 10 === 0) {
    figure /= 10;
    power += 1;
  }
  // The power of ten of the amount's leading digit, in dollars.
  const magnitude = power + String(figure).length - 1;
  if (magnitude < 3) {
    const amount = shiftDecimal(figure, power);
    return { text: power < 0 ? dollars.format(Number(amount)) : `$${amount}` };
  }
  const scale = Math.floor(magnitude / 3);
  const suffixes = ["K", ...SCALE_SUFFIXES];
  if (scale <= suffixes.length) {
    return { text: `$${shiftDecimal(figure, power - 3 * scale)}${suffixes[scale - 1]}` };
  }
  return powerOfTen(shiftDecimal(figure, power - magnitude), magnitude);
}

// Which balance axis the chart draws.
type Scale = "log" | "linear";

// How the balance axis maps amounts to heights: on a log axis, the powers of
// ten (in cents) at its bottom and top and the height between them, which is
// the plot's height less the $0 row when there is one; on a linear axis, the
// amount in cents at its top.
type AxisScale =
  | { scale: "log"; lowPower: number; highPower: number; logHeight: number }
  | { scale: "linear"; topCents: number };

// A balance axis: its scale and its gridlines, each at an amount in cents,
// with its label if it has one.
interface BalanceAxis {
  scale: AxisScale;
  gridlines: { cents: number; label?: Money }[];
}

// The log axis for a set of balances, as DECADE_STEPS describes. Gridlines
// are a figure (1, 2 or 5) times a power of ten cents: the twos and fives
// between the powers of ten when the closest pair of them, one and two, would
// be a label's height apart; otherwise every power of ten or every few. The
// steps count powers of ten dollars, 2 more than cents. Every line starts at
// the $25 stake, so there is always a balance above $0 to span.
function logAxis(balances: readonly bigint[], plotHeight: number, gap: number): BalanceAxis {
  const logs = balances.filter((cents) => cents > 0n).map(log10Cents);
  const hasZero = balances.some((cents) => cents <= 0n);
  const logHeight = plotHeight - (hasZero ? gap : 0);
  const lowPower = Math.floor(Math.min(...logs));
  let highPower = Math.ceil(Math.max(...logs));
  const gridlines: BalanceAxis["gridlines"] = [];
  const gridline = (figure: number, power: number, labelled = true): void => {
    const label = labelled ? axisLabel(figure, power) : undefined;
    gridlines.push({ cents: figure * 10 ** power, label });
  };
  if ((logHeight / (highPower - lowPower)) * Math.log10(2) >= gap) {
    for (let power = lowPower; power < highPower; power += 1) {
      gridline(1, power);
      gridline(2, power);
      gridline(5, power);
    }
    gridline(1, highPower);
  } else {
    const top = (step: number): number => Math.ceil((highPower - 2) / step) * step + 2;
    const fits = (step: number): boolean => logHeight * step >= gap * (top(step) - lowPower);
    const step = DECADE_STEPS.find(fits) ?? DECADE_STEPS[DECADE_STEPS.length - 1];
    highPower = top(step);
    const first = Math.ceil((lowPower - 2) / step) * step + 2;
    if (first > lowPower) {
      gridline(1, lowPower, ((first - lowPower) / (highPower - lowPower)) * logHeight >= gap);
    }
    for (let power = first; power <= highPower; power += step) {
      gridline(1, power);
    }
  }
  if (hasZero) {
    gridlines.push({ cents: 0, label: { text: "$0" } });
  }
  return { scale: { scale: "log", lowPower, highPower, logHeight }, gridlines };
}

// The linear axis for a set of balances: from $0 to a round amount at or
// above the highest, with gridlines every step of 1, 2 or 5 times a power of
// ten cents, using as few steps as cover the highest balance in at most five
// intervals that are each at least a label's height. It is worked out in
// BigInt, so it is exact however large the balances are.
function linearAxis(balances: readonly bigint[], plotHeight: number, gap: number): BalanceAxis {
  const highest = balances.reduce((high, cents) => (cents > high ? cents : high), 1n);
  const intervals = BigInt(Math.max(1, Math.min(5, Math.floor(plotHeight / gap))));
  // Start from the power of ten at or below the smallest step that would do,
  // and try 1, 2 and 5 times it, then the next power; ten times that power
  // always does, so this ends within four tries.
  let power = (highest / intervals).toString().length - 1;
  for (;;) {
    for (const figure of [1, 2, 5]) {
      const step = BigInt(figure) * 10n ** BigInt(power);
      const count = (highest + step - 1n) / step;
      if (count <= intervals) {
        const gridlines: BalanceAxis["gridlines"] = [];
        for (let k = 0n; k <= count; k += 1n) {
          gridlines.push({ cents: Number(k * step), label: axisLabel(Number(k) * figure, power) });
        }
        return { scale: { scale: "linear", topCents: Number(count * step) }, gridlines };
      }
    }
    power += 1;
  }
}

// The flip axis always spans at least this many flips, so the first few do
// not each take a fifth of the chart's width.
const MINIMUM_FLIP_SPAN = 10;

// The chart's margins around the plot, in multiples of the root font size:
// room for the balance labels on the left (more when a label is wider than
// that) and the flip labels underneath, and for the dots and their rings at
// the top and right.
const CHART_MARGIN = { left: 2.6, right: 0.5, top: 0.5, bottom: 1.3 };

// The two strategies the chart sets beside the player's own balance. Each
// replays the player's flips, betting heads every time with a fixed share of
// its balance, under the game's own rules (see Strategy below).
//
// - Kelly: 2p - 1 = 20% of the balance, the Kelly criterion. The paper's
//   section 3, "Optimal Strategy", sets it out as "an optimal betting
//   strategy for maximizing the rate of growth of wealth". With no maximum
//   payout it is the share that makes a balance grow fastest over many
//   flips; a player who cared only about the expected payout would bet
//   everything on every flip, which almost always ends bust.
// - Half: 50% of the balance, a bolder fixed share for comparison.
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
// player's game it has no maximum, and it stops when the balance falls below
// the minimum bet; from then on its balance stays at $0.00.
class Strategy {
  readonly balances: bigint[] = [STARTING_BALANCE_CENTS];
  private readonly percent: bigint;

  constructor(percent: number) {
    this.percent = BigInt(percent);
  }

  play(outcome: Side): void {
    let balance = this.balances[this.balances.length - 1];
    if (balance >= MINIMUM_BET_CENTS) {
      const share = (balance * this.percent) / 100n;
      const bet = share > MINIMUM_BET_CENTS ? share : MINIMUM_BET_CENTS;
      balance += outcome === "heads" ? bet : -bet;
    }
    this.balances.push(balance);
  }
}

// One line on the chart: its legend entry, its line and its dot.
interface Series {
  name: string;
  balances: () => readonly bigint[];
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
  private history: bigint[] = [STARTING_BALANCE_CENTS];
  private strategies: Strategy[] = [];

  // The flip a pointer is over, and the flip picked with the keyboard; the
  // pointer wins while it is over the chart.
  private hovered: number | undefined;
  private picked: number | undefined;

  // The balance axis being drawn, and the buttons that choose it. It stays
  // as the player left it from one game to the next.
  private scale: Scale = "log";
  private readonly scaleButtons: HTMLButtonElement[];

  // The plot's geometry from the last full drawing, which the marker for the
  // chosen flip is placed by.
  private plot: {
    left: number;
    top: number;
    width: number;
    height: number;
    flipSpan: number;
    axis: AxisScale;
  } = {
    left: 0,
    top: 0,
    width: 0,
    height: 0,
    flipSpan: 1,
    axis: { scale: "log", lowPower: 0, highPower: 1, logHeight: 0 },
  };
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
    const entry = (key: string, name: string, balances: () => readonly bigint[]): Series => ({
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
    this.scaleButtons = Array.from(
      root.querySelectorAll<HTMLButtonElement>(".kelly-game__scale-option"),
    );
    for (const button of this.scaleButtons) {
      button.addEventListener("click", () => {
        this.setScale(button.dataset.scale === "linear" ? "linear" : "log");
      });
    }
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

  // Draws the balance axis as log or linear, and presses that one's button.
  private setScale(scale: Scale): void {
    this.scale = scale;
    for (const button of this.scaleButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.scale === scale));
    }
    this.draw();
  }

  // Adds the player's balance after a flip, and plays the strategies on the
  // same flip.
  record(balanceCents: bigint, outcome: Side): void {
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

  // The height on the chart of a balance, in cents as a BigInt or a Number,
  // or of the logarithm of one. A log axis puts $0 on its own row at the
  // bottom.
  private yOf(cents: bigint | number): number {
    const { top, height, axis } = this.plot;
    if (axis.scale === "linear") {
      return top + height * (1 - Number(cents) / axis.topCents);
    }
    if (cents <= 0) {
      return top + height;
    }
    const log = typeof cents === "bigint" ? log10Cents(cents) : Math.log10(cents);
    const { lowPower, highPower, logHeight } = axis;
    return top + logHeight * (1 - (log - lowPower) / (highPower - lowPower));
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
    const top = CHART_MARGIN.top * rem;
    const plotHeight = height - top - CHART_MARGIN.bottom * rem;

    // The balance axis covers every balance on any line so far (see
    // logAxis and linearAxis); the flip axis runs from 0 to the latest flip.
    const balances = this.series.flatMap((series) => series.balances());
    const gap = BALANCE_LABEL_GAP * rem;
    const axis =
      this.scale === "log"
        ? logAxis(balances, plotHeight, gap)
        : linearAxis(balances, plotHeight, gap);

    // The balance labels are set first and measured, so that the plot starts
    // just right of the widest when it is too wide for the usual margin.
    this.svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const labels = svgElement("g", "kelly-game__axis");
    const balanceLabels = axis.gridlines.map(({ label }) => {
      if (label === undefined) {
        return undefined;
      }
      const text = svgElement("text", "", { "text-anchor": "end", dy: "0.35em" });
      text.textContent = label.text;
      if (label.power !== undefined) {
        const superscript = svgElement("tspan", "kelly-game__power", { dy: "-0.45em" });
        superscript.textContent = String(label.power);
        text.append(superscript);
      }
      labels.append(text);
      return text;
    });
    this.svg.replaceChildren(labels);
    const widest = Math.max(0, ...balanceLabels.map((text) => text?.getBBox().width ?? 0));
    const left = Math.max(CHART_MARGIN.left * rem, widest + 0.6 * rem);
    const plotWidth = width - left - CHART_MARGIN.right * rem;

    const flipSpan = Math.max(MINIMUM_FLIP_SPAN, this.history.length - 1);
    // Flip labels get at least 3rem each, so they never crowd.
    const flipStep = niceStep(flipSpan, FLIP_STEPS, Math.max(1, Math.floor(plotWidth / (3 * rem))));
    this.plot = { left, top, width: plotWidth, height: plotHeight, flipSpan, axis: axis.scale };

    const grid = svgElement("g", "kelly-game__grid");
    axis.gridlines.forEach(({ cents }, index) => {
      const y = this.yOf(cents);
      grid.append(svgElement("line", "", { x1: left, x2: left + plotWidth, y1: y, y2: y }));
      balanceLabels[index]?.setAttribute("x", String(left - 0.4 * rem));
      balanceLabels[index]?.setAttribute("y", String(y));
    });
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
      showText(series.value, cents);
      values.push(`${series.name} ${spokenMoney(cents)}`);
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
          ? ["Enter an amount to bet."]
          : ["Enter dollars and whole cents."]
        : betCents < MINIMUM_BET_CENTS
          ? ["The smallest bet is ", MINIMUM_BET_CENTS, "."]
          : betCents > this.balanceCents
            ? ["You can bet at most ", this.balanceCents, "."]
            : undefined;
    if (betCents === null || problem !== undefined) {
      this.showHint(problem);
      this.amountInput.focus();
      return;
    }

    // Tidy what was typed ("5" becomes "5.00") so the field shows the bet
    // exactly as placed, and leave it there as the default for the next flip.
    this.amountInput.value = plainDollars(betCents);
    this.showHint();

    // The messages are kept short: the stylesheet reserves room for the
    // longest, "Flipping $999,999.99 on heads.", so that the controls below
    // never move.
    showText(this.status, "Flipping ", betCents, ` on ${side}.`);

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
  private settle(side: Side, betCents: bigint, outcome: Side): void {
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
    showText(this.status, `${sideName(outcome)}: you ${won ? "won" : "lost"} `, betCents, ".");

    this.renderFigures();
    this.balanceChart.record(this.balanceCents, outcome);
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

    this.summaryReason.textContent = reason === "bust" ? "You went bust." : "Time is up.";
    const flipCount = `${this.flips} ${this.flips === 1 ? "flip" : "flips"}`;
    showText(this.summaryPayout, "Your payout: ", this.balanceCents, ` after ${flipCount}.`);

    // Only take focus if it was inside the game, which the panel being
    // swapped out would otherwise strand; never pull it away from elsewhere.
    const focusWasInGame = this.root.contains(document.activeElement);
    this.swap(this.summary, this.controls);
    if (focusWasInGame) {
      this.againButton.focus();
    }
  }

  // Shows the balance and the flip count.
  private renderFigures(): void {
    showText(this.balanceText, this.balanceCents);
    this.flipsText.textContent = String(this.flips);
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
  private showHint(problem?: (string | bigint)[]): void {
    const range = ["Any amount from ", MINIMUM_BET_CENTS, " to ", this.balanceCents, "."];
    showText(this.hint, ...(problem ?? range));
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
