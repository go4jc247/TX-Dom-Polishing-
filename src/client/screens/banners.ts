// The banners over everything (layer 4): a card for a problem the host reported, a card when the game was taken back
// on another screen, and a pill while an online game's link is down. Every element is made once; draw() only shows
// and hides them, and a card keeps its last words while it fades out. The two cards are layers (layers.ts).

import "./bits.css";
import type { ClientState } from "../state/state.ts";
import { button, el, shown } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";

export interface BannerActions {
  dismiss(): void;
  takeBack(): void;
}

export type Card = "problem" | "replaced" | null;

export interface Showing {
  readonly card: Card;
  readonly pill: boolean;
}

/** Which banners a state shows. A problem comes first: once it is dismissed, the replaced card shows behind it. */
export function showing(
  state: Pick<ClientState, "link" | "problem" | "replaced" | "seating">,
  online: boolean,
): Showing {
  const card: Card = state.problem !== null ? "problem" : state.replaced ? "replaced" : null;
  // "Reconnecting…" only for a seat: not while the first connection for a create or join opens.
  return { card, pill: online && state.seating !== null && state.link !== "online" && !state.replaced };
}

export class Banners {
  readonly #dim = el("div", "bn-dim off");
  readonly #problem = el("div", "bn-card off");
  readonly #message = el("p", "bn-text");
  readonly #replaced = el("div", "bn-card off");
  readonly #pill = el("div", "bn-pill off", "Reconnecting…");
  readonly #problemCard: Layer;
  readonly #replacedCard: Layer;

  constructor(root: HTMLElement, layers: Layers, actions: BannerActions) {
    this.#problem.append(
      this.#message,
      button("OK", "bn-light", () => actions.dismiss()),
    );
    this.#replaced.append(
      el("p", "bn-text", "This game is open on another screen."),
      button("Play here", "bn-light", () => actions.takeBack()),
    );
    this.#problem.setAttribute("role", "alertdialog");
    this.#replaced.setAttribute("role", "alertdialog");
    this.#pill.setAttribute("role", "status");
    const layer = el("div", "banners");
    layer.append(this.#dim, this.#pill, this.#problem, this.#replaced);
    root.append(layer);
    // A problem is told and may be waved away; the game taken elsewhere must be answered.
    this.#problemCard = layers.add({
      parts: [this.#problem],
      dismissable: true,
      modal: true,
      show: (open) => shown(this.#problem, open),
      dismissed: () => actions.dismiss(),
    });
    this.#replacedCard = layers.add({
      parts: [this.#replaced],
      dismissable: false,
      modal: true,
      show: (open) => shown(this.#replaced, open),
    });
  }

  /** online: the player is in an online game (only then does a lost link show "Reconnecting…"). */
  draw(state: ClientState, online: boolean): void {
    const now = showing(state, online);
    const message = state.problem?.message;
    if (message !== undefined && this.#message.textContent !== message) this.#message.textContent = message;
    shown(this.#dim, now.card !== null);
    const open = now.card === "problem" ? this.#problemCard : now.card === "replaced" ? this.#replacedCard : null;
    for (const card of [this.#problemCard, this.#replacedCard]) if (card !== open) card.close();
    open?.open();
    shown(this.#pill, now.pill);
  }
}
