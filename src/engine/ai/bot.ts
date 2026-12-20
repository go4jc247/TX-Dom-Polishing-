// A computer player. It sees exactly what a person in its seat would see (a SeatView) and answers with one of the
// moves listed in that view, so a bot can never cheat or make an illegal move. The same view always gets the same
// move: bots hold no state and use no randomness, which keeps games replayable from their event log. Given a
// partnership game's view (Texas 42, Tennessee 51) it answers with that game's move; given any game's (Texas Moon's bot
// is ai/moon/player.ts), with any.

import type { Tile } from "../tiles.ts";
import type { Bid } from "../t42/bidding.ts";
import { nelloChoices } from "../t42/bidding.ts";
import type { Contract } from "../core/contract.ts";
import type { ContractMove } from "../t42/moves.ts";
import type { Action } from "../t42/state.ts";
import type { SeatView } from "../t42/view.ts";
import type { Action as AnyAction, SeatView as AnyView } from "../games.ts";
import type { MoonAction } from "../moon/state.ts";
import type { MoonView } from "../moon/view.ts";
import { TN51 } from "../tn51/ruleset.ts";
import type { HandJudge } from "./bidding.ts";
import { chooseBid, chooseContract } from "./bidding.ts";
import { know } from "./knowledge.ts";
import { moonMove } from "./moon/player.ts";
import { nelloPlay } from "./nello.ts";
import { searchPlay } from "./search-play.ts";
import { auctionBid, auctionContract } from "./auction.ts";
import { T42_CHANCES } from "./t42/chance-model.ts";
import type { PlayStrategy } from "./play.ts";
import { callsForDouble, tablePlay, trumpPlay } from "./play.ts";
import { readLead } from "./lead-read.ts";
import type { Player } from "./player.ts";
import { movesBy } from "./player.ts";
import type { Skills } from "./character.ts";
import { asCharacter, skills } from "./character.ts";
import { asCharacterWould } from "./character-moves.ts";
import { characterOf } from "./characters.ts";
import { chooseOpponentOut } from "./sit-out.ts";
import { TN51_BIDDING } from "./tn51/weights.ts";
import type { Why } from "./why.ts";
import { explained, note } from "./why.ts";

function strategyFor(c: Contract): PlayStrategy {
  return c.kind === "nello" ? nelloPlay : trumpPlay;
}

function bidAction(judge: HandJudge, view: SeatView): Action | null {
  const bids = view.legal.flatMap((a): Bid[] => (a.type === "bid" ? [a.bid] : []));
  const { seatRing } = judge.rules;
  const high = view.high;
  const teamHigh = high !== null && seatRing.sideOf(high.seat) === seatRing.sideOf(view.seat) ? high.bid : null;
  const bid = chooseBid(judge, view.hand, bids, teamHigh, nelloChoices(view.options));
  if (bid !== null) return { type: "bid", bid };
  return view.legal.find((a) => a.type === "pass") ?? null;
}

/**
 * The contract most likely to make the winning bid. Where a Nello is offered once per opponent the bidder may sit out
 * (Tennessee 51), the opponent is picked by `chooseOpponentOut`.
 */
function contractAction(judge: HandJudge, view: SeatView): Action | null {
  const moves = view.legal.filter((a): a is ContractMove => a.type === "contract");
  const bid = view.high?.bid ?? null;
  if (moves.length === 0 || bid === null) return null;
  const contract = chooseContract(
    judge,
    view.hand,
    moves.map((m) => m.contract),
    bid,
  );
  const named = JSON.stringify(contract);
  const opponents = moves.flatMap((m) =>
    m.opponentOut !== undefined && JSON.stringify(m.contract) === named ? [m.opponentOut] : [],
  );
  if (opponents.length === 0) return { type: "contract", contract };
  return { type: "contract", contract, opponentOut: chooseOpponentOut(view, opponents) };
}

function playAction(view: SeatView): Action | null {
  if (view.legal.some((a) => a.type === "callDouble")) {
    const call = callsForDouble(view.hand, view.contract);
    note(call ? "Called for the double: it doesn't hold the trump double" : "Did not call: it holds the trump double");
    return { type: "callDouble", call };
  }
  const layDown = view.legal.find((a) => a.type === "layDown");
  if (layDown !== undefined) {
    note("Laid down: every trick left is sure");
    return layDown;
  }
  const tiles = view.legal.flatMap((a): Tile[] => (a.type === "play" ? [a.tile] : []));
  if (tiles.length === 0) return null;
  const k = know(view);
  return { type: "play", tile: strategyFor(k.contract).choose(k, tiles) };
}

/**
 * Tennessee 51's play: the bidder's leads read from the table (lead-read.ts), its team-mates signalling their doubles
 * (play.ts's signalPlay); the old play otherwise. Nello is played as before.
 */
