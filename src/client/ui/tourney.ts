// The bot tournament's standings (R-099): each game's ratings (Elo), records and stats for every character, built
// from the mini games' results (engine/ai/tournament.ts); who plays next; and the standings and games as text to
// copy. Pure: the screen draws these, the app keeps them in the device's storage.

import type { GameId } from "../../engine/games.ts";
import { GAME_IDS } from "../../engine/games.ts";
import type { Job, Result } from "../../engine/ai/tournament.ts";
import { CHARACTERS, TIERS } from "../../engine/ai/characters.ts";
import { GAME_NAMES } from "./rules.ts";

/** How fast ratings move. */
const K = 20;
/** The most games each game's log keeps, the newest. */
export const LOG_MAX = 400;
/** Games each character plays against anyone before the close matches start. */
const WARM_UP = 10;
/** How often a match is against someone rated close, once warmed up. */
const CLOSE_SHARE = 0.7;
/** The nearest rated characters a close match picks from. */
const CLOSE_POOL = 6;

/** One game's standings: each array has an entry per character, in CHARACTERS' order. */
export interface Standings {
  games: number;
  next: number;
  rating: number[];
  won: number[];
  lost: number[];
  drawn: number[];
  played: number[];
  hands: number[];
  bids: number[];
  made: number[];
  levels: number[];
  defended: number[];
  setThem: number[];
  points: number[];
  specials: number[];
  specialsMade: number[];
  /** Against each tier: won, lost, drawn. */
  vsTier: number[][][];
  log: string[];
}

export type Tournament = { [Game in GameId]: Standings };

const zeros = (): number[] => CHARACTERS.map(() => 0);

export function freshStandings(): Standings {
  return {
    games: 0,
    next: 0,
    rating: CHARACTERS.map(() => 1500),
    won: zeros(),
    lost: zeros(),
    drawn: zeros(),
    played: zeros(),
    hands: zeros(),
    bids: zeros(),
    made: zeros(),
    levels: zeros(),
    defended: zeros(),
    setThem: zeros(),
    points: zeros(),
    specials: zeros(),
    specialsMade: zeros(),
    vsTier: CHARACTERS.map(() => TIERS.map(() => [0, 0, 0])),
    log: [],
  };
}

export function freshTournament(): Tournament {
  return { t42: freshStandings(), tn51: freshStandings(), moon: freshStandings() };
}

/** The standings with `games` started again and the others kept. */
export function resetGames(t: Tournament, games: readonly GameId[]): Tournament {
  const fresh = { ...t };
  for (const g of games) fresh[g] = freshStandings();
  return fresh;
}

/**
 * The leaderboard's order: by one game's rank, or (null) by the average of the three; ties keep CHARACTERS' order.
 */
export function boardOrder(t: Tournament, game: GameId | null): number[] {
  const rk = { t42: ranks(t.t42), tn51: ranks(t.tn51), moon: ranks(t.moon) };
  const of = (i: number): number =>
    game === null ? GAME_IDS.reduce((sum, g) => sum + (rk[g][i] ?? 0), 0) / GAME_IDS.length : (rk[game][i] ?? 0);
  return CHARACTERS.map((_, i) => i).sort((x, y) => of(x) - of(y));
}

/** Standings read back from storage: a game missing or kept by another version of the app starts again. */
export function tournamentFrom(text: string | null): Tournament {
  const fresh = freshTournament();
  if (text === null) return fresh;
  try {
    const kept = JSON.parse(text) as Partial<Record<GameId, Partial<Standings>>>;
    for (const game of GAME_IDS) {
      const s = kept[game];
      if (s !== undefined && Array.isArray(s.rating) && s.rating.length === CHARACTERS.length)
        fresh[game] = { ...fresh[game], ...s };
    }
  } catch {
    // Kept by something else, or cut short: start again.
  }
  return fresh;
}

const bump = (xs: number[], i: number, by = 1): void => {
  xs[i] = (xs[i] ?? 0) + by;
};

/** Which of won, lost and drawn a score is: 1 a win, 0 a loss, 0.5 a draw. */
const outcome = (s: number): 0 | 1 | 2 => (s === 1 ? 0 : s === 0 ? 1 : 2);
const RECORDS = ["won", "lost", "drawn"] as const;

/** Notes one result for `me` against `them`: its record, and its record against their tier. */
function record(st: Standings, me: number, them: number, s: number): void {
  bump(st.played, me);
  bump(st[RECORDS[outcome(s)]], me);
  const row = st.vsTier[me]?.[CHARACTERS[them]?.tier ?? 0];
  if (row !== undefined) bump(row, outcome(s));
}

