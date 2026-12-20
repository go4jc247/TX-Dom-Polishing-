// Watch games (John, 2026-12-20: "a face up replay ... watch any game with all dominoes face up and view from any
// perspective. And filter games by details"): from the Bot tournament screen, every kept hand listed newest first,
// narrowed by game, character, outcome, contract and the characters' own touches; a hand opens face up on its table
// (replay-table.ts), stepped through the deal, every bid, the trump and every play, each with the bot's reason, from
// whichever seat is chosen at the bottom. A full-screen card over a scrim (layers.ts).

import "./replay.css";
import type { GameId } from "../../engine/games.ts";
import { GAME_IDS } from "../../engine/games.ts";
import type { HandFilter, HandSummary, Replay } from "../ui/replay.ts";
import { NO_FILTER, matches, replayOf, summaries, summaryLine } from "../ui/replay.ts";
import type { KeptGame } from "../ui/tourney-file.ts";
import { button, chipGroup, el } from "./dom.ts";
import type { ChipGroup } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";
import { scrimLayer } from "./layers.ts";
import { drawTable, scoreLine } from "./replay-table.ts";
import type { Sounds } from "./sound.ts";

export type KeptGames = { readonly [Game in GameId]: readonly KeptGame[] };

/** The most hands the list shows at once. */
const SHOWN = 150;
/** How long a step lasts while playing. */
const STEP_MS = 1100;

const GAME_CHIPS = ["42", "51", "Moon"];
const OUTCOMES = ["Any", "Made", "Set"] as const;
const CONTRACTS = ["Any", "Numbers", "Doubles", "No trump", "Nello"] as const;
const TOUCHES = ["Any", "Slips", "Bold bids", "Cautious bids", "Lay-downs"] as const;
const OUTCOME_OF: readonly HandFilter["outcome"][] = ["any", "made", "set"];
const CONTRACT_OF: readonly HandFilter["contract"][] = ["any", "pip", "doubles", "noTrump", "nello"];
const TOUCH_OF: readonly HandFilter["touch"][] = ["any", "slip", "bolder", "cautious", "layDown"];
const TESTS = ["Any", "Standard", "Offense vs defense"] as const;
const TEST_OF: readonly HandFilter["test"][] = ["any", "standard", "offDef"];

export class ReplayView {
  readonly #sounds: Sounds;
  readonly #load: () => Promise<KeptGames>;
  readonly #scrim = el("div", "scrim off");
  readonly #card = el("div", "replay off");
  readonly #list = el("div", "rpList");
  readonly #watch = el("div", "rpWatch");
  readonly #layer: Layer;
  #hands: { readonly [Game in GameId]: readonly HandSummary[] } = { t42: [], tn51: [], moon: [] };
  #game: GameId = "tn51";
  #filter: HandFilter = NO_FILTER;
  readonly #rows = el("div", "rpRows");
  readonly #count = el("div", "tnNote");
  readonly #who = el("select", "rpWho");
  readonly #games: ChipGroup;
  readonly #watching: Watching;

  constructor(root: HTMLElement, load: () => Promise<KeptGames>, sounds: Sounds, layers: Layers, over: Layer) {
    this.#sounds = sounds;
    this.#load = load;
    this.#games = chipGroup(GAME_CHIPS, (k) => this.#pickGame(GAME_IDS[k] ?? "tn51"));
    this.#watching = new Watching(this.#watch, sounds, () => this.#showList());
    this.#who.addEventListener("change", () => this.#set({ who: this.#who.value === "" ? null : this.#who.value }));
    this.#list.append(el("div", "tnHead", "Watch games"), this.#games.node, this.#filters(), this.#count, this.#rows);
    const close = button("Close", "plain", () => {
      sounds.play("click");
      this.#layer.close();
    });
    const foot = el("div", "tnFoot");
    foot.append(close);
    this.#list.append(foot);
    this.#card.setAttribute("role", "dialog");
    this.#card.setAttribute("aria-label", "Watch games");
    this.#card.append(this.#list, this.#watch);
    root.append(this.#scrim, this.#card);
    this.#layer = scrimLayer(layers, this.#scrim, this.#card, over);
  }

  /** Opens the list, reading the kept games afresh. */
  open(): void {
    this.#showList();
    this.#count.textContent = "Reading the kept games…";
    this.#rows.replaceChildren();
    this.#layer.open();
    void this.#load().then((kept) => {
      this.#hands = {
        t42: summaries("t42", kept.t42),
        tn51: summaries("tn51", kept.tn51),
        moon: summaries("moon", kept.moon),
      };
      const most = GAME_IDS.reduce((a, g) => (this.#hands[g].length > this.#hands[a].length ? g : a));
      this.#pickGame(this.#hands[this.#game].length > 0 ? this.#game : most, false);
    });
  }

