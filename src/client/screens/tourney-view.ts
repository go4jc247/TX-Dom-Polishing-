// The bot tournament's screen (R-099): how hard the background tournament works, whether it is playing, each game's
// mini games and its tiers' average ratings, and the leaderboard (each character's rank in each game, sorted by the
// average, or by one game's rank when a Sort chip picks it); a character's row opens its stats. Copy results, Copy log
// and Copy both give them as text; Reset asks which games to start again (tourney-reset.ts). A chip per game switches
// it on or off, to play only some of them. A card over a scrim (layers.ts).

import "./tourney.css";
import type { GameId } from "../../engine/games.ts";
import { GAME_IDS } from "../../engine/games.ts";
import { CHARACTERS, TIERS } from "../../engine/ai/characters.ts";
import type { Standings, Tournament } from "../ui/tourney.ts";
import { boardOrder, logText, ranks, resultsText, tierAverages } from "../ui/tourney.ts";
import type { MyRating } from "../ui/my-rating.ts";
import { myRank } from "../ui/my-rating.ts";
import { GAME_NAMES } from "../ui/rules.ts";
import type { ChipGroup } from "./dom.ts";
import { button, chipGroup, el, stackedLabels } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";
import { scrimLayer } from "./layers.ts";
import type { Sounds } from "./sound.ts";
import { ResetCard } from "./tourney-reset.ts";
import type { KeptGames } from "./replay-view.ts";
import { ReplayView } from "./replay-view.ts";
import type { Test } from "../../engine/ai/tournament.ts";
import type { OffDefTournament } from "../ui/offdef.ts";
import { offDefText } from "../ui/offdef.ts";
import { offDefBoard } from "./offdef-board.ts";

export const LEVEL_NAMES = ["Off", "Light", "Medium", "Full"] as const;

/** What the screen shows and changes. */
export interface TourneyActions {
  readonly standings: Tournament;
  /** Your own rating in each game (R-101). */
  readonly mine: MyRating;
  /** The level as an index into LEVEL_NAMES. */
  readonly level: number;
  setLevel(level: number): void;
  /** The games it plays; switching one off skips it. */
  readonly games: readonly GameId[];
  setGame(game: GameId, on: boolean): void;
  readonly threads: number;
  readonly paused: boolean;
  /** What the tournament tests, and switching it (John, 2026-12-20: "you pick your game and then what you're testing"). */
  readonly test: Test;
  setTest(test: Test): void;
  /** The offense-against-defense test's standings. */
  readonly offDef: OffDefTournament;
  /** Every kept mini game in full, to watch (replay-view.ts). */
  keptGames(): Promise<KeptGames>;
  /** Every kept mini game in full, as a zipped text file with its guide (tourney-file.ts). */
  gamesFile(): Promise<{ readonly bytes: Uint8Array<ArrayBuffer>; readonly name: string }>;
  /** Starts the standings of `games` again, keeping the others. */
  reset(games: readonly GameId[]): void;
  watch(fn: () => void): void;
}

const pct = (a: number, b: number): string => (b > 0 ? `${Math.round((100 * a) / b)}%` : "–");
const at = (xs: readonly number[], i: number): number => xs[i] ?? 0;

export class TourneyView {
  readonly #actions: TourneyActions;
  readonly #sounds: Sounds;
  readonly #scrim = el("div", "scrim off");
  readonly #card = el("div", "tourney off");
  readonly #status = el("div", "tnStatus");
  readonly #games = el("div", "tnGames");
  readonly #board = el("div", "tnBoard");
  readonly #levels: ChipGroup;
  readonly #playing = el("div", "chips tnPlaying");
  readonly #resetCard: ResetCard;
  readonly #tests: ChipGroup;
  /** The standard tournament's part of the screen, and the offense-against-defense test's. */
  readonly #standard = el("div", "tnPart");
  readonly #offDefPart = el("div", "tnPart");
  readonly #replay: ReplayView;
  readonly #sorts: ChipGroup;
  readonly #layer: Layer;
  /** The game the leaderboard is sorted by; null: the average of the three. */
  #sortBy: GameId | null = null;
  #open = -1;
  #drawing = false;

