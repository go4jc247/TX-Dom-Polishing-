// The bot analysis page (analyze.html, opened from the game's menu; John, 2026-12-10): the study's games where the
// bots chose badly, grouped by the kind of mistake, each replayed move by move with every hand face up, once with the
// bot's choice and once with the better one, drawn with the game's own tiles. Any other study game can be replayed by
// its numbers.

import { dominoDefs, face } from "../client/ui/domino.ts";
import type { Tile } from "../engine/tiles.ts";
import { contractsFor } from "./deep.ts";
import type { MyPlay } from "./live.ts";
import { lostDeals, MY_PLAYS_KEY } from "./live.ts";
import { moonHand } from "./deep-moon.ts";
import type { Frame, Replay } from "./replay.ts";
import { botMoonOption, contractFrom, contractName, replayMoon, replayTn51, specText } from "./replay.ts";
import type { ReplayCase } from "./replay-cases.ts";
import { CASES } from "./replay-cases.ts";

/** Each kind of mistake, as the list names it. */
export const CATEGORIES: Readonly<Record<string, string>> = {
  "tn51-double": "Tennessee 51: skipped the suit with its double",
  "tn51-suit": "Tennessee 51: another suit was better",
  "tn51-suit-nt": "Tennessee 51: a suit when no-trump was better",
  "tn51-nt-suit": "Tennessee 51: no-trump when a suit was better",
  "tn51-dbl-nt": "Tennessee 51: doubles when no-trump was better",
  "tn51-nt-dbl": "Tennessee 51: no-trump when doubles was better",
  "tn51-suit-dbl": "Tennessee 51: a suit when doubles was better",
  "tn51-dbl-suit": "Tennessee 51: doubles when a suit was better",
  "moon-tile": "Texas Moon: threw away the wrong tile",
  "moon-take": "Texas Moon: kept the hand, should have taken the widow",
  "moon-keep": "Texas Moon: took the widow, should have kept the hand",
  "moon-nt": "Texas Moon: named no-trump, another choice was better",
};

const PLAY_MS = 900;
const dash = (t: Tile): string => `${t[0]}-${t[1]}`;

function el<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`the analysis page has no #${id}`);
  return found as T;
}

function make(tag: string, cls: string, text = ""): HTMLElement {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}

/** A tile in the game's own drawing, gold-edged when trump. */
function tile(t: Tile, trump: boolean, cls = ""): HTMLElement {
  const box = make("div", `tile ${cls}`);
  box.innerHTML = face(t, { trump, dim: false });
  return box;
}

/** A choice in words: a Tennessee 51 trump, or a Moon widow move with that hand. */
function choiceName(c: ReplayCase, choice: string): string {
  if (c.game === "tn51") return contractName(contractFrom(choice));
  const option = Number(choice);
  const thrown = moonHand(c.id)[option - 1];
  return option === 0 || thrown === undefined ? "keep the hand" : `take the widow, throw ${dash(thrown)}`;
}

function replayOf(c: ReplayCase, choice: string): Replay {
  return c.game === "tn51"
    ? replayTn51(c.id, c.deal, c.level, contractFrom(choice))
    : replayMoon(c.id, c.deal, c.level, Number(choice));
}

const handOf = (c: ReplayCase): readonly Tile[] =>
  c.game === "moon" ? moonHand(c.id) : (replayOf(c, c.bot).frames[0]?.hands[0] ?? []);

