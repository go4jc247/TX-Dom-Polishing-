// A scripted player on one phone: it answers each choice card the same way every time and plays the first legal tile
// in its hand when its tag has the turn, with a finger's taps. With the deals fixed, the whole game is the same every
// run. It counts the cards it answered and the moves it made, so a test can check the game reached what it is meant to.

import type { Phone, Table } from "./phone.ts";
import { WAIT_MS, fingerTap, handTiles, readTable, swipeUp, tapCard, waitUntil, within } from "./phone.ts";

/** How long a tapped tile has to start leaving the hand before the tap counts as ignored. */
const TAP_MS = 2_000;

/** How this player differs from the plain one: which special bids it makes and where it puts the bid slider. */
export interface Script {
  /** Declares Low at its first bid where the card offers it (at the slider's highest bid that does). */
  readonly nelloFirst?: boolean;
  /** Shoots the moon at its first bid once this many hands are over. */
  readonly shootAfterHands?: number;
  /** Moves the bid slider to this step (or its top, if lower) before bidding; none leaves it where it opens. */
  readonly bidStep?: number;
}

type Answer = (player: Player, table: Table) => Promise<string>;

const tapText =
  (text: string): Answer =>
  async (player) => {
    await tapCard(player.phone.page, text);
    return text;
  };

/** Each card by the start of its head, and its answer. */
const ANSWERS: readonly (readonly [string, Answer])[] = [
  [
    "Who sits out?",
    async (player) => {
      await fingerTap(player.phone.page, player.phone.page.locator(".panel button.sitOut").last());
      return "Sit out";
    },
  ],
  ["Your bid", (player, table) => player.bid(table)],
  ["Trade for the widow?", (player) => player.tradeWidow()],
  ["Choose trump", (player) => player.chooseTrump()],
  ["Call for the double", tapText("No")],
  ["Lay down", tapText("No Thanks")],
  ["Doubles in Low?", tapText("Regular")],
  ["Doubles", tapText("Yes")],
];

export class Player {
  readonly phone: Phone;
  readonly #script: Script;
  /** How many times each card was answered, by its head (hand ends as "Next Hand"). */
  readonly answered = new Map<string, number>();
  /** How many times each move was made, by what step gave: "Low", "Shoot the Moon", "Confirm", "play" and so on. */
  readonly moves = new Map<string, number>();
  handsDone = 0;
  plays = 0;
  gameOver = false;
  #declaredNello = false;
  #shot = false;

  constructor(phone: Phone, script: Script = {}) {
    this.phone = phone;
    this.#script = script;
  }

  /**
   * One look at the table (or the look given, so a caller that checked it acts on what it checked) and the move it
   * calls for; gives what was done, or null when there was nothing to do.
   */
  async step(seen?: Table): Promise<string | null> {
    if (this.gameOver) return null;
    const table = seen ?? (await readTable(this.phone.page));
    let move: string | null = null;
    if (table.head !== null && !table.locked) move = await this.#answer(table);
    else if (table.head === null && table.myTurn) move = await this.#play(table);
    if (move !== null) this.moves.set(move, (this.moves.get(move) ?? 0) + 1);
    return move;
  }

