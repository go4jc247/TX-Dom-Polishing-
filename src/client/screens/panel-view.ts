// The card in the open middle of the table where the player makes a choice (a bid, trump, Texas Moon's widow, the call
// for the double, laying down) or sees how a hand or the game ended. ui/panels.ts says what it offers; only the
// frame's legal moves are ever on it. The card's box (card.ts) is sized to the screen and shrinks until it fits the
// open space, and a choice can't be sent twice: once one is sent, the card waits for the frame it brings.

import type { Action } from "../../engine/games.ts";
import type { Contract } from "../../engine/core/contract.ts";
import type { RoomInfo } from "../../protocol/messages.ts";
import type { Pip, Tile } from "../../engine/tiles.ts";
import { suitSquare } from "../ui/domino.ts";
import { HINT_MS, moveKey } from "../ui/hint.ts";
import type { Geometry } from "../ui/layout/frame.ts";
import type { BidMenu, ContractMenu, Marks, Panel, SitOutChoice } from "../ui/panels.ts";
import { layDownOffer } from "../ui/claim-words.ts";
import {
  canBid,
  canLayDown,
  contractMove,
  currentMarks,
  extraAt,
  extraFor,
  leaderName,
  NO_MARKS,
  panelOf,
  stepOf,
} from "../ui/panels.ts";
import type { Table } from "../ui/table.ts";
import type { CardSpot } from "./card.ts";
import { Card } from "./card.ts";
import { button, el } from "./dom.ts";
import { explained, handEndParts, teamEndParts } from "./hand-end.ts";
import { WhyBox } from "./why-box.ts";
import type { Sounds } from "./sound.ts";
import type { SeriesCard } from "../ui/series-words.ts";
import { seriesCard } from "../ui/series-words.ts";

/** What the card's buttons do. */
export interface PanelActions {
  /** Sends a move; false if it could not be sent. */
  act(action: Action): boolean;
  /** Done looking at the hand's result. */
  ready(): boolean;
  /** Starts the next game (the room's leader). */
  start(): boolean;
  /** After a Texas Moon game: offers the next best-of match, or agrees to the one on offer. */
  bestOf(): boolean;
  /** Turns down the best-of on offer. */
  noBestOf(): boolean;
  /** The way out once a game is over: "Home" alone, "Leave" online. */
  readonly exitLabel: string;
  exit(): void;
  /**
   * A study deal on the table (bot analysis): what Next Hand becomes ("New Shuffle" when you play it yourself, null when
   * watching), with Bot Analysis beside it to go back; null in an ordinary game.
   */
  readonly study: { readonly next: string | null } | null;
  openAnalysis(): void;
  /** Playing a study deal yourself: the same deal again, to play it another way. */
  replayDeal(): void;
}

type Content = Panel | { readonly kind: "layDown" };

/**
 * Where a card goes: a bid beside the bid labels, a hand's end clear of the hands (R-051), a lay-down offer as a bar
 * between the trick and your hand (John), the rest in the middle.
 */
function spotOf(kind: Content["kind"]): CardSpot {
  if (kind === "bid") return "bid";
  if (kind === "layDown") return "bar";
  return kind === "teamEnd" || kind === "handEnd" ? "end" : "open";
}

function pipButtonMarkup(pip: Pip): string {
  return `${suitSquare(pip)}<span class="sr">${pip}</span>`;
}

/** What the card shows depends on: a new key redraws it. */
function cardKey(
  content: Content | null,
  table: Table,
  room: RoomInfo | null,
  latest: boolean,
  ready: boolean,
): string {
  return JSON.stringify([
    content?.kind ?? null,
    table.phase,
    table.handNo,
    table.legal,
    latest,
    ready,
    room === null ? null : [room.leader, room.series, room.offer, room.seats],
  ]);
}

export class PanelView {
  readonly #card: Card;
  readonly #actions: PanelActions;
  readonly #sounds: Sounds;
  /** Where the card may go: a bid keeps to the bid rooms, a hand's end clear of the hands. */
  #spot: CardSpot = "open";
  /** What the card was last built from: rebuilt only when this changes, so a slider keeps its place. */
  #key = "";
  #latest = false;
  /** What the card was last drawn from. */
  #last: { readonly table: Table; readonly room: RoomInfo | null; readonly latest: boolean } | null = null;
  /** A choice has been sent and the card waits for the frame it brings. */
  #busy = false;
  /** Next Hand tapped, or the lay-down offer refused, in this hand. */
  #marks: Marks = NO_MARKS;
  /** For each move on the card, by its key: readies the card for it and returns the control that makes it (Hint). */
  readonly #hints = new Map<string, () => HTMLElement>();
  /** The bid card's own: moves the slider to a bid and returns the button that makes it, or null if none does. */
  #bidHint: ((bid: Action) => HTMLElement | null) | null = null;
  #hintTimer: ReturnType<typeof setTimeout> | undefined;
  /** The tile swiped up to trade for Texas Moon's widow, and the widow card's Confirm, which sends that trade. */
  #trade: Tile | null = null;
  #confirm: HTMLButtonElement | null = null;