/** Rates one game between `a` and `b`: `s` is a's score, 1 a win, 0 a loss, 0.5 a draw. */
function rate(st: Standings, a: number, b: number, s: number): void {
  const expected = 1 / (1 + 10 ** (((st.rating[b] ?? 1500) - (st.rating[a] ?? 1500)) / 400));
  const delta = K * (s - expected);
  bump(st.rating, a, delta);
  bump(st.rating, b, -delta);
  record(st, a, b, s);
  record(st, b, a, 1 - s);
}

interface Counted {
  readonly made: boolean;
  readonly level: number;
  readonly special: string;
  readonly pts: readonly number[];
}

/**
 * Counts a hand: its points for everyone at the table, its bid for its bidder (null: a partner bid it) and a defence
 * for everyone not on the bidding side.
 */
function countHand(
  st: Standings,
  who: readonly number[],
  bidder: number | null,
  onBid: (k: number) => boolean,
  hand: Counted,
): void {
  who.forEach((c, k) => {
    bump(st.hands, c);
    bump(st.points, c, hand.pts[k] ?? 0);
    if (onBid(k)) return;
    bump(st.defended, c);
    if (!hand.made) bump(st.setThem, c);
  });
  if (bidder === null) return;
  bump(st.bids, bidder);
  bump(st.levels, bidder, hand.level);
  if (hand.made) bump(st.made, bidder);
  if (hand.special === "") return;
  bump(st.specials, bidder);
  if (hand.made) bump(st.specialsMade, bidder);
}

const score = (x: number, y: number): number => (x > y ? 1 : x < y ? 0 : 0.5);

type PairResult = Extract<Result, { kind: "pair" }>;
type MoonResult = Extract<Result, { kind: "moon" }>;

function takePair(st: Standings, r: PairResult): void {
  const [a = 0, b = 0] = r.who;
  for (const h of r.hands) countHand(st, r.who, h.byChar ? (r.who[h.side] ?? null) : null, (k) => k === h.side, h);
  rate(st, a, b, score(r.marks[0], r.marks[1]));
}

function takeMoon(st: Standings, r: MoonResult): void {
  for (const h of r.hands) countHand(st, r.who, r.who[h.bidder] ?? null, (k) => k === h.bidder, h);
  const at = (n: number): number => r.who[n] ?? 0;
  for (const [x, y] of PAIRS) rate(st, at(x), at(y), score(r.scores[x] ?? 0, r.scores[y] ?? 0));
}

/** Adds a mini game's result to its game's standings (changing them in place). */
export function take(t: Tournament, r: Result): void {
  if (r.kind === "offDef") return;
  const st = t[r.game];
  st.games += 1;
  if (r.kind === "pair") takePair(st, r);
  else takeMoon(st, r);
  st.log.push(logLine(r));
  if (st.log.length > LOG_MAX) st.log.splice(0, st.log.length - LOG_MAX);
}

/** The three pairings in a Texas Moon mini game. */
const PAIRS = [
  [0, 1],
  [0, 2],
  [1, 2],
] as const;

const nameOf = (c: number): string => CHARACTERS[c]?.name ?? "?";

/** A mini game as a line of the log: its number (which fixes its deals), who played, every hand. */
export function logLine(r: Result): string {
  const kind = (special: string, level: number): string =>
    special === "nello"
      ? "Nello"
      : special === "marks"
        ? "a mark bid"
        : special === "shoot"
          ? "a moon shot"
          : `${level}`;
  if (r.kind === "offDef") return `#${r.i} offense vs defense: ${r.who.map(nameOf).join(" vs ")}`;
  if (r.kind === "pair") {
    const hands = r.hands.map((h, k) => {
      const who = h.byChar ? nameOf(r.who[h.side] ?? 0) : `${nameOf(r.who[h.side] ?? 0)}'s partner`;
      return `hand ${k + 1}: ${who} bid ${kind(h.special, h.level)}, ${h.made ? "made" : "set"} (${h.pts.join("-")})`;
    });
    const head = `#${r.i} ${nameOf(r.who[0] ?? 0)} vs ${nameOf(r.who[1] ?? 0)}: marks ${r.marks.join("-")}, points ${r.points.join("-")}`;
    return `${head} | ${hands.join("; ") || "every hand passed"}`;
  }
  const hands = r.hands.map(
    (h, k) =>
      `hand ${k + 1}: ${nameOf(r.who[h.bidder] ?? 0)} bid ${kind(h.special, h.level)}, ${h.made ? "made" : "set"} (${h.pts.join(", ")})`,
  );
  return `#${r.i} ${r.who.map(nameOf).join(", ")}: points ${r.scores.join(", ")} | ${hands.join("; ") || "every hand passed"}`;
}

/**
 * The game furthest behind in mini games among `games` (those switched on, every game when none is given), counting
 * those being played now, so the games keep level.
 */
export function behind(t: Tournament, playing: readonly Job[], games: readonly GameId[] = GAME_IDS): GameId {
  const load = (g: GameId): number => t[g].games + playing.filter((j) => j.game === g).length;
  const [first = GAME_IDS[0], ...rest] = games;
  return rest.reduce((a, g) => (load(g) < load(a) ? g : a), first);
}