  constructor(root: HTMLElement, actions: TourneyActions, sounds: Sounds, layers: Layers) {
    this.#actions = actions;
    this.#sounds = sounds;
    this.#levels = chipGroup(LEVEL_NAMES, (i) => {
      sounds.play("click");
      actions.setLevel(i);
    });
    const reset = button("Reset", "no", () => {
      sounds.play("click");
      this.#resetCard.open();
    });
    this.#sorts = chipGroup(SORTS, (k) => {
      sounds.play("click");
      this.#sortBy = k === 0 ? null : (GAME_IDS[k - 1] ?? null);
      this.#sorts.paint(k);
      this.#drawBoard();
    });
    this.#tests = chipGroup(TESTS, (k) => {
      sounds.play("click");
      actions.setTest(k === 1 ? "offDef" : "standard");
    });
    const body = this.#body();
    const close = button("Close", "plain", () => {
      sounds.play("click");
      this.#layer.close();
    });
    const foot = el("div", "tnFoot");
    foot.append(reset, close);
    this.#card.setAttribute("role", "dialog");
    this.#card.setAttribute("aria-label", "Bot tournament");
    this.#card.append(el("div", "tnHead", "Bot tournament"), body, foot);
    root.append(this.#scrim, this.#card);
    this.#layer = scrimLayer(layers, this.#scrim, this.#card);
    this.#replay = new ReplayView(root, () => actions.keptGames(), sounds, layers, this.#layer);
    this.#resetCard = new ResetCard(root, layers, this.#layer, sounds, (games) => actions.reset(games));
    actions.watch(() => this.#soon());
  }

  /** The screen's scrolling body: the level, the games, the test, its standings, the Watch, Save and Copy buttons. */
  #body(): HTMLElement {
    this.#standard.append(
      this.#games,
      el("div", "tnHeading", "Leaderboard"),
      el("div", "tnNote", "Sort by:"),
      this.#sorts.node,
      this.#board,
    );
    const body = el("div", "tnBody");
    body.append(
      el("div", "tnNote", "Plays the bot characters against each other while no bot of yours is thinking."),
      this.#levels.node,
      el("div", "tnNote", "Games it plays: tap one to skip it."),
      this.#playing,
      el("div", "tnNote", "What it tests:"),
      this.#tests.node,
      this.#status,
      this.#standard,
      this.#offDefPart,
      this.#copyRow(),
    );
    return body;
  }

  open(): void {
    this.#open = -1;
    this.#draw();
    this.#layer.open();
  }

  #soon(): void {
    if (this.#drawing || !this.#layer.isOpen) return;
    this.#drawing = true;
    requestAnimationFrame(() => {
      this.#drawing = false;
      this.#draw();
    });
  }

  #draw(): void {
    const a = this.#actions;
    this.#levels.paint(a.level);
    this.#sorts.paint(this.#sortBy === null ? 0 : GAME_IDS.indexOf(this.#sortBy) + 1);
    this.#drawPlaying();
    this.#status.textContent =
      a.level === 0 || a.threads === 0
        ? a.level === 0
          ? "Off."
          : "This device can't run it."
        : a.paused
          ? "Paused while your bots think."
          : `Playing on ${a.threads} thread${a.threads === 1 ? "" : "s"}.`;
    this.#tests.paint(a.test === "offDef" ? 1 : 0);
    const offDef = a.test === "offDef";
    this.#standard.hidden = offDef;
    this.#offDefPart.hidden = !offDef;
    if (offDef) {
      this.#offDefPart.replaceChildren(...offDefBoard(a.offDef, a.games));
      return;
    }
    this.#games.replaceChildren(...GAME_IDS.map((g) => gameBox(g, a.standings[g], a.games.includes(g))));
    this.#drawBoard();
  }

  /** A chip per game, lit while the tournament plays it; the last one lit stays on when tapped. */
  #drawPlaying(): void {
    const a = this.#actions;
    this.#playing.replaceChildren(
      ...GAME_IDS.map((g) => {
        const on = a.games.includes(g);
        const chip = button(SHORT[g], on ? "chip blue" : "chip plain", () => {
          this.#sounds.play("click");
          a.setGame(g, !on);
        });
        chip.setAttribute("aria-pressed", String(on));
        chip.setAttribute("aria-label", GAME_NAMES[g]);
        return chip;
      }),
    );
  }

  #drawBoard(): void {
    const t = this.#actions.standings;
    const rk = { t42: ranks(t.t42), tn51: ranks(t.tn51), moon: ranks(t.moon) };
    const order = boardOrder(t, this.#sortBy);
    const head = el("div", "tnRow tnHeadRow");
    head.append(
      el("span", "", "Character"),
      ...GAME_IDS.map((g) => el("span", g === this.#sortBy ? "tnSorted" : "", SHORT[g])),
    );
    const rows = order.flatMap((i) => {
      const row = el("button", this.#open === i ? "tnRow on" : "tnRow");
      row.type = "button";
      row.setAttribute("aria-expanded", String(this.#open === i));
      const name = el("span", "tnName", CHARACTERS[i]?.name ?? "");
      name.append(el("small", "", ` ${TIERS[CHARACTERS[i]?.tier ?? 0]}`));
      row.append(name, ...GAME_IDS.map((g) => el("span", "", `#${at(rk[g], i)}`)));
      row.addEventListener("click", () => {
        this.#sounds.play("click");
        this.#open = this.#open === i ? -1 : i;
        this.#drawBoard();
      });
      return this.#open === i ? [row, details(t, i)] : [row];
    });
    this.#board.replaceChildren(head, this.#yourRow(), ...rows);
  }

  /** You among the characters (R-101): your rank in each game, "–" before your first finished game of it. */
  #yourRow(): HTMLElement {
    const mine = this.#actions.mine;
    const t = this.#actions.standings;
    const row = el("div", "tnRow tnYou");
    const name = el("span", "tnName", "You");
    const rated = GAME_IDS.filter((g) => myRank(mine.ratings[g], t, g) !== null);
    const best = rated.map((g) => `${SHORT[g]} ${Math.round(mine.ratings[g].rating)}`).join(", ");
    name.append(el("small", "", best === "" ? " finish a game to be rated" : ` ${best}`));
    row.append(
      name,
      ...GAME_IDS.map((g) => {
        const rank = myRank(mine.ratings[g], t, g);
        return el("span", "", rank === null ? "–" : `#${rank}`);
      }),
    );
    return row;
  }

  /**
   * Save every game (John, 2026-12-20: "export it to the share sheet"): the first tap makes the zip, the second hands it
   * to the phone's Share sheet (Save to Files, AirDrop, Mail...). Two taps, because a phone opens the Share sheet only
   * straight from a tap, and making the file takes a moment. A browser that can't share files downloads it instead.
   */
  #saveButton(): HTMLButtonElement {
    let file: File | null = null;
    const b = button("", "plain tnSave", () => {
      this.#sounds.play("click");
      if (file === null) {
        show(1);
        b.disabled = true;
        this.#actions.gamesFile().then(
          ({ bytes, name }) => {
            file = new File([bytes], name, { type: "application/zip" });
            b.disabled = false;
            show(2);
          },
          () => {
            b.disabled = false;
            show(3);
          },
        );
        return;
      }
      const sending = file;
      file = null;
      show(0);
      shareFile(sending);
    });
    const show = stackedLabels(b, SAVE_LABELS);
    return b;
  }

  #copyRow(): HTMLElement {
    const row = el("div", "tnCopy");
    const copy = (label: string, text: () => string): HTMLButtonElement => {
      const b = button(label, "plain", () => {
        this.#sounds.play("click");
        navigator.clipboard.writeText(text()).then(
          () => flash(b, "Copied", label),
          () => flash(b, "Can't copy", label),
        );
      });
      return b;
    };
    const t = (): Tournament => this.#actions.standings;
    const watch = button("Watch games face up", "blue tnSave", () => {
      this.#sounds.play("click");
      this.#replay.open();
    });
    row.append(
      watch,
      this.#saveButton(),
      copy("Copy results", () =>
        this.#actions.test === "offDef" ? offDefText(this.#actions.offDef) : resultsText(t()),
      ),
      copy("Copy log", () => logText(t())),
      copy("Copy both", () => `==== RESULTS ====\n${resultsText(t())}\n\n==== GAME LOG ====\n${logText(t())}`),
    );
    return row;
  }
}