  /** A lay-down's reason, in its own box over the trick history while the card hides (why-box.ts, John). */
  readonly #why: WhyBox;
  /** What the reason box says first: "You lost the hand because:" at a hand's end, nothing on the lay-down card. */
  #whyIntro = "";
  readonly #onWhy = (why: string): void => {
    this.#sounds.play("click");
    this.#why.show(this.#whyIntro, why, this.#card.node, () => this.#card.show(true));
    this.#card.show(false);
  };

  constructor(root: HTMLElement, actions: PanelActions, sounds: Sounds) {
    this.#actions = actions;
    this.#sounds = sounds;
    this.#card = new Card(root);
    this.#why = new WhyBox(root);
  }

  /** `tricks`: a full hand's tiles, for the room clear of the hands. */
  place(geo: Geometry, tricks: number): void {
    this.#card.place(geo, tricks);
    this.#why.place(geo);
  }

  /** fresh: a new frame is being shown, not a redraw of the one showing. */
  draw(table: Table, room: RoomInfo | null, latest: boolean, fresh = false): void {
    this.#last = { table, room, latest };
    this.#marks = currentMarks(this.#marks, table);
    // A new latest frame answers whatever was sent, even one lost on a dropped connection and resumed unchanged.
    if (fresh && latest) this.#busy = false;
    const content = this.#contentOf(table, room, latest);
    const key = cardKey(content, table, room, latest, this.#marks.ready === table.handNo);
    this.#latest = latest;
    if (key === this.#key) {
      this.#enable();
      return;
    }
    this.#key = key;
    this.#busy = false;
    this.#why.drop();
    this.#fill(content === null ? [] : this.#build(content, table, room, latest));
    this.#card.show(content !== null);
  }

  /** Newer frames wait behind the one shown: nothing on it may be chosen. */
  outdated(): void {
    this.#latest = false;
    this.#enable();
  }

  /** Forgets what was drawn and answered: a new game, or another way of playing, comes next. */
  reset(): void {
    this.#key = "";
    this.#busy = false;
    this.#marks = NO_MARKS;
    this.#trade = null;
  }

  /** A sent choice was refused: the card may be used again. */
  unlock(): void {
    this.#busy = false;
    this.#enable();
  }

  /** The tile chosen to trade for the widow (null: none): Confirm sends that trade. */
  trade(tile: Tile | null): void {
    this.#trade = tile;
    if (this.#confirm !== null) this.#confirm.disabled = tile === null;
  }

  /** Marks the control that makes a move, for a moment (the menu's Hint); false when the card has none for it. */
  hint(action: Action): boolean {
    const node =
      action.type === "bid" ? (this.#bidHint?.(action) ?? null) : (this.#hints.get(moveKey(action))?.() ?? null);
    if (node === null) return false;
    clearTimeout(this.#hintTimer);
    for (const marked of this.#card.node.querySelectorAll(".hinted")) marked.classList.remove("hinted");
    node.classList.add("hinted");
    this.#hintTimer = setTimeout(() => node.classList.remove("hinted"), HINT_MS);
    return true;
  }

  #contentOf(table: Table, room: RoomInfo | null, latest: boolean): Content | null {
    const panel = panelOf(table, room, latest);
    if (panel !== null) return panel;
    return latest && canLayDown(table) && this.#marks.declined !== table.handNo ? { kind: "layDown" } : null;
  }

  #build(content: Content, table: Table, room: RoomInfo | null, latest: boolean): HTMLElement[] {
    this.#spot = spotOf(content.kind);
    this.#hints.clear();
    this.#bidHint = null;
    this.#confirm = null;
    switch (content.kind) {
      case "bid":
        return this.#bid(content.menu, content.high);
      case "contract":
        return this.#contract(content.menu);
      case "nelloOnly":
        return this.#nelloOnly(content.menu);
      case "widow":
        return this.#widow();
      case "call":
        return this.#call();
      case "layDown":
        return this.#layDown(table, room);
      case "teamEnd":
        this.#whyIntro = `${content.end.title} because:`;
        return this.#handEnd(teamEndParts(content.end, this.#onWhy), table.handNo, latest);
      case "handEnd":
        this.#whyIntro = "";
        return this.#handEnd(handEndParts(content.end, this.#onWhy), table.handNo, latest);
      case "gameEnd":
        return this.#gameEnd(content, table, room, latest);
    }
  }

  /**
   * Opens on the opening bid; a step under the high bid shows on a grey Bid button that can't be pressed (D2). The
   * other bid that goes with a step (Low, or Shoot the Moon) stays beside it and is never greyed while one may be
   * bid: at a step it may not go with, it bids the nearest legal one (extraFor; R-045).
   */
  #bid(menu: BidMenu, high: string): HTMLElement[] {
    const pass = menu.pass ? [this.#move("Pass", "no", { type: "pass" })] : [];
    const heading = [el("div", "head", "Your bid"), el("div", "line", high)];
    if (menu.steps[0] === undefined) return [...heading, row(pass)];
    let index = 0;
    const value = el("div", "bidValue");
    const slider = el("input", "slider");
    slider.type = "range";
    slider.min = "0";
    slider.max = String(menu.steps.length - 1);
    slider.step = "1";
    slider.value = "0";
    const bid = this.#tap("", "go bid", () => {
      const step = menu.steps[index];
      if (step !== undefined && canBid(menu, index)) this.#send(step.bid);
    });
    const extra =
      menu.extra === null
        ? null
        : this.#tap(menu.extra.label, menu.extra.kind, () => {
            const declared = extraFor(menu, index);
            if (declared !== null) this.#send(declared);
          });
    const update = (): void => {
      index = Number(slider.value);
      const text = menu.steps[index]?.text ?? "";
      value.textContent = text;
      bid.textContent = `Bid ${text}`;
      bid.disabled = !canBid(menu, index);
      if (extra !== null) extra.disabled = extraFor(menu, index) === null;
      const span = Math.max(1, menu.steps.length - 1);
      slider.style.setProperty("--pct", `${(index / span) * 100}%`);
    };
    slider.addEventListener("input", update);
    update();
    this.#bidHint = (wanted) => {
      const at = stepOf(menu, wanted);
      if (at === -1) return null;
      slider.value = String(at);
      update();
      return extraAt(menu, at) !== null && moveKey(extraAt(menu, at) ?? wanted) === moveKey(wanted) ? extra : bid;
    };
    const choose = withChildren(el("div", "bidRow"), [value, slider]);
    return [...heading, choose, row([bid, ...(extra === null ? [] : [extra]), ...pass])];
  }

  #contract(menu: ContractMenu): HTMLElement[] {
    const pips = menu.pips.map((pip) => {
      const b = this.#move("", "pip", contractMove({ kind: "pip", pip }, null));
      b.innerHTML = pipButtonMarkup(pip);
      return b;
    });
    const others: HTMLElement[] = [];
    if (menu.doubles.length > 0) others.push(this.#variants("Doubles", "go", menu.doubles, []));
    if (menu.noTrump !== null) others.push(this.#move("No Trump", "go", contractMove(menu.noTrump, null)));
    if (menu.nello.length > 0) others.push(this.#variants("Low", "nello", menu.nello, menu.sitOut));
    return [el("div", "head", "Choose trump"), withChildren(el("div", "pips"), pips), row(others)];
  }

  /** A Nello declared with the bid: the card asks only what is left, the doubles rule if the bidder picks it, and who
   * sits out. Its first question has no Back, as there is nothing before it. */
  #nelloOnly(menu: ContractMenu): HTMLElement[] {
    const only = menu.nello.length === 1 ? menu.nello[0] : undefined;
    if (only !== undefined) return this.#sitOut(only, menu.sitOut, false);
    return this.#which(menu.nello, menu.sitOut, false);
  }

  /**
   * A choice with one variant is made at once, or with a Nello where the bidder picks who sits out, the card asks who;
   * with two variants, the card asks which.
   */
  #variants(label: string, kind: string, choices: readonly Contract[], sitOut: readonly SitOutChoice[]): HTMLElement {
    const only = choices.length === 1 ? choices[0] : undefined;
    if (only === undefined) return this.#asks(label, kind, choices, sitOut, () => this.#which(choices, sitOut, true));
    if (sitOut.length === 0) return this.#move(label, kind, contractMove(only, null));
    return this.#asks(label, kind, [only], sitOut, () => this.#sitOut(only, sitOut, true));
  }

  #which(choices: readonly Contract[], sitOut: readonly SitOutChoice[], back: boolean): HTMLElement[] {
    const nello = choices.some((c) => c.kind === "nello");
    const label = (c: Contract): string => {
      if (c.kind === "doubles") return c.followMe ? "Yes" : "No";
      return c.kind === "nello" && c.doublesOwnSuit ? "Doubles catch doubles" : "Regular";
    };
    const moves = choices.map((c) =>
      sitOut.length === 0
        ? this.#move(label(c), "go", contractMove(c, null))
        : this.#asks(label(c), "go", [c], sitOut, () => this.#sitOut(c, sitOut, true)),
    );
    const head = el("div", "head", nello ? "Doubles in Low?" : "Doubles follow me?");
    return back ? [head, row(moves), row([this.#back()])] : [head, row(moves)];
  }

  /** Tennessee 51's Nello: the bidder picks which opponent sits out, each named as the tags name them, and placed. */
  #sitOut(contract: Contract, choices: readonly SitOutChoice[], back: boolean): HTMLElement[] {
    const picks = choices.map((choice) => {
      const pick = this.#move("", "go sitOut", contractMove(contract, choice.seat));
      pick.append(el("span", "sitName", choice.name), el("span", "sitPlace", choice.place));
      return pick;
    });
    const head = el("div", "head", "Who sits out?");
    return back ? [head, row(picks), row([this.#back()])] : [head, row(picks)];
  }

  /** A button that asks the card's next question; a hint for any move that question leads to marks it. */
  #asks(
    label: string,
    kind: string,
    contracts: readonly Contract[],
    sitOut: readonly SitOutChoice[],
    next: () => HTMLElement[],
  ): HTMLElement {
    const node = this.#tap(label, kind, () => {
      this.#sounds.play("click");
      this.#fill(next());
    });
    const opponents = sitOut.length === 0 ? [null] : sitOut.map((choice) => choice.seat);
    for (const contract of contracts) {
      for (const opponent of opponents) this.#hints.set(moveKey(contractMove(contract, opponent)), () => node);
    }
    return node;
  }

  /** Back to the card's first question. */
  #back(): HTMLButtonElement {
    return this.#tap("Back", "plain", () => {
      this.#sounds.play("click");
      this.#rebuild();
    });
  }

  /**
   * Texas Moon's widow, for the bid winner: a tile swiped up from the hand trades places with the widow on the table
   * (game-screen.ts), and Confirm sends that trade; Keep Hand leaves the widow where it is.
   */
  #widow(): HTMLElement[] {
    const confirm = this.#tap("Confirm", "go", () => {
      if (this.#trade !== null) this.#send({ type: "swap", tile: this.#trade });
    });
    confirm.disabled = this.#trade === null;
    this.#confirm = confirm;
    return [
      el("div", "head", "Trade for the widow?"),
      el("div", "line", "Swipe a tile up to trade it, then tap Confirm."),
      row([confirm, this.#move("Keep Hand", "plain", { type: "keep" })]),
    ];
  }

  #call(): HTMLElement[] {
    return [
      el("div", "head", "Call for the double?"),
      row([
        this.#move("Call", "go", { type: "callDouble", call: true }),
        this.#move("No", "no", { type: "callDouble", call: false }),
      ]),
    ];
  }

  /** The lay-down card: why the hand is certain, and a button naming the tile it rests on (John). */
  #layDown(table: Table, room: RoomInfo | null): HTMLElement[] {
    const no = this.#tap("No Thanks", "no", () => {
      this.#sounds.play("click");
      this.#marks = { ...this.#marks, declined: table.handNo };
      this.#why.drop();
      this.#card.show(false);
    });
    const offer = layDownOffer(table, room);
    // As a bar (card.ts) it says only "Lay down?" beside "Why?", so the reason opens with the verdict.
    this.#whyIntro = offer.why === null ? "" : offer.head;
    const head = offer.why === null ? el("div", "head", offer.head) : explained(offer.head, offer.why, this.#onWhy);
    const ask = el("div", "barAsk", "Lay down?");
    return [ask, head, row([this.#move(offer.button, "go", { type: "layDown" }), no])];
  }

  /** The hand's end (hand-end.ts draws it), with Next Hand under it on the latest frame. */
  #handEnd(nodes: HTMLElement[], handNo: number, latest: boolean): HTMLElement[] {
    if (!latest) return nodes;
    const waiting = this.#marks.ready === handNo;
    const next = this.#tap(waiting ? "Waiting for the others…" : "Next Hand", "go", () => {
      this.#sounds.play("click");
      if (!this.#actions.ready()) return;
      this.#marks = { ...this.#marks, ready: handNo };
      next.textContent = "Waiting for the others…";
      next.disabled = true;
    });
    next.disabled = waiting;
    const foot = row(this.#studyFoot(next));
    foot.classList.add("foot");
    return [...nodes, foot];
  }

  /**
   * In a study deal: Replay Deal (the same deal again) and New Shuffle in place of Next Hand when you play it yourself
   * (neither when watching), and Bot Analysis to go back.
   */
  #studyFoot(next: HTMLButtonElement): HTMLButtonElement[] {
    const study = this.#actions.study;
    if (study === null) return [next];
    const back = this.#tap("Bot Analysis", "plain", () => {
      this.#sounds.play("click");
      this.#actions.openAnalysis();
    });
    if (study.next === null) return [back];
    next.textContent = study.next;
    const again = this.#tap("Replay Deal", "plain", () => {
      this.#sounds.play("click");
      this.#actions.replayDeal();
    });
    return [again, next, back];
  }

  #gameEnd(end: Extract<Panel, { kind: "gameEnd" }>, table: Table, room: RoomInfo | null, latest: boolean) {
    const series = seriesCard(room, table.seat);
    const nodes = [
      el("div", `head big ${end.won ? "good" : "bad"}`, end.won ? "You won!" : "You lost"),
      el("div", "line", end.line),
      ...(end.why === null ? [] : [explained(end.why.line, end.why.why, this.#onWhy)]),
      ...(series?.lines ?? []).map((line) => el("div", "line", line)),
    ];
    this.#whyIntro = end.intro;
    if (!latest) return nodes;
    const leader = leaderName(room, table.seat);
    const fresh = series?.nextGame === true ? "Next Game" : "New Game";
    const again = this.#tap(leader === null ? fresh : `Waiting for ${leader}…`, "go", () => {
      this.#sounds.play("click");
      if (this.#actions.start()) again.disabled = true;
    });
    again.disabled = leader !== null;
    const exit = this.#tap(this.#actions.exitLabel, "plain", () => {
      this.#sounds.play("click");
      this.#actions.exit();
    });
    return [...nodes, ...this.#seriesButtons(series), row([again, exit])];
  }

  /** The best-of buttons under a Texas Moon game's end: offer or agree, and turn down. */
  #seriesButtons(series: SeriesCard | null): HTMLElement[] {
    const buttons: HTMLButtonElement[] = [];
    if (series?.offer != null)
      buttons.push(this.#tap(series.offer, "go", () => void (this.#sounds.play("click"), this.#actions.bestOf())));
    if (series?.decline != null)
      buttons.push(
        this.#tap(series.decline, "plain", () => void (this.#sounds.play("click"), this.#actions.noBestOf())),
      );
    return buttons.length === 0 ? [] : [row(buttons)];
  }

  /** A button that sends a move. */
  #move(label: string, kind: string, action: Action): HTMLButtonElement {
    const node = this.#tap(label, kind, () => this.#send(action));
    this.#hints.set(moveKey(action), () => node);
    return node;
  }

  #tap(label: string, kind: string, onTap: () => void): HTMLButtonElement {
    return button(label, kind, () => {
      if (this.#latest && !this.#busy) onTap();
    });
  }

  #send(action: Action): void {
    this.#sounds.play("click");
    if (!this.#actions.act(action)) return;
    this.#busy = true;
    this.#enable();
  }

  /** Builds the card again from what it shows now (the variant question's Back). */
  #rebuild(): void {
    const last = this.#last;
    if (last === null) return;
    this.#key = "";
    this.draw(last.table, last.room, last.latest);
  }

  #fill(nodes: readonly HTMLElement[]): void {
    this.#card.fill(nodes, this.#spot);
    this.#enable();
  }

  /** Buttons work only on the latest frame and before a choice is sent; a button's own disabling stays. */
  #enable(): void {
    this.#card.lock(!this.#latest || this.#busy);
  }
}

function row(nodes: readonly HTMLElement[]): HTMLElement {
  return withChildren(el("div", "row"), nodes);
}

function withChildren(node: HTMLElement, children: readonly HTMLElement[]): HTMLElement {
  node.append(...children);
  return node;
}
