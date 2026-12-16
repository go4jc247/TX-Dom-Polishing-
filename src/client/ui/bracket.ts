// A tournament you play in (R-103, John, 2026-12-15: "a way that you could play a tournament like a regular style
// tournament"). Texas 42 and Tennessee 51: teams of you and the partners you pick against teams of bot characters, a
// knockout bracket seeded by rating, the top seeds passing round one when the lineup isn't a power of two. Texas Moon:
// three players a table; first a set rotation of three games, so everyone meets as many others as it can, counted by
// games won, then bids made, then points; then the top players play knockout tables of three, the winner of each moving
// on, to a final table. Pure: the screens draw it, bracket-run.ts plays the bots' tables and keeps it.

import type { GameId } from "../../engine/games.ts";
import { CHARACTERS } from "../../engine/ai/characters.ts";
import { GAMES } from "../../engine/games.ts";

/** You, in an entrant's members. */
export const YOU = -1;
/** An empty place in a table: a bye. */
export const BYE = -1;

/** An entrant: a team (or one player in Texas Moon), its members characters (indexes into CHARACTERS) or YOU. */
export interface Entrant {
  readonly name: string;
  readonly members: readonly number[];
  readonly rating: number;
}

/** How a table ended: its winner (an entrant), each entrant's marks or points in `who`'s order, and bids made. */
export interface TableResult {
  readonly winner: number;
  readonly scores: readonly number[];
  readonly bidsMade: readonly number[];
}

/** A match: the entrants at it (BYE for none), and its result once played. */
export interface Table {
  readonly who: readonly number[];
  readonly result: TableResult | null;
}

export interface Round {
  readonly name: string;
  readonly kind: "knockout" | "rotation";
  readonly tables: readonly Table[];
}

export interface Bracket {
  readonly game: GameId;
  /** Marks to win in Texas 42 and Tennessee 51 (Texas Moon is to 21). */
  readonly target: number;
  readonly seed: number;
  /** Entrant 0 is you. */
  readonly entrants: readonly Entrant[];
  readonly rounds: readonly Round[];
  readonly champion: number | null;
}

export type Opponents = "beginners" | "mixed" | "experts";

export interface Setup {
  readonly game: GameId;
  readonly size: number;
  readonly target: number;
  /** Your partners in Texas 42 (one) and Tennessee 51 (two), as indexes into CHARACTERS. */
  readonly partners: readonly number[];
  readonly opponents: Opponents;
}

/** The lineups on offer: teams in Texas 42 and Tennessee 51, players in threes in Texas Moon. */
export const SIZES: { readonly [Game in GameId]: readonly number[] } = {
  t42: [4, 6, 8, 12, 16],
  tn51: [4, 6, 8, 12, 16],
  moon: [6, 9, 12, 15, 18],
};
/** Rotation games in Texas Moon before anyone goes out. */
export const ROTATION_GAMES = 3;

/** How many players an entrant has in each game. */
export const teamSize = (game: GameId): number => (game === "moon" ? 1 : GAMES[game].seatRing.seats / 2);

const TIERS_OF: { readonly [O in Opponents]: (tier: number) => boolean } = {
  beginners: (t) => t <= 2,
  mixed: () => true,
  experts: (t) => t >= 4,
};

const firstName = (c: number): string => (c === YOU ? "You" : (CHARACTERS[c]?.name ?? "?"));

/** An entrant's name: the player, or the team's first names joined ("You & Linda", "Bo, Gigi & Rusty"). */
export function entrantName(members: readonly number[]): string {
  const names = members.map(firstName);
  return names.length <= 1 ? (names[0] ?? "?") : `${names.slice(0, -1).join(", ")} & ${names.at(-1) ?? ""}`;
}

/** Characters for the bot entrants: drawn from the tiers asked for, never your partners, shuffled by `random`. */
function botPool(setup: Setup, random: () => number): number[] {
  const want = (setup.size - 1) * teamSize(setup.game);
  const fit = CHARACTERS.flatMap((c, i) => (TIERS_OF[setup.opponents](c.tier) ? [i] : []));
  const rest = CHARACTERS.map((_, i) => i);
  const pool = [...fit, ...rest].filter((i, k, all) => !setup.partners.includes(i) && all.indexOf(i) === k);
  const shuffled = shuffle(pool.slice(0, Math.max(want, fit.length)), random);
  return shuffled.slice(0, want);
}

function shuffle<T>(xs: readonly T[], random: () => number): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

/**
 * A new tournament from `setup`: you and your partners, and bot entrants, each rated by `rating` (a character's) and
 * `mine` (yours), seeded and drawn into the first round.
 */
