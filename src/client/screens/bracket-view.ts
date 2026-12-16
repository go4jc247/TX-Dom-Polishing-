// The tournament you play in (R-103): its setup (the game, the lineup, the marks, the opponents and your partners),
// then the stage (John's look, 2026-12-15): the game's name in gold, a banner with your next match, and the whole
// tournament on a board you drag and zoom (bracket-board-view.ts). Play starts your next table; Give up, tapped
// twice, gives this one up. A card over a scrim (layers.ts), full screen once the tournament starts.

import "./bracket.css";
import type { GameId } from "../../engine/games.ts";
import { GAME_IDS } from "../../engine/games.ts";
import { CHARACTERS, TIERS } from "../../engine/ai/characters.ts";
import type { Bracket, Opponents, Setup } from "../ui/bracket.ts";
import { BYE, ROTATION_GAMES, SIZES, teamSize, yourNext } from "../ui/bracket.ts";
import { GAME_NAMES } from "../ui/rules.ts";
import type { ChipGroup } from "./dom.ts";
import { button, chipGroup, el } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";
import { scrimLayer } from "./layers.ts";
import type { Sounds } from "./sound.ts";
import { BoardView } from "./bracket-board-view.ts";
import { boardOf } from "../ui/bracket-board.ts";
import { podiumOf } from "../ui/podium.ts";
import { PodiumView } from "./podium-view.ts";
import { ConfirmCard } from "./confirm-card.ts";

export interface BracketActions {
  readonly bracket: Bracket | null;
  readonly botsPlaying: number;
  start(setup: Setup): void;
  quit(): void;
  /** Starts your next table as a single-player game. */
  play(): void;
  watch(fn: () => void): void;
}

const MARKS = [3, 7, 15] as const;
const OPPONENTS: readonly Opponents[] = ["beginners", "mixed", "experts"];
const OPPONENT_NAMES = ["Beginners", "Mixed", "Experts"] as const;
const MOON_NOTE = `${ROTATION_GAMES} set games each first; the top players go on to tables of three.`;

export class BracketView {
  readonly #actions: BracketActions;
  readonly #sounds: Pick<Sounds, "play">;
  readonly #scrim = el("div", "scrim brScrim off");
  readonly #card = el("div", "bracket off");
  readonly #body = el("div", "brBody");
  readonly #foot = el("div", "brFoot");
  readonly #layer: Layer;
  #game: GameId = "t42";
  #size = 0;
  #marks = 1;
  #opponents = 1;
  #partners: number[] = [];
  #drawing = false;
  readonly #board = new BoardView();
  readonly #podium: PodiumView;
  readonly #confirm: ConfirmCard;
  /** The tournaments whose results have popped up (John: shown when it ends, whether or not you got that far). */
  readonly #resultsShown = new Set<number>();

  constructor(root: HTMLElement, actions: BracketActions, sounds: Pick<Sounds, "play">, layers: Layers) {
    this.#actions = actions;
    this.#sounds = sounds;
    this.#card.setAttribute("role", "dialog");
    this.#card.setAttribute("aria-label", "Tournament");
    this.#card.append(el("div", "brHead", "Tournament"), this.#body, this.#foot);
    root.append(this.#scrim, this.#card);
    this.#layer = scrimLayer(layers, this.#scrim, this.#card);
    this.#podium = new PodiumView(root, layers, this.#layer);
    this.#confirm = new ConfirmCard(root, layers, this.#layer, () => {
      this.#sounds.play("click");
      this.#actions.quit();
    });
    actions.watch(() => this.#soon());
  }

  open(): void {
    this.#board.opened();
    this.#draw();
    this.#layer.open();
  }

  close(): void {
    this.#layer.close();
  }

  #soon(): void {
    if (this.#drawing || !this.#layer.isOpen) return;
    this.#drawing = true;
    requestAnimationFrame(() => {
      this.#drawing = false;
      this.#draw();
    });
  }