  async #answer(table: Table): Promise<string | null> {
    const head = table.head ?? "";
    if (head === "You won!" || head === "You lost") {
      this.gameOver = true;
      this.#count(head);
      return head;
    }
    if (table.buttons.some((button) => button.enabled && button.text === "Next Hand")) {
      this.handsDone += 1;
      this.#count("Next Hand");
      await tapCard(this.phone.page, "Next Hand");
      return "Next Hand";
    }
    const entry = ANSWERS.find(([start]) => head.startsWith(start));
    if (entry === undefined) return null;
    this.#count(entry[0]);
    return entry[1](this, table);
  }

  /** The bid card: Low or a shoot when the script calls for one, else a bid if the card allows it, else a pass. */
  async bid(table: Table): Promise<string> {
    const page = this.phone.page;
    if (this.#script.nelloFirst === true && !this.#declaredNello && (await this.#offerNello())) {
      this.#declaredNello = true;
      await fingerTap(page, page.locator(".panel button.nello:enabled").first());
      return "Low";
    }
    const enabled = (text: string): boolean =>
      table.buttons.some((button) => button.enabled && button.text.startsWith(text));
    const shootDue = this.#script.shootAfterHands !== undefined && this.handsDone >= this.#script.shootAfterHands;
    if (shootDue && !this.#shot && enabled("Shoot the Moon")) {
      this.#shot = true;
      await tapCard(page, "Shoot the Moon");
      return "Shoot the Moon";
    }
    if (!enabled("Bid")) {
      await tapCard(page, "Pass");
      return "Pass";
    }
    if (this.#script.bidStep !== undefined) await this.#slideTo(this.#script.bidStep);
    await tapCard(page, "Bid");
    return "Bid";
  }

  /** Puts the bid slider on its highest step that offers Low; false when none does. */
  async #offerNello(): Promise<boolean> {
    return this.phone.page.evaluate(() => {
      const slider = document.querySelector<HTMLInputElement>(".panel .slider");
      if (slider === null) return false;
      for (let step = Number(slider.max); step >= 0; step--) {
        slider.value = String(step);
        slider.dispatchEvent(new Event("input", { bubbles: true }));
        const nello = document.querySelector<HTMLButtonElement>(".panel button.nello");
        if (nello !== null && !nello.disabled) return true;
      }
      return false;
    });
  }

  async #slideTo(step: number): Promise<void> {
    await this.phone.page.evaluate((wanted: number) => {
      const slider = document.querySelector<HTMLInputElement>(".panel .slider");
      if (slider === null) return;
      slider.value = String(Math.min(Number(slider.max), wanted));
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    }, step);
  }

  /** The widow card: the first time, the first hand tile swiped up and its button, now Confirm; after that, Keep Hand. */
  async tradeWidow(): Promise<string> {
    const page = this.phone.page;
    const first = handTiles(await readTable(page))[0];
    if (this.answered.get("Trade for the widow?") !== 1 || first === undefined) {
      await tapCard(page, "Keep Hand");
      return "Keep Hand";
    }
    await swipeUp(page, first.x, first.y);
    const confirm = page.locator(".panel button", { hasText: "Confirm" });
    await waitUntil("Keep Hand to read Confirm after a swipe up (John)", WAIT_MS, () => confirm.isVisible());
    await tapCard(page, "Confirm");
    return "Confirm";
  }

  /** The trump card (R-108): Low when the script calls for one and the card offers it, else the first pip; then Confirm. */
  async chooseTrump(): Promise<string> {
    const page = this.phone.page;
    const nello = page.locator(".panel button.nello:enabled");
    const confirm = page.locator(".panel button.confirm");
    if (this.#script.nelloFirst === true && !this.#declaredNello && (await nello.count()) > 0) {
      this.#declaredNello = true;
      await fingerTap(page, nello.first());
      await fingerTap(page, confirm);
      return "Low";
    }
    await fingerTap(page, page.locator(".panel button.pip").first());
    await fingerTap(page, confirm);
    return "pip";
  }

  /**
   * Taps the first legal tile in the hand, checks nothing covers it, and gives "play" once it leaves its place. A tap
   * while the table still catches up with the latest move is ignored, as it is for a person, so it gives null then and
   * the next step taps again.
   */
  async #play(table: Table): Promise<string | null> {
    const pick = handTiles(table).find((tile) => !tile.dim);
    if (pick === undefined) return null;
    const page = this.phone.page;
    const onTop = await page.evaluate(
      ([x, y]: readonly [number, number]) => {
        const element = document.elementFromPoint(x, y);
        return element?.closest(".tile") ? "tile" : (element?.className.toString() ?? "nothing");
      },
      [pick.x, pick.y] as const,
    );
    if (onTop !== "tile") throw new Error(`${this.phone.name}: a hand tile is covered by "${onTop}"`);
    await page.touchscreen.tap(pick.x, pick.y);
    const tile = page.locator(".tiles .tile").nth(pick.index);
    const left = await within(TAP_MS, async () => {
      const box = await tile.boundingBox();
      return box !== null && Math.hypot(box.x + box.width / 2 - pick.x, box.y + box.height / 2 - pick.y) > 20;
    });
    if (!left) return null;
    this.plays += 1;
    return "play";
  }

  #count(head: string): void {
    this.answered.set(head, (this.answered.get(head) ?? 0) + 1);
  }
}