export function newBracket(
  setup: Setup,
  rating: (character: number) => number,
  mine: number,
  random: () => number,
): Bracket {
  const per = teamSize(setup.game);
  const pool = botPool(setup, random);
  const avg = (members: readonly number[]): number =>
    members.reduce((sum, m) => sum + (m === YOU ? mine : rating(m)), 0) / Math.max(1, members.length);
  const yours = [YOU, ...setup.partners.slice(0, per - 1)];
  const teams = [yours, ...Array.from({ length: setup.size - 1 }, (_, k) => pool.slice(k * per, (k + 1) * per))];
  const entrants = teams.map((members) => ({ name: entrantName(members), members, rating: avg(members) }));
  const seeds = entrants.map((_, i) => i).sort((a, b) => (entrants[b]?.rating ?? 0) - (entrants[a]?.rating ?? 0));
  const base = {
    game: setup.game,
    target: setup.target,
    seed: Math.floor(random() * 2 ** 31),
    entrants,
    champion: null,
  };
  const rounds = setup.game === "moon" ? rotation(seeds) : [knockoutRound(bracketOrder(seeds))];
  return settle({ ...base, rounds });
}

/** Seeds placed so the top seeds meet last, byes filling the places past the lineup (1 v 8, 4 v 5, 2 v 7, 3 v 6). */
function bracketOrder(seeds: readonly number[]): number[] {
  let order = [0];
  while (order.length < seeds.length) {
    const size = order.length * 2;
    order = order.flatMap((s) => [s, size - 1 - s]);
  }
  return order.map((s) => seeds[s] ?? BYE);
}

/** You first at your own table, so you sit at seat 0. */
const youFirst = (who: readonly number[]): number[] => {
  const at = who.indexOf(0);
  return at <= 0 ? [...who] : [...who.slice(at), ...who.slice(0, at)];
};

function knockoutRound(order: readonly number[]): Round {
  const tables: Table[] = [];
  for (let k = 0; k < order.length; k += 2)
    tables.push({ who: youFirst([order[k] ?? BYE, order[k + 1] ?? BYE]), result: null });
  return { name: knockoutName(tables.length), kind: "knockout", tables };
}

const knockoutName = (tables: number): string =>
  tables === 1 ? "Final" : tables === 2 ? "Semifinals" : tables === 4 ? "Quarterfinals" : `Round of ${tables * 2}`;

/**
 * Texas Moon's rotation (John: "a predetermined list of who plays who"): the seeds laid in rows of three across, and
 * game g seats row r's first with the second of row r + g and the third of row r + 2g, so the tables change each game.
 */
function rotation(seeds: readonly number[]): Round[] {
  const rows = seeds.length / 3;
  const at = (r: number, c: number): number => seeds[c * rows + (((r % rows) + rows) % rows)] ?? BYE;
  return Array.from({ length: ROTATION_GAMES }, (_, g) => ({
    name: `Game ${g + 1}`,
    kind: "rotation" as const,
    tables: Array.from({ length: rows }, (_, r) => ({
      who: youFirst([at(r, 0), at(r + g, 1), at(r + 2 * g, 2)]),
      result: null,
    })),
  }));
}

/** An entrant's standing after Texas Moon's rotation: games won, bids made, points. */
export interface Standing {
  readonly entrant: number;
  readonly won: number;
  readonly bidsMade: number;
  readonly points: number;
}

/** The rotation's standings, best first: games won, then bids made, then points (John, 2026-12-15). */
export function standings(b: Bracket): Standing[] {
  const rows = b.entrants.map((_, entrant) => ({ entrant, won: 0, bidsMade: 0, points: 0 }));
  for (const round of b.rounds.filter((r) => r.kind === "rotation"))
    for (const table of round.tables) {
      const res = table.result;
      if (res === null) continue;
      table.who.forEach((e, k) => {
        const row = rows[e];
        if (row === undefined) return;
        row.won += res.winner === e ? 1 : 0;
        row.bidsMade += res.bidsMade[k] ?? 0;
        row.points += res.scores[k] ?? 0;
      });
    }
  return rows.sort((x, y) => y.won - x.won || y.bidsMade - x.bidsMade || y.points - x.points);
}

const done = (round: Round): boolean => round.tables.every((t) => t.result !== null);

/** Byes passed, and the next round drawn once a round is over; the champion once the last table is played. */
function settle(b: Bracket): Bracket {
  const rounds = b.rounds.map((r) => ({ ...r, tables: r.tables.map(byePassed) }));
  const last = rounds.at(-1);
  const now = { ...b, rounds };
  if (last === undefined || !rounds.every(done)) return now;
  const winners = last.tables.map((t) => t.result?.winner ?? BYE);
  if (last.kind === "rotation") return settle({ ...now, rounds: [...rounds, ...moonKnockout(now)] });
  if (winners.length === 1) return { ...now, champion: winners[0] ?? null };
  return settle({ ...now, rounds: [...rounds, nextRound(b.game, winners)] });
}

