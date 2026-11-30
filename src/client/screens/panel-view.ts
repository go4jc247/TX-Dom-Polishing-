// The card in the open middle of the table where the player makes a choice (a bid, trump, the call for the double,
// laying down) or sees how a hand or the game ended. ui/panels.ts says what it offers; only the frame's legal moves
// are ever on it. The card is sized to the screen and shrinks until it fits the open space, and a choice can't be sent
// twice: once one is sent, the card waits for the frame it brings.

import type { Bid } from "../../engine/t42/bidding.ts";
import type { Contract } from "../../engine/core/contract.ts";
import type { Action } from "../../engine/t42/state.ts";
import type { RoomInfo } from "../../protocol/messages.ts";
import type { Pip } from "../../engine/tiles.ts";
import { pipSquare } from "../ui/domino.ts";
import { HINT_MS, moveKey } from "../ui/hint.ts";
import { bidText } from "../ui/hud.ts";
import type { Box, Geometry } from "../ui/layout/frame.ts";
import type { BidMenu, ContractMenu, HandEnd, Marks, Panel, SitOutChoice, TeamLine } from "../ui/panels.ts";
import {
  canBid,
  canLayDown,
  contractMove,
  currentMarks,
  leaderName,
  NO_MARKS,
  nelloFor,
  panelOf,
  pinnedFrom,
  stepOf,
} from "../ui/panels.ts";
import type { Table } from "../ui/table.ts";
import { button, el, shown } from "./dom.ts";
import type { Sounds } from "./sound.ts";

/** What the card's buttons do. */
export interface PanelActions {
  /** Sends a move; false if it could not be sent. */
  act(action: Action): boolean;
  /** Done looking at the hand's result. */
  ready(): boolean;
  /** Starts the next game (the room's leader). */
  start(): boolean;
  /** The way out once a game is over: "Home" alone, "Leave" online. */
  readonly exitLabel: string;
  exit(): void;
}

type Content = Panel | { readonly kind: "layDown" };

/** The card is CARD_W wide at scale 1; the scale follows the screen's short side, within [MIN_K, MAX_K]. */
const CARD_W = 300;
const BASE_SIDE = 390;
const MIN_K = 0.9;
const MAX_K = 1.45;
/** How far the card may shrink to fit, and by how much at a time. */
const FLOOR_K = 0.6;
const K_STEP = 0.05;
/** A card narrowed to fit beside the bid labels keeps at least this share of its width: room for a usable slider. */
const NARROWEST = 0.55;

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

function pipButtonMarkup(pip: Pip): string {
  return `${pipSquare(pip)}<span class="sr">${pip}</span>`;
}

export class PanelView {
  readonly #card = el("div", "panel off");
  readonly #actions: PanelActions;
  readonly #sounds: Sounds;
  #open: Box | null = null;
  /** Where the bid card may go, clear of the bid labels. */
  #bidRooms: readonly Box[] = [];
  /** The card shows a bid, so it keeps to the bid rooms. */
  #bidding = false;
  #k = 1;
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
  #bidHint: ((bid: Bid) => HTMLElement | null) | null = null;
  #hintTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(root: HTMLElement, actions: PanelActions, sounds: Sounds) {
    this.#actions = actions;
    this.#sounds = sounds;
    root.append(this.#card);
  }

  place(geo: Geometry): void {
    this.#open = geo.open;
    this.#bidRooms = geo.bidRooms;
    this.#k = clamp(Math.min(geo.w, geo.h) / BASE_SIDE, MIN_K, MAX_K);
    this.#fit();
  }