class Viewer {
  #case: ReplayCase | null = null;
  #replay: Replay | null = null;
  #at = 0;
  #timer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    el("prev").addEventListener("click", () => this.#go(this.#at - 1));
    el("next").addEventListener("click", () => this.#go(this.#at + 1));
    el("first").addEventListener("click", () => this.#go(0));
    el("last").addEventListener("click", () => this.#go(Number.MAX_SAFE_INTEGER));
    el("play").addEventListener("click", () => this.#toggle());
    el("back").addEventListener("click", () => this.close());
  }

  open(c: ReplayCase): void {
    this.#case = c;
    el("list").hidden = true;
    el("viewer").hidden = false;
    const what = c.game === "tn51" ? `bid ${c.level}` : `bid ${c.level} tricks`;
    el("title").textContent =
      `${c.game === "tn51" ? "Tennessee 51" : "Texas Moon"} hand ${c.id}, deal ${c.deal}, ${what}`;
    const choices = el("choices");
    choices.replaceChildren();
    for (const [label, choice, pct, cls] of [
      ["Bot", c.bot, c.botPct, "bad"],
      ["Better", c.better, c.betterPct, "good"],
    ] as const) {
      const b = make("button", `choice ${cls}`, `${label}: ${choiceName(c, choice)} (made ${pct}% in the study)`);
      b.addEventListener("click", () => this.#show(choice, b));
      const spec = specText({ game: c.game, id: c.id, deal: c.deal, level: c.level, choice });
      const watch = make(
        "a",
        `watch ${cls}`,
        `▶ Watch ${label === "Bot" ? "the bot's choice" : "the better choice"} on the game table`,
      );
      watch.setAttribute("href", `./?replay=${encodeURIComponent(spec)}`);
      choices.append(b, watch);
    }
    const yours = make("a", "watch mine", "▶ Play this deal yourself on the game table");
    yours.setAttribute("href", `./?play=${encodeURIComponent(specText({ ...c, choice: c.bot }))}`);
    choices.append(yours);
    this.#show(c.bot, choices.firstElementChild as HTMLElement);
    scrollTo(0, 0);
  }

  close(): void {
    this.#stop();
    el("viewer").hidden = true;
    el("list").hidden = false;
  }

  #show(choice: string, button: HTMLElement): void {
    if (this.#case === null) return;
    for (const b of el("choices").querySelectorAll(".choice")) b.classList.toggle("on", b === button);
    this.#replay = replayOf(this.#case, choice);
    this.#go(0);
  }

  #go(at: number): void {
    const frames = this.#replay?.frames ?? [];
    this.#at = Math.max(0, Math.min(frames.length - 1, at));
    const frame = frames[this.#at];
    if (frame !== undefined && this.#replay !== null) draw(this.#replay, frame, `${this.#at + 1} of ${frames.length}`);
    if (this.#at >= frames.length - 1) this.#stop();
  }

  #toggle(): void {
    if (this.#timer !== null) return this.#stop();
    if (this.#at >= (this.#replay?.frames.length ?? 1) - 1) this.#go(0);
    this.#timer = setInterval(() => this.#go(this.#at + 1), PLAY_MS);
    el("play").textContent = "Pause";
  }

  #stop(): void {
    if (this.#timer !== null) clearInterval(this.#timer);
    this.#timer = null;
    el("play").textContent = "Play";
  }
}

/** One frame: every seat's tiles face up, the trick on the table, the score and what happened. */
function draw(replay: Replay, frame: Frame, place: string): void {
  const trump = (t: Tile): boolean => frame.trumps.includes(t);
  const seats = el("seats");
  seats.replaceChildren();
  frame.hands.forEach((hand, seat) => {
    const row = make("div", "seat");
    const ours = replay.side.includes(seat);
    row.append(
      make("div", `who ${ours ? "us" : "them"}`, `P${seat + 1}${seat === 0 ? " (bid)" : ours ? " partner" : ""}`),
    );
    const tiles = make("div", "tiles");
    for (const t of hand) tiles.append(tile(t, trump(t)));
    row.append(tiles);
    seats.append(row);
  });
  const trick = el("trick");
  trick.replaceChildren();
  if (frame.widow !== null) trick.append(make("div", "ps", "Widow"), tile(frame.widow, false));
  for (const p of frame.trick) {
    const play = make("div", "play");
    play.append(make("div", `ps ${replay.side.includes(p.seat) ? "us" : "them"}`, `P${p.seat + 1}`));
    play.append(tile(p.tile, trump(p.tile), p.seat === frame.takenBy ? "won" : ""));
    trick.append(play);
  }
  const unit = replay.seats === 3 ? "tricks" : "points";
  const end = frame.done === null ? "" : frame.done === "made" ? " · Made" : " · Set";
  el("note").textContent = frame.note;
  el("score").textContent = `Bidder's side ${frame.score[0]} · Others ${frame.score[1]} ${unit}${end} · Move ${place}`;
}

/** The list of games, by kind of mistake. */
function fillList(viewer: Viewer): void {
  const select = el<HTMLSelectElement>("category");
  for (const [key, name] of Object.entries(CATEGORIES)) {
    const count = CASES.filter((c) => c.cat === key).length;
    if (count > 0) select.append(new Option(`${name} (${count})`, key));
  }
  const show = (): void => {
    const games = el("games");
    games.replaceChildren();
    for (const c of CASES.filter((x) => x.cat === select.value)) {
      const row = make("button", "game");
      const tiles = make("div", "tiles small");
      for (const t of handOf(c)) tiles.append(tile(t, false));
      const said = `Hand ${c.id}, bid ${c.level}: bot ${choiceName(c, c.bot)} ${c.botPct}% · better ${choiceName(c, c.better)} ${c.betterPct}%`;
      row.append(tiles, make("div", "said", said));
      row.addEventListener("click", () => viewer.open(c));
      games.append(row);
    }
  };
  select.addEventListener("change", show);
  show();
}

/** Any study game by its numbers, with the bot's own choice and, for Tennessee 51, its runner-up trump. */
function fillAny(viewer: Viewer): void {
  el("anyGo").addEventListener("click", () => {
    const game = el<HTMLSelectElement>("anyGame").value === "moon" ? "moon" : "tn51";
    const id = Math.max(0, Math.floor(Number(el<HTMLInputElement>("anyHand").value) || 0));
    const deal = Math.max(0, Math.floor(Number(el<HTMLInputElement>("anyDeal").value) || 0));
    const level = Math.floor(Number(el<HTMLInputElement>("anyBid").value) || (game === "moon" ? 4 : 34));
    const base = { cat: "any", game, id, deal, level, botPct: 0, betterPct: 0 } as const;
    if (game === "moon") {
      const bot = String(botMoonOption(id, deal, level));
      viewer.open({ ...base, bot, better: bot });
      return;
    }
    const [pick, second] = contractsFor(id).map((c) => (c.kind === "pip" ? String(c.pip) : c.kind));
    viewer.open({ ...base, bot: pick ?? "7", better: second ?? pick ?? "7" });
  });
}

/** The hands you played yourself on this device: how many, and a button to share them as a file. */
function fillMine(): void {
  let mine: MyPlay[] = [];
  try {
    mine = JSON.parse(localStorage.getItem(MY_PLAYS_KEY) ?? "[]") as MyPlay[];
  } catch {
    mine = [];
  }
  const made = mine.filter((p) => p.made).length;
  el("mineCount").textContent = `${mine.length} played on this device, ${made} made.`;
  fillLost(mine);
  el("mineShare").addEventListener("click", () => {
    const file = new File([JSON.stringify(mine, null, 1)], "tx-dom-my-games.json", { type: "application/json" });
    if (navigator.canShare?.({ files: [file] }) === true)
      return void navigator.share({ files: [file] }).catch(() => undefined);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
  });
}

/** Each lost deal with a link that deals it again, exactly, to play yourself. */
function fillLost(mine: readonly MyPlay[]): void {
  const list = el("mineLost");
  list.replaceChildren();
  const lost = lostDeals(mine);
  if (lost.length === 0) list.append(make("p", "small", "No lost deals to replay."));
  for (const p of lost) {
    const { game, id, deal, level } = p.spec;
    const trump = p.moves[0] as { contract?: Parameters<typeof contractName>[0] } | undefined;
    const named = game === "tn51" && trump?.contract !== undefined ? `, ${contractName(trump.contract)}` : "";
    const row = make("div", "lost");
    row.append(
      make(
        "div",
        "said",
        `${game === "tn51" ? "Tennessee 51" : "Texas Moon"} hand ${id}, deal ${deal}, bid ${level}${named}: set`,
      ),
    );
    const again = make("a", "watch mine", "▶ Replay this deal");
    again.setAttribute("href", `./?play=${encodeURIComponent(specText(p.spec))}`);
    row.append(again);
    list.append(row);
  }
}

function start(): void {
  const defs = document.createElement("div");
  defs.innerHTML = `<svg width="0" height="0" style="position:absolute">${dominoDefs({})}</svg>`;
  document.body.prepend(defs);
  const viewer = new Viewer();
  fillList(viewer);
  fillAny(viewer);
  fillMine();
}

start();