const byePassed = (t: Table): Table => {
  if (t.result !== null || !t.who.includes(BYE)) return t;
  const there = t.who.filter((w) => w !== BYE);
  return { ...t, result: { winner: there[0] ?? BYE, scores: [], bidsMade: [] } };
};

function nextRound(game: GameId, winners: readonly number[]): Round {
  if (game !== "moon") return knockoutRound(winners);
  const tables: Table[] = [];
  for (let k = 0; k < winners.length; k += 3) tables.push({ who: youFirst(winners.slice(k, k + 3)), result: null });
  return { name: tables.length === 1 ? "Final table" : "Knockout tables", kind: "knockout", tables };
}

/** After the rotation: the top three to a final table, or with 18 players the top nine to three tables, snaked. */
function moonKnockout(b: Bracket): Round[] {
  const top = standings(b).map((s) => s.entrant);
  if (b.entrants.length < 18) return [nextRound("moon", top.slice(0, 3))];
  // Snaked: 1st, 6th and 7th at one table, 2nd, 5th and 8th, 3rd, 4th and 9th.
  const snake = [0, 5, 6, 1, 4, 7, 2, 3, 8].map((k) => top[k] ?? BYE);
  return [nextRound("moon", snake)];
}

/** A table still to play: every place filled, no result yet. */
export interface Pending {
  readonly round: number;
  readonly table: number;
}

export function pending(b: Bracket): Pending[] {
  return b.rounds.flatMap((r, round) =>
    r.tables.flatMap((t, table) => (t.result === null && !t.who.includes(BYE) ? [{ round, table }] : [])),
  );
}

/**
 * The bots' tables that may be played now (John, 2026-12-15: "make sure the bots don't play their tournament hand
 * until you finish your game"): none in your next table's round or after it while that table is still to play;
 * every one once you're out.
 */
export function botTablesReady(b: Bracket): Pending[] {
  const yours = yourNext(b);
  return pending(b).filter((p) => {
    const mine = b.rounds[p.round]?.tables[p.table]?.who.includes(0) === true;
    return !mine && (yours === null || p.round < yours.round);
  });
}

/** Your next table, if you are still in. */
export const yourNext = (b: Bracket): Pending | null =>
  pending(b).find((p) => b.rounds[p.round]?.tables[p.table]?.who.includes(0) === true) ?? null;

/** Whether you are still in: a table of yours still to play, or the champion. */
export const stillIn = (b: Bracket): boolean => yourNext(b) !== null || b.champion === 0;

/** Each seat's member at a table: a character's index, or YOU; the first entrant's at the even seats in a team game. */
export function seatsAt(b: Bracket, at: Pending): number[] {
  const who = b.rounds[at.round]?.tables[at.table]?.who ?? [];
  const member = (e: number, k: number): number => b.entrants[e]?.members[k] ?? 0;
  if (b.game === "moon") return who.map((e) => member(e, 0));
  const seats = GAMES[b.game].seatRing.seats;
  return Array.from({ length: seats }, (_, s) => member(who[s % 2] ?? 0, Math.floor(s / 2)));
}

/** A table's result from how its game ended: the winning team and marks, or each seat's score and bids made. */
export function resultAt(
  b: Bracket,
  at: Pending,
  ended: { readonly winner: number; readonly scores: readonly number[]; readonly bidsMade: readonly number[] },
): TableResult {
  const who = b.rounds[at.round]?.tables[at.table]?.who ?? [];
  return { winner: who[ended.winner] ?? BYE, scores: ended.scores, bidsMade: ended.bidsMade };
}

/** The tournament with a table's result in, the next round drawn when one is over. */
export function record(b: Bracket, at: Pending, result: TableResult): Bracket {
  const rounds = b.rounds.map((r, i) =>
    i !== at.round ? r : { ...r, tables: r.tables.map((t, k) => (k === at.table ? { ...t, result } : t)) },
  );
  return settle({ ...b, rounds });
}

/** A kept tournament read back; null for none, or one from another version of the app. */
export function bracketFrom(text: string | null): Bracket | null {
  if (text === null) return null;
  try {
    const b = JSON.parse(text) as Partial<Bracket>;
    const ok = typeof b.game === "string" && Array.isArray(b.entrants) && Array.isArray(b.rounds);
    return ok ? (b as Bracket) : null;
  } catch {
    return null;
  }
}