  #tap(fn: () => void): () => void {
    return () => {
      this.#sounds.play("click");
      fn();
    };
  }

  #draw(): void {
    const b = this.#actions.bracket;
    if (b === null) this.#drawSetup();
    else this.#drawBracket(b);
  }

  #chips(labels: readonly string[], chosen: number, pick: (i: number) => void): ChipGroup {
    const group = chipGroup(labels, (i) => {
      this.#sounds.play("click");
      pick(i);
      this.#draw();
    });
    group.paint(chosen);
    return group;
  }

  #drawSetup(): void {
    this.#card.classList.remove("staged");
    this.#board.stop();
    this.#body.replaceChildren(...this.#setupFields());
    const start = button(
      "Start",
      "go",
      this.#tap(() => this.#start()),
    );
    this.#foot.replaceChildren(
      start,
      button(
        "Close",
        "plain",
        this.#tap(() => this.close()),
      ),
    );
  }

  #setupFields(): HTMLElement[] {
    const game = this.#game;
    const per = game === "moon" ? "players" : "teams";
    const names = GAME_IDS.map((g) => GAME_NAMES[g]);
    const parts = [
      field(
        "Game",
        this.#chips(names, GAME_IDS.indexOf(game), (i) => this.#pickGame(i)),
      ),
      field(
        `Starting lineup (${per})`,
        this.#chips(SIZES[game].map(String), this.#size, (i) => (this.#size = i)),
      ),
    ];
    if (game !== "moon")
      parts.push(
        field(
          "Marks to win each match",
          this.#chips(MARKS.map(String), this.#marks, (i) => (this.#marks = i)),
        ),
      );
    parts.push(
      field(
        "Opponents",
        this.#chips(OPPONENT_NAMES, this.#opponents, (i) => (this.#opponents = i)),
      ),
    );
    for (let k = 0; k < teamSize(game) - 1; k++) parts.push(this.#partnerField(k));
    if (game === "moon") parts.push(el("div", "brNote", MOON_NOTE));
    return parts;
  }

  #pickGame(i: number): void {
    this.#game = GAME_IDS[i] ?? "t42";
    this.#size = Math.min(this.#size, SIZES[this.#game].length - 1);
  }

  #partnerField(k: number): HTMLElement {
    const pick = el("select", "brSelect");
    for (const tier of TIERS.keys()) {
      const group = el("optgroup");
      group.label = TIERS[tier] ?? "";
      for (const [i, c] of CHARACTERS.entries())
        if (c.tier === tier) group.append(new Option(c.name, String(i), false, this.#partner(k) === i));
      pick.append(group);
    }
    pick.addEventListener("change", () => (this.#partners[k] = Number(pick.value)));
    return field(teamSize(this.#game) > 2 ? `Partner ${k + 1}` : "Your partner", pick);
  }

  /** Your `k`th partner: as picked, else a Club regular so the team starts even. */
  #partner(k: number): number {
    const picked = this.#partners[k];
    if (picked !== undefined) return picked;
    const regulars = CHARACTERS.flatMap((c, i) => (c.tier === 3 ? [i] : []));
    const chosen = regulars[k] ?? 0;
    this.#partners[k] = chosen;
    return chosen;
  }

  #start(): void {
    const per = teamSize(this.#game) - 1;
    this.#actions.start({
      game: this.#game,
      size: SIZES[this.#game][this.#size] ?? 4,
      target: MARKS[this.#marks] ?? 7,
      partners: Array.from({ length: per }, (_, k) => this.#partner(k)),
      opponents: OPPONENTS[this.#opponents] ?? "mixed",
    });
  }

  #drawBracket(b: Bracket): void {
    this.#card.classList.add("staged");
    this.#body.replaceChildren(this.#stage(b));
    this.#board.show(boardOf(b), String(b.seed));
    if (b.champion !== null && !this.#resultsShown.has(b.seed)) {
      this.#resultsShown.add(b.seed);
      this.#board.afterward(() => this.#results(b));
    }
    const buttons: HTMLElement[] = [];
    if (b.champion !== null)
      buttons.push(
        button(
          "Results",
          "go",
          this.#tap(() => this.#results(b)),
        ),
      );
    if (yourNext(b) !== null)
      buttons.push(
        button(
          "▶ Play",
          "go",
          this.#tap(() => this.#actions.play()),
        ),
      );
    buttons.push(
      this.#quitButton(b),
      button(
        "Close",
        "plain",
        this.#tap(() => this.close()),
      ),
    );
    this.#foot.replaceChildren(...buttons);
  }

  /** The results pop-up over the tournament screen, if it is still open. */
  #results(b: Bracket): void {
    const places = podiumOf(b);
    if (places !== null && this.#layer.isOpen) this.#podium.open(GAME_NAMES[b.game], places);
  }

  /** John's look: the game's name in gold, the plaque, the banner with your next match, then the board's window. */
  #stage(b: Bracket): HTMLElement {
    const title = el("div", "bsTitle");
    title.append(el("div", "bsGame", GAME_NAMES[b.game]), el("div", "bsPlaque", "TOURNAMENT"));
    const [lead, big, vs] = bannerWords(b);
    const banner = el("div", "bsBanner");
    banner.append(el("div", "bsLead", lead), el("div", "bsBig", big), el("div", "bsVs", vs));
    const stage = el("div", "bsStage");
    stage.append(title, banner, el("div", "bsInfo", this.#info(b)), this.#board.node);
    return stage;
  }

  #info(b: Bracket): string {
    const what =
      b.game === "moon" ? `${b.entrants.length} players` : `${b.entrants.length} teams · to ${b.target} marks`;
    const bots = this.#actions.botsPlaying;
    if (bots === 0 || b.champion !== null) return what;
    return `${what} · ${bots === 1 ? "1 table playing" : `${bots} tables playing`}`;
  }

  /** Give up asks first, on a card of its own (John: "just have a pop up to confirm or cancel"); Start over, once this
   * one is over, doesn't. */
  #quitButton(b: Bracket): HTMLButtonElement {
    if (b.champion !== null)
      return button(
        "Start over",
        "no",
        this.#tap(() => this.#actions.quit()),
      );
    return button(
      "Give up",
      "no",
      this.#tap(() => this.#confirm.open()),
    );
  }
}

/** The banner's three lines: what it is, the round or the winner, and against whom. */
function bannerWords(b: Bracket): [string, string, string] {
  if (b.champion === 0) return ["Champions!", "You won", "the tournament"];
  if (b.champion !== null) return ["Tournament over", b.entrants[b.champion]?.name ?? "?", "won the tournament"];
  const next = yourNext(b);
  if (next === null) return ["You're out", "Good games", "The others play on"];
  const lead = b.game === "moon" ? "Your next table" : "Your next match";
  return [lead, b.rounds[next.round]?.name ?? "", `against ${opponents(b, next.round, next.table)}`];
}

function field(label: string, control: ChipGroup | HTMLElement): HTMLElement {
  const box = el("div", "brField");
  box.append(el("div", "brLabel", label), "node" in control ? control.node : control);
  return box;
}

function opponents(b: Bracket, round: number, at: number): string {
  const who = b.rounds[round]?.tables[at]?.who ?? [];
  return who
    .filter((e) => e !== 0 && e !== BYE)
    .map((e) => b.entrants[e]?.name ?? "?")
    .join(" and ");
}
