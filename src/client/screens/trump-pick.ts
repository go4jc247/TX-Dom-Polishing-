// Naming trump asks for Confirm (John, 2026-12-16: "when you click it, it selects, highlights and you have to confirm
// it … there's two ways to select the Trump that you want, by clicking your dominoes or clicking the number at the
// top. You always have to hit confirm"). A tap on a trump in the card selects it and lights it; Confirm names it. The
// trump being tried in your hand (try-trump.ts) is selected when the card opens, if your hand still holds it, and a
// tap on your tiles moves the selection; a selection in the card sorts your hand the same way.

import type { Action } from "../../engine/games.ts";
import type { Contract } from "../../engine/core/contract.ts";
import type { Pip, Tile } from "../../engine/tiles.ts";
import { high, isDouble, low } from "../../engine/tiles.ts";
import { suitSquare } from "../ui/domino.ts";
import type { ContractMenu, SitOutChoice } from "../ui/panels.ts";
import { contractMove } from "../ui/panels.ts";
import type { Tried } from "../ui/try-trump.ts";
import { el, row, withChildren } from "./dom.ts";

/** One choice on the card: its button, what Confirm does with it, and the trump it tries in your hand (if any). */
export interface PickOption {
  readonly node: HTMLButtonElement;
  readonly go: () => void;
  readonly tried: Tried | null;
}

const sameTried = (a: Tried | null, b: Tried | null): boolean =>
  a !== null && b !== null && a.kind === b.kind && (a.kind !== "pip" || (b.kind === "pip" && a.pip === b.pip));

/** Whether a hand holds a trump under `tried`: a tile of its pip, a double, anything for no trumps. */
export function holds(hand: readonly Tile[], tried: Tried): boolean {
  if (tried.kind === "noTrump") return true;
  if (tried.kind === "doubles") return hand.some((t) => isDouble(t));
  return hand.some((t) => high(t) === tried.pip || low(t) === tried.pip);
}

export class TrumpPick {
  readonly #options: PickOption[] = [];
  readonly #confirm: HTMLButtonElement;
  #chosen: PickOption | null = null;

  constructor(confirm: HTMLButtonElement) {
    this.#confirm = confirm;
    this.#confirm.disabled = true;
  }

  add(option: PickOption): void {
    this.#options.push(option);
  }

  /** Selects `option` (null: nothing), lit on the card. */
  select(option: PickOption | null): void {
    this.#chosen = option;
    for (const o of this.#options) o.node.classList.toggle("picked", o === option);
    this.#confirm.disabled = option === null;
  }

  /** Selects the choice that tries `tried`, if there is one; else nothing. */
  selectTried(tried: Tried | null): void {
    this.select(this.#options.find((o) => sameTried(o.tried, tried)) ?? null);
  }

  /** Confirm: names the trump selected. */
  confirm(): void {
    this.#chosen?.go();
  }
}

/** What the trump card needs from the card it is on. */
export interface CardParts {
  /** A button that works only while the card may act. */
  tap(label: string, kind: string, onTap: () => void): HTMLButtonElement;
  send(action: Action): void;
  /** The old one-tap button for a choice with variants (Doubles, Low): clicking it asks or names. */
  variants(label: string, kind: string, choices: readonly Contract[], sitOut: readonly SitOutChoice[]): HTMLElement;
  /** Marks `node` as the control for `action`, for the menu's Hint. */
  hint(action: Action, node: HTMLElement): void;
  /** A trump selected on the card: the hand sorts as if it were tried. */
  propose(tried: Tried): void;
}

function pipMarkup(pip: Pip): string {
  return `${suitSquare(pip)}<span class="sr">${pip}</span>`;
}

/** The trump card: its choices to select, Confirm, and the selection opened on `proposed` if the hand holds it. */
export function trumpCard(
  menu: ContractMenu,
  hand: readonly Tile[],
  proposed: Tried | null,
  parts: CardParts,
): { nodes: HTMLElement[]; pick: TrumpPick } {
  const confirm = parts.tap("Confirm", "go confirm", () => pick.confirm());
  const pick = new TrumpPick(confirm);
  const option = (label: string, kind: string, go: () => void, tried: Tried | null): HTMLButtonElement => {
    const holder: { o: PickOption | null } = { o: null };
    const node = parts.tap(label, kind, () => {
      if (holder.o === null) return;
      pick.select(holder.o);
      if (tried !== null) parts.propose(tried);
    });
    holder.o = { node, go, tried };
    pick.add(holder.o);
    return node;
  };
  const pips = menu.pips.map((pip) => {
    const action = contractMove({ kind: "pip", pip }, null);
    const b = option("", "pip", () => parts.send(action), { kind: "pip", pip });
    b.innerHTML = pipMarkup(pip);
    parts.hint(action, b);
    return b;
  });
  const others: HTMLElement[] = [];
  if (menu.doubles.length > 0) {
    const made = parts.variants("Doubles", "go", menu.doubles, []);
    others.push(option("Doubles", "go", () => made.click(), { kind: "doubles", followMe: false }));
  }
  const noTrump = menu.noTrump;
  if (noTrump !== null) {
    const action = contractMove(noTrump, null);
    const node = option("No Trump", "go", () => parts.send(action), { kind: "noTrump" });
    parts.hint(action, node);
    others.push(node);
  }
  if (menu.nello.length > 0) {
    const made = parts.variants("Low", "nello", menu.nello, menu.sitOut);
    others.push(option("Low", "nello", () => made.click(), null));
  }
  pick.selectTried(proposed !== null && holds(hand, proposed) ? proposed : null);
  const nodes = [el("div", "head", "Choose trump"), withChildren(el("div", "pips"), pips), row(others), row([confirm])];
  return { nodes, pick };
}