function tn51Play(view: SeatView): Action | null {
  if (view.contract === null || view.contract.kind === "nello") return playAction(view);
  if (!view.legal.every((a) => a.type === "play")) return playAction(view);
  const read = skills().trump >= 6 && skills().look >= 4 ? readLead(view) : null;
  if (read !== null && view.legal.some((a) => a.type === "play" && a.tile === read))
    return { type: "play", tile: read };
  const tiles = view.legal.flatMap((a): Tile[] => (a.type === "play" ? [a.tile] : []));
  if (tiles.length === 0) return null;
  return { type: "play", tile: tablePlay(view.options).choose(know(view), tiles) };
}

/** Texas 42's play: trump hands by sampling deals and solving them (search-play.ts, R-042); Nello by the old play. */
function t42Play(view: SeatView): Action | null {
  return searchPlay(view) ?? playAction(view);
}

/**
 * A partnership game's bot, judging hands by `judge` and playing by `play`; everything after the contract reads the
 * game from the view.
 */
function partnershipPlayer(judge: HandJudge, play: Player["play"]): Player {
  return { bid: (view) => bidAction(judge, view), contract: (view) => contractAction(judge, view), play };
}

/** Texas 42's bot: bids by expected marks (auction.ts, R-042), names the likeliest contract, plays by search. */
const T42_PLAYER: Player = {
  bid: (view) => {
    const bid = auctionBid(T42_CHANCES, view);
    return bid !== null ? { type: "bid", bid } : (view.legal.find((a) => a.type === "pass") ?? null);
  },
  contract: (view) => {
    const choices = view.legal.flatMap((a) => (a.type === "contract" ? [a.contract] : []));
    const contract = auctionContract(T42_CHANCES, view, choices);
    return contract === null ? null : { type: "contract", contract };
  },
  play: t42Play,
};

/**
 * Each partnership game's bot. Texas 42 bids by expected marks and plays its trump hands by search; Tennessee 51 (36
 * tiles, more than the solver takes) judges hands by its fitted weights and plays by the old play.
 */
const PLAYERS: { readonly [Game in SeatView["game"]]: Player } = {
  t42: T42_PLAYER,
  tn51: partnershipPlayer({ rules: TN51, model: TN51_BIDDING }, tn51Play),
};

/**
 * The bot's move for `view`, or null when the view lists none (it isn't this seat's turn), as the character `character`
 * plays it (characters.ts, R-098); The Professor, the full bot, when none is given.
 */
export function chooseAction(view: SeatView, character?: string | null): Action | null;
export function chooseAction(view: MoonView, character?: string | null): MoonAction | null;
export function chooseAction(view: AnyView, character?: string | null): AnyAction | null;
export function chooseAction(view: AnyView, character?: string | null): AnyAction | null {
  const who = characterOf(character);
  return chooseActionAs(view, who.name, who.skills[view.game]);
}

/** The bot's move for `view` played by a character named `name` with `skills` (the tournament's partners, R-099). */
export function chooseActionAs(view: AnyView, name: string, skills: Skills): AnyAction | null {
  return asCharacter(skills, name, () => asCharacterWould(view, fullMove(view)));
}

/**
 * `chooseActionAs`, explained (the tournament's full record, John, 2026-12-20: "add the bots' decisions, why they
 * chose"): the move, the full bot's move before the character's own touches, and why the full bot chose it. The move
 * is the same as `chooseActionAs`'s: noting only keeps the bot's words.
 */
export function chooseActionWhy(
  view: AnyView,
  name: string,
  skills: Skills,
): { readonly action: AnyAction | null; readonly full: AnyAction | null; readonly why: Why } {
  return asCharacter(skills, name, () => {
    const { result: full, why } = explained(() => fullMove(view));
    return { action: asCharacterWould(view, full), full, why };
  });
}

/** The full bot's move, before the character's own touches. */
function fullMove(view: AnyView): AnyAction | null {
  if (view.game === "moon") return moonMove(view) ?? view.legal[0] ?? null;
  return movesBy(PLAYERS[view.game], view) ?? view.legal[0] ?? null;
}

/**
 * How each game's bot plays, for the game history (John, 2026-12-13: "details about the bot"): with the app's version,
 * which says which bot it was exactly.
 */
export const BOT_PROFILES: { readonly [Game in AnyView["game"]]: string } = {
  t42: "Texas 42 bot: bids by expected marks over 96 sampled deals; plays trump hands by solving up to 32 likely deals, Nello by rules",
  tn51: "Tennessee 51 bot: bids by fitted hand weights (confident at 70%); plays by rules (pull trump, cash sure winners, give count)",
  moon: "Texas Moon bot: bids by fitted weights over the widow's futures; widow and trump by playing out 24 layouts; plays by rules",
};