  /** fresh: a new frame is being shown, not a redraw of the one showing. */
  draw(table: Table, room: RoomInfo | null, latest: boolean, fresh = false): void {
    this.#last = { table, room, latest };
    this.#marks = currentMarks(this.#marks, table);
    // A new latest frame answers whatever was sent, even one lost on a dropped connection and resumed unchanged.
    if (fresh && latest) this.#busy = false;
    const content = this.#contentOf(table, room, latest);
    const key = JSON.stringify([
      content?.kind ?? null,
      table.phase,
      table.handNo,
      table.legal,
      latest,
      this.#marks.ready === table.handNo,
      room?.leader ?? null,
    ]);
    this.#latest = latest;
    if (key === this.#key) {
      this.#enable();
      return;
    }
    this.#key = key;
    this.#busy = false;
    this.#fill(content === null ? [] : this.#build(content, table, room, latest));
    shown(this.#card, content !== null);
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
  }

  /** A sent choice was refused: the card may be used again. */
  unlock(): void {
    this.#busy = false;
    this.#enable();
  }

  /** Marks the control that makes a move, for a moment (the menu's Hint); false when the card has none for it. */
  hint(action: Action): boolean {
    const node =
      action.type === "bid" ? (this.#bidHint?.(action.bid) ?? null) : (this.#hints.get(moveKey(action))?.() ?? null);
    if (node === null) return false;
    clearTimeout(this.#hintTimer);
    for (const marked of this.#card.querySelectorAll(".hinted")) marked.classList.remove("hinted");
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
    this.#bidding = content.kind === "bid";
    this.#hints.clear();
    this.#bidHint = null;
    switch (content.kind) {
      case "bid":
        return this.#bid(content.menu, content.high);
      case "contract":
        return this.#contract(content.menu);
      case "sitOut":
        return this.#nelloOnly(content.menu);
      case "call":
        return this.#call();
      case "layDown":
        return this.#layDown(table.handNo);
      case "handEnd":
        return this.#handEnd(content.end, table.handNo, latest);
      case "gameEnd":
        return this.#gameEnd(content, table, room, latest);
    }
  }

  /** Opens on the opening bid; a step under the high bid shows on a grey Bid button that can't be pressed (D2). */
  #bid(menu: BidMenu, high: string): HTMLElement[] {
    const pass = menu.pass ? [this.#move("Pass", "no", { type: "pass" })] : [];
    const heading = [el("div", "head", "Your bid"), el("div", "line", high)];
    const first = menu.steps[0];
    if (first === undefined) return [...heading, row(pass)];
    let step: Bid = first;
    let legal = false;
    const value = el("div", "bidValue");
    const slider = el("input", "slider");
    slider.type = "range";
    slider.min = "0";
    slider.max = String(menu.steps.length - 1);
    slider.step = "1";
    slider.value = "0";
    const bid = this.#tap("", "go bid", () => {
      if (legal) this.#send({ type: "bid", bid: step });
    });
    const hasNello = menu.nello.size > 0;
    const nello = this.#tap("Nel-O", "nello", () => {
      const declared = nelloFor(menu, step);
      if (declared !== null) this.#send({ type: "bid", bid: declared });
    });
    const update = (): void => {
      const index = Number(slider.value);
      step = menu.steps[index] ?? first;
      legal = canBid(menu, index);
      value.textContent = bidText(step);
      bid.textContent = `Bid ${bidText(step)}`;
      bid.disabled = !legal;
      shown(nello, nelloFor(menu, step) !== null);
      const span = Math.max(1, menu.steps.length - 1);
      slider.style.setProperty("--pct", `${(index / span) * 100}%`);
    };
    slider.addEventListener("input", update);
    update();
    this.#bidHint = (wanted) => {
      const index = stepOf(menu, wanted);
      if (!canBid(menu, index)) return null;
      slider.value = String(index);
      update();
      return wanted.nello ? nello : bid;
    };
    const choose = withChildren(el("div", "bidRow"), [value, slider]);
    return [...heading, choose, row([bid, ...(hasNello ? [nello] : []), ...pass])];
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
    if (menu.nello.length > 0) others.push(this.#variants("Nel-O", "nello", menu.nello, menu.sitOut));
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
      return c.kind === "nello" && c.doublesOwnSuit ? "Own suit" : "High in suit";
    };
    const moves = choices.map((c) =>
      sitOut.length === 0
        ? this.#move(label(c), "go", contractMove(c, null))
        : this.#asks(label(c), "go", [c], sitOut, () => this.#sitOut(c, sitOut, true)),
    );
    const head = el("div", "head", nello ? "Doubles in Nel-O?" : "Doubles follow me?");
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

