// The tournament you play in (R-103): its setup (the game, the lineup, the marks, the opponents and your partners),
// then the bracket, round by round left to right, each table with its players and scores, the winner in bold and
// whoever went out greyed; your team marked all the way; in Texas Moon the rotation's standings. Play starts your
// next table; New tournament, tapped twice, gives this one up. A card over a scrim (layers.ts).

import "./bracket.css";
import type { GameId } from "../../engine/games.ts";
import { GAME_IDS } from "../../engine/games.ts";
import { CHARACTERS, TIERS } from "../../engine/ai/characters.ts";
import type { Bracket, Opponents, Round, Setup, Table } from "../ui/bracket.ts";
import { BYE, ROTATION_GAMES, SIZES, standings, teamSize, yourNext } from "../ui/bracket.ts";
import { GAME_NAMES } from "../ui/rules.ts";
import type { ChipGroup } from "./dom.ts";
import { button, chipGroup, el } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";
import { scrimLayer } from "./layers.ts";
import type { Sounds } from "./sound.ts";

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
  readonly #sounds: Sounds;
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

  constructor(root: HTMLElement, actions: BracketActions, sounds: Sounds, layers: Layers) {
    this.#actions = actions;
    this.#sounds = sounds;
    this.#card.setAttribute("role", "dialog");
    this.#card.setAttribute("aria-label", "Tournament");
    this.#card.append(el("div", "brHead", "Tournament"), this.#body, this.#foot);
    root.append(this.#scrim, this.#card);
    this.#layer = scrimLayer(layers, this.#scrim, this.#card);
    actions.watch(() => this.#soon());
  }

  open(): void {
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
    const what =
      b.game === "moon" ? `${b.entrants.length} players` : `${b.entrants.length} teams · to ${b.target} marks`;
    const parts: HTMLElement[] = [el("div", "brNote", `${GAME_NAMES[b.game]} · ${what}`), this.#status(b), rounds(b)];
    if (b.game === "moon") parts.push(table(b));
    this.#body.replaceChildren(...parts);
    const buttons: HTMLElement[] = [];
    if (yourNext(b) !== null)
      buttons.push(
        button(
          "Play",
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

  #status(b: Bracket): HTMLElement {
    const bots = this.#actions.botsPlaying;
    const line = statusLine(b);
    const playing = bots === 1 ? "1 bot table playing" : `${bots} bot tables playing`;
    return el("div", "brStatus", bots > 0 && b.champion === null ? `${line} (${playing})` : line);
  }

  #quitButton(b: Bracket): HTMLButtonElement {
    const label = b.champion === null ? "Give up" : "New tournament";
    const quit = button(label, "no", () => {
      this.#sounds.play("click");
      if (b.champion !== null || quit.dataset["armed"] === "1") {
        this.#actions.quit();
        return;
      }
      quit.dataset["armed"] = "1";
      quit.textContent = "Tap again to give up";
    });
    return quit;
  }
}

/** Where you stand: champion, your next table, or out. */
function statusLine(b: Bracket): string {
  if (b.champion === 0) return "You won the tournament!";
  if (b.champion !== null) return `${b.entrants[b.champion]?.name ?? "?"} won the tournament.`;
  const next = yourNext(b);
  if (next === null) return "You're out. The others play on.";
  return `Your next: ${b.rounds[next.round]?.name ?? ""} against ${opponents(b, next.round, next.table)}.`;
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

/** The rounds, left to right, each a column of its tables. */
function rounds(b: Bracket): HTMLElement {
  const box = el("div", "brRounds");
  box.append(...b.rounds.map((r) => column(b, r)));
  return box;
}

function column(b: Bracket, r: Round): HTMLElement {
  const col = el("div", "brRound");
  col.append(el("div", "brRoundName", r.name), ...r.tables.map((t) => match(b, t, r.kind === "knockout")));
  return col;
}

/** A table; in a knockout round whoever didn't win is greyed out, in Texas Moon's rotation nobody is. */
function match(b: Bracket, t: Table, knockout: boolean): HTMLElement {
  const mine = t.who.includes(0);
  const box = el("div", mine ? "brMatch mine" : "brMatch");
  box.append(...t.who.map((e, k) => matchLine(b, t, e, k, knockout)));
  if (t.result === null && !t.who.includes(BYE)) box.append(el("div", "brWait", mine ? "your table" : "playing"));
  return box;
}

/** One entrant's line at a table: its name and score, bold if it won, greyed if it went out. */
function matchLine(b: Bracket, t: Table, e: number, k: number, out: boolean): HTMLElement {
  const line = el("div", lineClasses(t, e, out));
  const name = e === BYE ? "bye" : (b.entrants[e]?.name ?? "?");
  const score = t.result === null || e === BYE ? "" : String(t.result.scores[k] ?? "");
  line.append(el("span", "", name), el("span", "", score));
  return line;
}

function lineClasses(t: Table, e: number, out: boolean): string {
  const classes = ["brLine"];
  if (t.result?.winner === e) classes.push("won");
  else if (t.result !== null && out) classes.push("lost");
  if (e === 0) classes.push("you");
  return classes.join(" ");
}

/** Texas Moon's rotation standings: games won, bids made, points. */
function table(b: Bracket): HTMLElement {
  const box = el("div", "brStandings");
  const head = el("div", "brStand head");
  head.append(el("span", "", "Standings"), el("span", "", "Won"), el("span", "", "Bids"), el("span", "", "Points"));
  box.append(head);
  for (const s of standings(b)) {
    const line = el("div", s.entrant === 0 ? "brStand you" : "brStand");
    line.append(
      el("span", "", b.entrants[s.entrant]?.name ?? "?"),
      el("span", "", String(s.won)),
      el("span", "", String(s.bidsMade)),
      el("span", "", String(s.points)),
    );
    box.append(line);
  }
  return box;
}