  #filters(): HTMLElement {
    const box = el("div", "rpFilters");
    const row = (label: string, chips: ChipGroup): HTMLElement => {
      const r = el("div", "rpFilter");
      r.append(el("span", "rpLabel", label), chips.node);
      chips.paint(0);
      return r;
    };
    const group = <T>(
      labels: readonly string[],
      values: readonly T[],
      set: (v: T) => Partial<HandFilter>,
    ): ChipGroup => {
      const chips: ChipGroup = chipGroup(labels, (k) => {
        chips.paint(k);
        const v = values[k];
        if (v !== undefined) this.#set(set(v));
      });
      return chips;
    };
    const who = el("div", "rpFilter");
    who.append(el("span", "rpLabel", "Character"), this.#who);
    box.append(
      who,
      row(
        "Outcome",
        group(OUTCOMES, OUTCOME_OF, (outcome) => ({ outcome })),
      ),
      row(
        "Trump",
        group(CONTRACTS, CONTRACT_OF, (contract) => ({ contract })),
      ),
      row(
        "Look for",
        group(TOUCHES, TOUCH_OF, (touch) => ({ touch })),
      ),
      row(
        "Test",
        group(TESTS, TEST_OF, (test) => ({ test })),
      ),
    );
    return box;
  }

  #pickGame(game: GameId, click = true): void {
    if (click) this.#sounds.play("click");
    this.#game = game;
    this.#games.paint(GAME_IDS.indexOf(game));
    const names = [...new Set(this.#hands[game].flatMap((h) => h.who))].sort();
    const any = el("option", "", "Any character");
    any.value = "";
    this.#who.replaceChildren(any, ...names.map((n) => Object.assign(el("option", "", n), { value: n })));
    this.#who.value = this.#filter.who !== null && names.includes(this.#filter.who) ? this.#filter.who : "";
    this.#set({ who: this.#who.value === "" ? null : this.#who.value }, false);
  }

  #set(change: Partial<HandFilter>, click = true): void {
    if (click) this.#sounds.play("click");
    this.#filter = { ...this.#filter, ...change };
    const found = this.#hands[this.#game].filter((h) => matches(h, this.#filter));
    const total = this.#hands[this.#game].length;
    this.#count.textContent =
      total === 0
        ? "No games of this kind kept yet: run the tournament, and every game it plays is kept."
        : `${found.length.toLocaleString()} of ${total.toLocaleString()} hands${found.length > SHOWN ? `, newest ${SHOWN} shown` : ""}. Tap one to watch it.`;
    this.#rows.replaceChildren(
      ...found
        .slice(0, SHOWN)
        .map((h) => button(summaryLine(h), `plain rpRow${h.made ? "" : " set"}`, () => this.#open(h))),
    );
  }

  #open(h: HandSummary): void {
    this.#sounds.play("click");
    const replay = replayOf(h.game, h.line, h.who);
    if (replay === null) return;
    this.#card.classList.add("watching");
    this.#watching.start(replay, `#${h.i} hand ${h.hand + 1} · ${h.who.join(" vs ")}`);
  }

