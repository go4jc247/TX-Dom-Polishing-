// Picking a bot's character (R-098): a card over a scrim listing the thirty characters by tier, each with its line
// about how it plays; the one in the seat now is marked. Tapping one picks it and closes the card.

import "./bot-pick.css";
import type { GameId } from "../../engine/games.ts";
import type { Character } from "../../engine/ai/characters.ts";
import { CHARACTERS, characterOf, TIERS } from "../../engine/ai/characters.ts";
import { button, el } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";
import { scrimLayer } from "./layers.ts";
import type { Sounds } from "./sound.ts";

/** How each character plays, in a line. */
const ABOUT: Readonly<Record<string, string>> = {
  "tilly-mae": "Plays the biggest domino she holds, every time. Bids whenever she sees a couple of doubles.",
  bo: "A shy kid who never bids unless he has to, and plays low to stay out of trouble. Remembers more than you'd think.",
  rusty: "Played 42 at the VFW thirty years ago and remembers half the rules. Has never played Moon.",
  gigi: "Chatty and fun, forgets what's been played, and trumps her own partner's tricks.",
  "hank-jr": "All gas: bids every hand and shoots the moon with two doubles. Sometimes it works.",
  "aunt-dot": "Has played 42 at every family reunion since 1970. Always leads her doubles first. Lost in Moon.",
  "cousin-ray": "Loves to bid 84 and Nello. Can't keep count to save his life.",
  marlene: "Counts every domino but never bids without a lock.",
  junior:
    "The best partner at the table: feeds you count and never trumps your trick, but plays his own hand on autopilot.",
  earl: "A Moon fanatic who plays every Friday. Only so-so at the partner games.",
  linda: "A steady all-rounder with no big holes and no big strengths.",
  "pete-the-counter": "Knows exactly what's out, but never thinks about who holds it.",
  "sue-ellen": "Talks a great game and bids like a shark, then plays sloppily.",
  "domino-dan": "Pulls trump every single hand, whether he should or not.",
  grace: "A Tennessee 51 specialist. Middling at 42, weak at Moon.",
  walt: "A Texas 42 tournament veteran: signals, steady, hard to fluster.",
  rosa: "The reader. Knows what you hold by the third trick.",
  clint: "A gambler who bids big and plays sharp, but gets careless when he's ahead.",
  nadine: "A brick wall on defense. Bidding against her is hard work.",
  gus: "Old school: calls signals table talk and won't use them, but his trump play is gospel.",
  vera: "A complete player with one bad habit: she rushes when she's ahead.",
  tex: "A bold shark who lives for 84s and moon shots.",
  mae: "Patient. Never overbids and never makes a careless mistake.",
  calvin: "An engineer who plays everything out in his head, but can't read people.",
  lorraine: "A partnership master who signals and reads her partner perfectly. Weaker on her own at Moon.",
  "the-professor": "Today's full-strength bot: every skill we've built, no slips.",
  "big-jim": "A Texas 42 legend who bids boldly and backs it up.",
  ada: "Precise and quiet, the Tennessee 51 master. Rarely takes a risk she doesn't need.",
  "moonshine-mo": "Nobody shoots the moon like Mo. Very good at the partner games too.",
  "miss-pearl": "Taught half the county to play. Reads the whole table, bids only when she's sure.",
};

/** A character's name, for a seat's label. */
export function characterName(id: string | undefined): string {
  return characterOf(id).name;
}

export class BotPicker {
  readonly #sounds: Sounds;
  readonly #scrim = el("div", "scrim off");
  readonly #card = el("div", "botPick off");
  readonly #title = el("div", "bpHead");
  readonly #list = el("div", "bpList");
  readonly #layer: Layer;
  #pick: (id: string) => void = () => {};

  constructor(root: HTMLElement, sounds: Sounds, layers: Layers) {
    this.#sounds = sounds;
    const cancel = button("Cancel", "plain", () => {
      sounds.play("click");
      this.#layer.close();
    });
    const foot = el("div", "bpFoot");
    foot.append(cancel);
    this.#card.setAttribute("role", "dialog");
    this.#card.setAttribute("aria-label", "Pick a bot");
    this.#card.append(this.#title, this.#list, foot);
    root.append(this.#scrim, this.#card);
    this.#layer = scrimLayer(layers, this.#scrim, this.#card);
  }

  /** Opens the list for a seat (`label`, as its card names it) in `game`, with `current` marked. */
  open(label: string, game: GameId, current: string | undefined, pick: (id: string) => void): void {
    this.#pick = pick;
    this.#title.textContent = `Bot for ${label}`;
    const now = characterOf(current).id;
    const groups = TIERS.map((tier, t) => {
      const group = el("div", "bpTier");
      group.append(
        el("div", "bpTierName", tier),
        ...CHARACTERS.filter((c) => c.tier === t).map((c) => this.#row(c, game, now)),
      );
      return group;
    });
    this.#list.replaceChildren(...groups.reverse());
    this.#layer.open();
    this.#list.querySelector(".bpRow.on")?.scrollIntoView({ block: "center" });
  }

  #row(c: Character, game: GameId, now: string): HTMLButtonElement {
    const row = el("button", c.id === now ? "bpRow on" : "bpRow");
    row.type = "button";
    row.setAttribute("aria-pressed", String(c.id === now));
    const s = c.skills[game];
    const strength = Math.round((s.bid + s.trump + s.memory + s.read + s.team + s.look + s.steady + s.special) / 8);
    row.append(el("span", "bpName", c.name), el("span", "bpStars", "★".repeat(Math.max(1, Math.round(strength / 2)))));
    row.append(el("span", "bpAbout", ABOUT[c.id] ?? ""));
    row.addEventListener("click", () => {
      this.#sounds.play("click");
      this.#layer.close();
      this.#pick(c.id);
    });
    return row;
  }
}