  #call(): HTMLElement[] {
    return [
      el("div", "head", "Call for the double?"),
      row([
        this.#move("Call", "go", { type: "callDouble", call: true }),
        this.#move("No", "no", { type: "callDouble", call: false }),
      ]),
    ];
  }

  #layDown(handNo: number): HTMLElement[] {
    const no = this.#tap("No Thanks", "no", () => {
      this.#sounds.play("click");
      this.#marks = { ...this.#marks, declined: handNo };
      shown(this.#card, false);
    });
    return [el("div", "head", "Lay down your hand?"), row([this.#move("Lay Down", "go", { type: "layDown" }), no])];
  }

  #handEnd(end: HandEnd, handNo: number, latest: boolean): HTMLElement[] {
    const nodes = [el("div", `head big ${end.good ? "good" : "bad"}`, end.title), handEndScores(end.teams)];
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
    const foot = row([next]);
    foot.classList.add("foot");
    return [...nodes, foot];
  }

  #gameEnd(end: Extract<Panel, { kind: "gameEnd" }>, table: Table, room: RoomInfo | null, latest: boolean) {
    const nodes = [
      el("div", `head big ${end.won ? "good" : "bad"}`, end.won ? "You won!" : "You lost"),
      el("div", "line", `Marks: Team 1 ${end.marks[0]} · Team 2 ${end.marks[1]}`),
    ];
    if (!latest) return nodes;
    const leader = leaderName(room, table.seat);
    const again = this.#tap(leader === null ? "New Game" : `Waiting for ${leader}…`, "go", () => {
      this.#sounds.play("click");
      if (this.#actions.start()) again.disabled = true;
    });
    again.disabled = leader !== null;
    const exit = this.#tap(this.#actions.exitLabel, "plain", () => {
      this.#sounds.play("click");
      this.#actions.exit();
    });
    return [...nodes, row([again, exit])];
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

  /** The card's parts: its rows of buttons at the foot stay pinned, the parts above them go in a body that scrolls. */
  #fill(nodes: readonly HTMLElement[]): void {
    const start = pinnedFrom(nodes.map((node) => node.classList.contains("row")));
    const body = withChildren(el("div", "body"), nodes.slice(0, start));
    this.#card.replaceChildren(body, ...nodes.slice(start));
    this.#enable();
    this.#fit();
  }

  /** Buttons work only on the latest frame and before a choice is sent; a button's own disabling stays. */
  #enable(): void {
    this.#card.classList.toggle("locked", !this.#latest || this.#busy);
  }

  /**
   * Sizes the card to the screen and centres it in the open space, shrunk until it fits. A bid card goes beside the
   * bid labels: in the first room where it fits at full size, or else the one where it shrinks least; only where none
   * holds it (the smallest phones on their side) does it cover them. A card that still doesn't fit at its smallest is
   * held to the room's height: its body scrolls and its buttons stay in view (D5).
   */
  #fit(): void {
    const open = this.#open;
    if (open === null) return;
    const rooms = this.#bidding ? this.#bidRooms : [];
    const fitted = rooms.flatMap((room) => {
      const k = this.#shrink(room);
      return k === null ? [] : [{ room, k }];
    });
    const biggest = fitted.reduce<(typeof fitted)[number] | undefined>(
      (a, b) => (a !== undefined && a.k >= b.k ? a : b),
      undefined,
    );
    const best = fitted.find((f) => f.k >= this.#k) ?? biggest ?? { room: open, k: this.#shrink(open) ?? FLOOR_K };
    const { room } = best;
    this.#size(best.k, room);
    const card = this.#card;
    card.style.maxHeight = `${Math.floor(room.h)}px`;
    card.style.left = `${Math.round(room.x + (room.w - card.offsetWidth) / 2)}px`;
    card.style.top = `${Math.round(room.y + Math.max(0, room.h - card.offsetHeight) / 2)}px`;
  }

  /** The biggest scale, down to FLOOR_K, at which the card fits the room both ways; null if it never does. */
  #shrink(room: Box): number | null {
    const card = this.#card;
    for (let k = this.#k; ; k = Math.max(FLOOR_K, k - K_STEP)) {
      this.#size(k, room);
      const wideEnough = room.w >= NARROWEST * CARD_W * k;
      if (wideEnough && card.offsetHeight <= room.h && card.scrollWidth <= card.clientWidth) return k;
      if (k <= FLOOR_K) return null;
    }
  }

  /** The card at scale k: CARD_W wide at scale 1, never wider than the room, as tall as its parts. */
  #size(k: number, room: Box): void {
    this.#card.style.maxHeight = "";
    this.#card.style.setProperty("--k", String(k));
    this.#card.style.width = `${Math.min(Math.round(CARD_W * k), Math.floor(room.w))}px`;
  }
}

/**
 * John's round-end scores (R-011): the hand's points, Team 1 and Team 2 side by side with a line between them, then
 * under a rule the marks, Team 1 - Team 2.
 */
function handEndScores([one, two]: readonly [TeamLine, TeamLine]): HTMLElement {
  const column = (team: TeamLine): HTMLElement =>
    withChildren(el("div", "endTeam"), [el("div", "endLabel", team.name), el("div", "endPoints", String(team.points))]);
  const points = withChildren(el("div", "endSplit"), [column(one), el("div", "endDivider"), column(two)]);
  const marks = withChildren(el("div", "endMarksRow"), [
    el("span", "endMarks", String(one.marks)),
    el("span", "endDash", "-"),
    el("span", "endMarks", String(two.marks)),
  ]);
  return withChildren(el("div", "endScores"), [
    el("div", "endLabel", "Points"),
    points,
    withChildren(el("div", "endMarksBox"), [el("div", "endLabel", "Marks"), marks]),
  ]);
}

function row(nodes: readonly HTMLElement[]): HTMLElement {
  return withChildren(el("div", "row"), nodes);
}

function withChildren(node: HTMLElement, children: readonly HTMLElement[]): HTMLElement {
  node.append(...children);
  return node;
}
