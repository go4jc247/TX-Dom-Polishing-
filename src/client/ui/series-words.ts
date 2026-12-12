// What the end of a Texas Moon game says about a best-of match (John, 2026-12-11), and the choices it offers: the
// tally of games won, who won the match, a best-of on offer and who it waits for, and the button to offer or agree to
// the next one. The room keeps the match and decides when it starts (src/host/series.ts); this only words it.

import type { Seat } from "../../engine/seats.ts";
import type { RoomInfo } from "../../protocol/messages.ts";
import { nameOf } from "./hud.ts";

export interface SeriesCard {
  readonly lines: readonly string[];
  /** The button that offers or agrees to a best-of ("Best of 3", "Agree"); null when there is none to tap. */
  readonly offer: string | null;
  /** The button that turns the offer down ("No thanks", or "Cancel" once you agreed); null with none on offer. */
  readonly decline: string | null;
  /** A match is on and not yet won: the next game is the next of the match. */
  readonly nextGame: boolean;
}

const bestOf = (target: number): number => 2 * target - 1;

/** The end of a game's words about the best-of match, for the player in `me`; null outside Texas Moon. */
export function seriesCard(room: RoomInfo | null, me: Seat): SeriesCard | null {
  if (room === null || room.game !== "moon") return null;
  const name = (seat: Seat): string => nameOf(seat, me, room.seats[seat]);
  const { series, offer } = room;
  const champion = series === null ? -1 : series.wins.findIndex((w) => w >= series.target);
  const lines = series === null ? [] : tallyLines(series, champion, me, name);
  const nextGame = series !== null && champion === -1;
  if (offer !== null)
    return { lines: [...lines, ...offerLines(room, me, offer, name)], ...offerButtons(offer, me), nextGame };
  const target = series === null ? 2 : champion === -1 ? null : series.target + 1;
  return { lines, offer: target === null ? null : `Best of ${bestOf(target)}`, decline: null, nextGame };
}

type Offer = NonNullable<RoomInfo["offer"]>;
type Match = NonNullable<RoomInfo["series"]>;

/** The games each player has won, and who won the match once someone has (`champion`, else -1). */
function tallyLines(series: Match, champion: number, me: Seat, name: (seat: Seat) => string): string[] {
  const games = bestOf(series.target);
  const tally = series.wins.map((w, seat) => `${name(seat as Seat)} ${w}`).join(" · ");
  const lines = [`Best of ${games}: ${tally}`];
  if (champion !== -1)
    lines.push(`${name(champion as Seat)} ${champion === me ? "win" : "wins"} the best of ${games}!`);
  return lines;
}

/** Who still has to agree: each player at the table who is connected and not covered by a bot. */
function waitingFor(room: RoomInfo, offer: Offer): Seat[] {
  return room.seats.flatMap((info, seat) =>
    info.kind === "human" && info.connected && !info.covered && !offer.agreed.includes(seat as Seat)
      ? [seat as Seat]
      : [],
  );
}

function offerLines(room: RoomInfo, me: Seat, offer: Offer, name: (seat: Seat) => string): string[] {
  const games = bestOf(offer.target);
  if (!offer.agreed.includes(me)) return [`${offer.agreed.map(name).join(" and ")} would like the best of ${games}.`];
  const waiting = waitingFor(room, offer).map(name);
  return [`Best of ${games}: waiting for ${waiting.join(" and ")} to agree…`];
}

function offerButtons(offer: Offer, me: Seat): Pick<SeriesCard, "offer" | "decline"> {
  return offer.agreed.includes(me) ? { offer: null, decline: "Cancel" } : { offer: "Agree", decline: "No thanks" };
}
