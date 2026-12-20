// The offense-against-defense test's standings (John, 2026-12-20: "one team never bids and the other team only bids
// when they normally would ... you pick your game and then you pick what you're testing. That way you can find out how
// strong"): per game, per character, how it did on offense (bids made, how high, points), on defense (bids it set),
// and against itself; kept apart from the standard tournament's ratings. Every character meets every other and
// itself equally: the pairs are dealt out in a fixed spread-out order.

import type { GameId } from "../../engine/games.ts";
import { GAME_IDS } from "../../engine/games.ts";
import { CHARACTERS } from "../../engine/ai/characters.ts";
import type { Job, OffDefHand, Result } from "../../engine/ai/tournament.ts";

/** One role's count: hands, deals passed out, bids made, the bids' sum (for the average), each side's points. */
export interface RoleCount {
  hands: number;
  /** Deals the offense passed out before bidding: hands / (hands + passed) is how often it bids. */
  passed: number;
  made: number;
  bidSum: number;
  offPts: number;
  defPts: number;
}

/**
 * A character's counts by role: "off" and "def" against another character, "self" against itself; in Texas Moon
 * with how many seats the role had ("off1" alone on offense, "def2" two defending, "self1"...).
 */
export type Roles = Record<string, RoleCount>;

export interface OffDefStandings {
  games: number;
  /** The next mini game's number, which also picks its pair. */
  next: number;
  readonly by: Roles[];
}

export type OffDefTournament = { [Game in GameId]: OffDefStandings };

const fresh = (): OffDefStandings => ({ games: 0, next: 0, by: CHARACTERS.map(() => ({})) });

export function freshOffDef(): OffDefTournament {
  return { t42: fresh(), tn51: fresh(), moon: fresh() };
}

/** The standings read back from storage; fresh ones where it holds nothing usable. */
export function offDefFrom(text: string | null): OffDefTournament {
  const t = freshOffDef();
  if (text === null) return t;
  try {
    const kept = JSON.parse(text) as Partial<Record<GameId, Partial<OffDefStandings>>>;
    for (const g of GAME_IDS) {
      const s = kept[g];
      if (s?.by?.length !== CHARACTERS.length) continue;
      t[g] = { games: Number(s.games) || 0, next: Number(s.next) || 0, by: s.by };
    }
  } catch {
    // Unreadable: start again.
  }
  return t;
}

/** Every pair once, a character against itself too: [a, b] with a at most b. */
const PAIRS: readonly (readonly [number, number])[] = CHARACTERS.flatMap((_, a) =>
  CHARACTERS.flatMap((__, b) => (a <= b ? [[a, b] as const] : [])),
);
/** A step through the pairs that shares no factor with their count, so it reaches every pair, well spread. */
const STRIDE = 389;

/** The next offense-against-defense mini game of `game`; moves its counter on. */
export function nextOffDefJob(t: OffDefTournament, game: GameId): Job {
  const st = t[game];
  const i = st.next;
  st.next += 1;
  const [a = 0, b = 0] = PAIRS[(i * STRIDE) % PAIRS.length] ?? [];
  return { game, i, who: [a, b], test: "offDef" };
}

function count(roles: Roles, key: string, h: OffDefHand): void {
  const c = (roles[key] ??= { hands: 0, passed: 0, made: 0, bidSum: 0, offPts: 0, defPts: 0 });
  c.hands += 1;
  c.passed += h.passed;
  if (h.made) c.made += 1;
  c.bidSum += h.level;
  c.offPts += h.offPts;
  c.defPts += h.defPts;
}

/** Adds an offense-against-defense mini game to its game's standings (changing them in place). */
export function takeOffDef(t: OffDefTournament, r: Result): void {
  if (r.kind !== "offDef") return;
  const st = t[r.game];
  st.games += 1;
  for (const h of r.hands) {
    const off = r.who[h.offense] ?? 0;
    const def = r.who[1 - h.offense] ?? 0;
    const [offKey, defKey, selfKey] = roleKeys(r.game, h);
    if (off === def) count(st.by[off] ?? {}, selfKey, h);
    else {
      count(st.by[off] ?? {}, offKey, h);
      count(st.by[def] ?? {}, defKey, h);
    }
  }
}

/** A hand's role names: offense, defense, against itself; in Texas Moon with the role's seat count ("off1"). */
function roleKeys(game: GameId, h: OffDefHand): [string, string, string] {
  if (game !== "moon") return ["off", "def", "self"];
  return [`off${h.offSeats}`, `def${3 - h.offSeats}`, `self${h.offSeats}`];
}

/** A character's line of the test: its offense, defense and own-mirror figures, each over every seat count. */
export interface OffDefRow {
  readonly c: number;
  /** How often it bids on offense: hands bid over deals dealt. */
  readonly offRate: number;
  /** Bids made on offense, as a share; the hands it counts; the average bid. */
  readonly offMade: number;
  readonly offHands: number;
  readonly offBid: number;
  /** Bids set on defense, as a share; the hands it counts. */
  readonly defSet: number;
  readonly defHands: number;
  /** Bids made against itself. */
  readonly selfMade: number;
  readonly selfHands: number;
}

function sum(roles: Roles, prefix: string): RoleCount {
  const all = { hands: 0, passed: 0, made: 0, bidSum: 0, offPts: 0, defPts: 0 };
  for (const [key, c] of Object.entries(roles))
    if (key.startsWith(prefix)) for (const k of Object.keys(all) as (keyof RoleCount)[]) all[k] += c[k];
  return all;
}

const share = (n: number, of: number): number => (of === 0 ? 0 : n / of);

/** Every character's line for `game`, best offense first. */
export function offDefRows(st: OffDefStandings): OffDefRow[] {
  return st.by
    .map((roles, c) => {
      const [off, def, self] = [sum(roles, "off"), sum(roles, "def"), sum(roles, "self")];
      return {
        c,
        offRate: share(off.hands, off.hands + off.passed),
        offMade: share(off.made, off.hands),
        offHands: off.hands,
        offBid: share(off.bidSum, off.hands),
        defSet: share(def.hands - def.made, def.hands),
        defHands: def.hands,
        selfMade: share(self.made, self.hands),
        selfHands: self.hands,
      };
    })
    .sort((x, y) => y.offMade - x.offMade || y.defSet - x.defSet);
}

const pct = (x: number, n: number): string => (n === 0 ? "-" : `${Math.round(x * 100)}%`);

/** The test's standings as text, for Copy results: each game's characters with every role's figures. */
export function offDefText(t: OffDefTournament): string {
  return GAME_IDS.filter((g) => t[g].games > 0)
    .map((g) => {
      const rows = offDefRows(t[g]).map((r) => {
        const name = CHARACTERS[r.c]?.name ?? "?";
        const roles = Object.entries(t[g].by[r.c] ?? {})
          .map(([k, c]) => `${k} ${c.made}/${c.hands}`)
          .join(", ");
        const rate = pct(r.offRate, r.offHands);
        return `${name}: offense bid on ${rate} of deals, made ${pct(r.offMade, r.offHands)} of ${r.offHands} (bid ${r.offBid.toFixed(1)}), defense set ${pct(r.defSet, r.defHands)} of ${r.defHands}, against itself made ${pct(r.selfMade, r.selfHands)} of ${r.selfHands} [${roles}]`;
      });
      return [`== ${g}: ${t[g].games} offense-vs-defense mini games ==`, ...rows].join("\n");
    })
    .join("\n\n");
}
