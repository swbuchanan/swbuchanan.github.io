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
 * - Session: thirty minutes (section 1, section 2).
 * - Flip: the coin stays "in a flipping mode for about 4 seconds" (footnote
 *   10), which is also what limits a session to about 300 flips.
 * - Maximum payout: $250, ten times the stake (section 2). Players were told
 *   that a maximum existed but not its size (section 2, footnote 4); it "would
 *   be revealed if and when subjects placed a bet that if successful would
 *   make their balance greater than or equal to the cap" (section 2).
 * - Payout: the ending balance, subject to the maximum (section 1, section 2).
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
 * - A flip already in the air when the 30 minutes run out still lands and
 *   counts; no new bet can be placed after that.
 * - The paper does not describe the betting screen beyond the description
 *   and the cap's reveal, so it shows only what a player needs: the balance,
 *   the time left, the number of flips, the maximum payout once revealed, the
 *   coin and the last result.
 * - The pre- and post-game questionnaires (section 2) are left out, because
 *   this copy collects nothing.
 * - A finished game can be played again from the start.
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

// How long a game lasts and how long each flip takes, in milliseconds.
const SESSION_MS = 30 * 60 * 1000;
const FLIP_MS = 4_000;

// How many whole turns the coin makes before landing; with the easing below
// this reads as a fast toss that slows to a stop over the four seconds.
const COIN_TURNS = 9;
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
// It rounds up, so the clock shows 30:00 for the whole first second and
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

  // Starts a fresh 30-minute game from the rules screen.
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
    if (this.balanceCents >= MAXIMUM_PAYOUT_CENTS) {
      this.balanceCents = MAXIMUM_PAYOUT_CENTS;
      this.renderFigures();
      this.end("cap");
      return;
    }
    this.renderFigures();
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