/** The Save button's labels, in one place so the button doesn't change size (UI-010). */
const SAVE_LABELS = ["Save every game (zip)", "Preparing the file…", "Share the file", "Couldn't make the file"];

/** The tests it can run (ui/offdef.ts for the second). */
const TESTS = ["Standard", "Offense vs defense"];

const SHORT: { readonly [Game in GameId]: string } = { t42: "42", tn51: "51", moon: "Moon" };
/** The leaderboard's sorts: the average of the three games, then each game alone. */
const SORTS = ["All games", ...GAME_IDS.map((g) => SHORT[g])];

/** A game's box: its mini games played and each tier's average rating as a bar. */
function gameBox(game: GameId, st: Standings, played: boolean): HTMLElement {
  const box = el("div", "tnGame");
  const skipped = played ? "" : " · skipped";
  box.append(el("div", "tnGameName", `${GAME_NAMES[game]} · ${st.games.toLocaleString()} mini games${skipped}`));
  const avg = tierAverages(st);
  const lo = Math.min(...avg) - 30;
  const hi = Math.max(...avg) + 30;
  TIERS.forEach((tier, k) => {
    const v = avg[k] ?? 1500;
    const line = el("div", "tnTier");
    const track = el("div", "tnTrack");
    const bar = el("i", `tnBar tier${k}`);
    bar.style.width = `${Math.max(4, (100 * (v - lo)) / Math.max(1, hi - lo))}%`;
    track.append(bar);
    line.append(el("span", "", tier), track, el("b", "", String(Math.round(v))));
    box.append(line);
  });
  return box;
}