/** The games the tournament plays, read back from storage: every game when nothing (or nothing usable) is kept. */
export function playedGamesFrom(text: string | null): GameId[] {
  if (text === null) return [...GAME_IDS];
  try {
    const kept: unknown = JSON.parse(text);
    const games = GAME_IDS.filter((g) => Array.isArray(kept) && kept.includes(g));
    return games.length > 0 ? games : [...GAME_IDS];
  } catch {
    return [...GAME_IDS];
  }
}

/** The games played after switching `game` on or off; the last game left on can't be switched off. */
export function switchedGames(games: readonly GameId[], game: GameId, on: boolean): GameId[] {
  const next = GAME_IDS.filter((g) => (g === game ? on : games.includes(g)));
  return next.length > 0 ? next : [...games];
}

function shuffled(xs: readonly number[], random: () => number): number[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j] ?? 0, a[i] ?? 0];
  }
  return a;
}

/**
 * The next mini game of `game`: the character with fewest games, counting those being played, against characters
 * rated close to it most of the time once everyone has warmed up, or anyone, so the ratings stay tied together.
 */
export function nextJob(t: Tournament, game: GameId, playing: readonly Job[], random: () => number): Job {
  const st = t[game];
  const busy = zeros();
  for (const j of playing) if (j.game === game) for (const c of j.who) bump(busy, c);
  const count = (c: number): number => (st.played[c] ?? 0) + (busy[c] ?? 0);
  const all = CHARACTERS.map((_, c) => c);
  const first = shuffled(all, random).sort((x, y) => count(x) - count(y))[0] ?? 0;
  const others = shuffled(
    all.filter((c) => c !== first),
    random,
  );
  const close = Math.min(...st.played) >= WARM_UP && random() < CLOSE_SHARE;
  const gap = (c: number): number => Math.abs((st.rating[c] ?? 1500) - (st.rating[first] ?? 1500));
  const pool = close ? others.sort((x, y) => gap(x) - gap(y)).slice(0, CLOSE_POOL) : others;
  const picks = shuffled(pool, random).slice(0, game === "moon" ? 2 : 1);
  st.next += 1;
  return { game, i: st.next - 1, who: [first, ...picks] };
}

/** Each character's rank in a game by rating, 1 the best. */
export function ranks(st: Standings): number[] {
  const order = CHARACTERS.map((_, c) => c).sort((x, y) => (st.rating[y] ?? 0) - (st.rating[x] ?? 0));
  const rank = zeros();
  order.forEach((c, k) => (rank[c] = k + 1));
  return rank;
}

/** The standings as text to copy: a line per character with each game's rating, rank, record, bids and sets. */
export function resultsText(t: Tournament): string {
  const rk = { t42: ranks(t.t42), tn51: ranks(t.tn51), moon: ranks(t.moon) };
  const lines = CHARACTERS.map((c, i) => {
    const per = GAME_IDS.map((g) => {
      const s = t[g];
      const r = `${Math.round(s.rating[i] ?? 0)} #${rk[g][i]} ${s.won[i]}-${s.lost[i]}-${s.drawn[i]}`;
      return `${GAME_NAMES[g]} ${r}, bids made ${s.made[i]}/${s.bids[i]}, sets ${s.setThem[i]}/${s.defended[i]}`;
    });
    return `${c.name} (${TIERS[c.tier]}): ${per.join("; ")}`;
  });
  const head = `Tournament: ${GAME_IDS.map((g) => `${GAME_NAMES[g]} ${t[g].games} mini games`).join(", ")}`;
  return [head, ...lines].join("\n");
}

/** Every game's log as text to copy. */
export function logText(t: Tournament): string {
  const parts = GAME_IDS.map((g) => {
    const swapped = "Four deals, each played twice with the sides swapped; points listed first player first.";
    const how =
      g === "moon"
        ? "Two deals, each played three times, every character in every seat; hand points in the order the players are listed."
        : g === "tn51"
          ? `Each team is three copies of its character. ${swapped}`
          : `Each character plays with a steady average partner. ${swapped}`;
    return `== ${GAME_NAMES[g]}: ${t[g].log.length} mini games ==\n${how}\n${t[g].log.join("\n")}`;
  });
  return `Tournament game log. A mini game's number fixes its deals, so any of them can be replayed move by move.\n\n${parts.join("\n\n")}`;
}

/** The average rating of each tier in a game. */
export function tierAverages(st: Standings): number[] {
  return TIERS.map((_, tier) => {
    const rs = CHARACTERS.flatMap((c, i) => (c.tier === tier ? [st.rating[i] ?? 1500] : []));
    return rs.reduce((a, b) => a + b, 0) / Math.max(1, rs.length);
  });
}