  #showList(): void {
    this.#watching.stop();
    this.#card.classList.remove("watching");
  }
}

/** The watch side: the table, what happened and why, the score, the seat at the bottom, and the step controls. */
class Watching {
  readonly #sounds: Sounds;
  readonly #head = el("div", "rpHead");
  readonly #score = el("div", "rpScore");
  readonly #table = el("div", "rpTable");
  readonly #step = el("div", "rpStep");
  readonly #said = el("div", "rpSaid");
  readonly #views = el("div", "chips rpViews");
  readonly #play: HTMLButtonElement;
  #replay: Replay | null = null;
  #at = 0;
  #view = 0;
  #timer: ReturnType<typeof setInterval> | null = null;

  constructor(box: HTMLElement, sounds: Sounds, back: () => void) {
    this.#sounds = sounds;
    this.#play = button("▶ Play", "blue rpPlay", () => this.#toggle());
    const top = el("div", "rpTop");
    top.append(
      button("◀ List", "plain rpBack", () => {
        sounds.play("click");
        back();
      }),
      this.#head,
    );
    const controls = el("div", "rpControls");
    controls.append(
      this.#control("⏮", "To the deal", () => 0),
      this.#control("◀", "Back a step", (at) => at - 1),
      this.#play,
      this.#control("▶", "On a step", (at) => at + 1),
      this.#control("⏭", "To the end", (_, last) => last),
    );
    box.append(
      top,
      this.#score,
      this.#table,
      this.#step,
      this.#said,
      controls,
      el("div", "rpLabel", "Seat at the bottom"),
      this.#views,
    );
  }

  #control(label: string, name: string, to: (at: number, last: number) => number): HTMLButtonElement {
    const b = button(label, "plain rpStepBtn", () => {
      this.#sounds.play("click");
      this.#pause();
      this.#go(to(this.#at, (this.#replay?.frames.length ?? 1) - 1));
    });
    b.setAttribute("aria-label", name);
    return b;
  }

  start(replay: Replay, title: string): void {
    this.#replay = replay;
    this.#at = 0;
    this.#view = Math.max(
      0,
      replay.seats.findIndex((s) => s.letter === "A"),
    );
    this.#head.textContent = title;
    this.#views.replaceChildren(
      ...replay.seats.map((s, seat) =>
        button(`${seat + 1} ${s.name}`, "plain", () => {
          this.#sounds.play("click");
          this.#view = seat;
          this.#draw();
        }),
      ),
    );
    this.#draw();
  }

  stop(): void {
    this.#pause();
    this.#replay = null;
  }

  #go(at: number): void {
    const last = (this.#replay?.frames.length ?? 1) - 1;
    this.#at = Math.min(Math.max(at, 0), last);
    this.#draw();
  }

  #toggle(): void {
    this.#sounds.play("click");
    if (this.#timer !== null) return this.#pause();
    const last = (this.#replay?.frames.length ?? 1) - 1;
    if (this.#at >= last) this.#at = 0;
    this.#play.textContent = "❚❚ Pause";
    this.#timer = setInterval(() => {
      if (this.#at >= last) this.#pause();
      else this.#go(this.#at + 1);
    }, STEP_MS);
  }

  #pause(): void {
    if (this.#timer !== null) clearInterval(this.#timer);
    this.#timer = null;
    this.#play.textContent = "▶ Play";
  }

  #draw(): void {
    const replay = this.#replay;
    const frame = replay?.frames[this.#at];
    if (replay === null || frame === undefined) return;
    drawTable(this.#table, replay, frame, this.#view);
    this.#score.textContent = scoreLine(replay, frame);
    this.#step.textContent = `${frame.step} · step ${this.#at + 1} of ${replay.frames.length}`;
    this.#said.textContent = frame.said;
    [...this.#views.children].forEach((c, seat) => c.setAttribute("aria-pressed", String(seat === this.#view)));
  }
}