/** A character's stats in each game, under its row. */
function details(t: Tournament, i: number): HTMLElement {
  const box = el("div", "tnDetails");
  for (const g of GAME_IDS) {
    const s = t[g];
    const lines = [
      `Rating ${Math.round(at(s.rating, i))}, won ${at(s.won, i)} lost ${at(s.lost, i)} drawn ${at(s.drawn, i)}`,
      `Bids made ${at(s.made, i)} of ${at(s.bids, i)} (${pct(at(s.made, i), at(s.bids, i))})`,
      `Set the bidder ${at(s.setThem, i)} of ${at(s.defended, i)} (${pct(at(s.setThem, i), at(s.defended, i))})`,
    ];
    const part = el("div", "tnDetail");
    part.append(el("b", "", GAME_NAMES[g]), ...lines.map((l) => el("div", "", l)));
    box.append(part);
  }
  return box;
}

/** Shows `text` on a button for a while, then `back`. */
function flash(b: HTMLButtonElement, text: string, back: string, ms = 1500, after?: () => void): void {
  b.textContent = text;
  setTimeout(() => {
    b.textContent = back;
    after?.();
  }, ms);
}

/** Hands `file` to the Share sheet; where the browser can't share files, downloads it. */
function shareFile(file: File): void {
  const data = { files: [file], title: file.name };
  if (typeof navigator.canShare === "function" && navigator.canShare(data)) {
    navigator.share(data).catch(() => {
      // Closed without sharing, or refused: nothing to do.
    });
    return;
  }
  const url = URL.createObjectURL(file);
  const link = el("a");
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
