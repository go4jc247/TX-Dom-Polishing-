// The offense-against-defense test's tables on the Bot tournament screen (ui/offdef.ts counts them): per game, every
// character with how often it bids on offense, how often it makes it, how often it sets the other side's bid on
// defense, and how it does against itself; best offense first. A character tapped shows its figures by role.

import type { GameId } from "../../engine/games.ts";
import { CHARACTERS } from "../../engine/ai/characters.ts";
import type { OffDefTournament, OffDefRow } from "../ui/offdef.ts";
import { offDefRows } from "../ui/offdef.ts";
import { GAME_NAMES } from "../ui/rules.ts";
import { el } from "./dom.ts";

const pct = (x: number, n: number): string => (n === 0 ? "–" : `${Math.round(x * 100)}%`);

function row(r: OffDefRow): HTMLElement {
  const line = el("div", "tnRow odRow");
  const c = CHARACTERS[r.c];
  const name = el("span", "tnName");
  name.append(el("b", "", c?.name ?? "?"));
  line.append(
    name,
    el("span", "", pct(r.offRate, r.offHands)),
    el("span", "", pct(r.offMade, r.offHands)),
    el("span", "", pct(r.defSet, r.defHands)),
    el("span", "", pct(r.selfMade, r.selfHands)),
  );
  return line;
}

/** A game's table, or a note that none of its mini games is in yet. */
function gameTable(game: GameId, t: OffDefTournament): HTMLElement {
  const box = el("div", "tnGame odGame");
  const st = t[game];
  box.append(el("div", "tnGameName", `${GAME_NAMES[game]} · ${st.games.toLocaleString()} mini games`));
  if (st.games === 0) {
    box.append(el("div", "tnNote", "None played yet."));
    return box;
  }
  const head = el("div", "tnRow tnHeadRow odRow");
  head.append(...["Character", "Bids", "Made", "Sets", "Self"].map((h) => el("span", "", h)));
  box.append(head, ...offDefRows(st).map(row));
  return box;
}

/** The test's tables for the games it plays, with what each column means. */
export function offDefBoard(t: OffDefTournament, games: readonly GameId[]): HTMLElement[] {
  const key = el(
    "div",
    "tnNote",
    "Bids: how often its offense bids at all. Made: its bids made against the other character's defense. Sets: the other character's bids it sets on defense. Self: its bids made against its own defense.",
  );
  return [key, ...games.map((g) => gameTable(g, t))];
}
