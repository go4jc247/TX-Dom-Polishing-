// The Texas Moon bid winner's widow and trump, by playing them out (John, 2026-12-11: "the AI should consider multiple
// trumps per hand and no trump and calculate the odds before deciding"). The bidding formula alone rated no trump too
// high: with 64 00 54 55 33 41 and the 6-6 from the widow it called no trump at 5 tricks (39% on new deals) where fours
// made 97%. So the formula now only shortlists plans, a plan being a tile to trade for the widow (or none) and a trump;
// each shortlisted plan is played to the end by the bots on the same sampled layouts of the hidden tiles, and the plan
// that makes the bid most often is taken. The layouts are drawn from a seed made from the view, so the same view always
// gets the same answer.

import { skills } from "../character.ts";
import type { Contract } from "../../core/contract.ts";
import { applyMoon } from "../../moon/game.ts";
import type { MoonAction, MoonState } from "../../moon/state.ts";
import type { MoonView } from "../../moon/view.ts";
import { moonView } from "../../moon/view.ts";
import type { RngState, Seed } from "../../rng.ts";
import { seedRng, shuffle } from "../../rng.ts";
import type { Seat } from "../../seats.ts";
import type { Tile } from "../../tiles.ts";
import { MOON_SET } from "../../tiles.ts";
import { moonPlayMove } from "./play.ts";
import { contractWord, note, noting, quietly, tileWord } from "../why.ts";

/** A plan: the tile traded for the widow (null to keep the hand, or once the widow is settled) and the trump. */
export interface Plan {
  readonly give: Tile | null;
  readonly contract: Contract;
}

/** Plans played out per decision, best by the formula first, and layouts each is played on. */
export const SHORTLIST = 6;
export const LAYOUTS = 24;

/** A seed from everything the bid winner's view shows. */
function seedOf(view: MoonView): Seed {
  const text = JSON.stringify([view.seat, view.handNo, view.hand, view.widow, view.bids, view.scores, view.phase]);
  const words = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b].map((basis) => {
    let hash = basis;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
    return hash >>> 0;
  });
  return [words[0] ?? 0, words[1] ?? 0, words[2] ?? 0, words[3] ?? 0];
}

/** A whole state the view could have come from: the hidden tiles dealt to the other seats as they count. */
function layout(view: MoonView, rng: RngState): [MoonState, RngState] {
  const seen = [...view.hand, ...(view.widow === null ? [] : [view.widow])];
  const [hidden, next] = shuffle(
    MOON_SET.filter((t) => !seen.includes(t)),
    rng,
  );
  let at = 0;
  const hands = view.handCounts.map((count, seat) =>
    seat === view.seat ? view.hand : hidden.slice(at, (at += count)),
  );
  // The view without what only one seat sees: the deal's hands take their place.
  const rest = Object.fromEntries(
    Object.entries(view).filter(([key]) => !["seat", "hand", "handCounts", "legal", "widow"].includes(key)),
  );
  const widow = view.widow;
  const state = { ...rest, hands, widow: widow ?? hidden[at] ?? "00" } as unknown as MoonState;
  return [state, next];
}

const step = (state: MoonState, seat: Seat, action: MoonAction): MoonState | null => {
  const applied = applyMoon(state, seat, action);
  return applied.ok ? applied.state : null;
};

/** `start` with the plan's widow trade and trump made, ready to play; null if either was refused. */
function settled(start: MoonState, seat: Seat, plan: Plan): MoonState | null {
  const traded =
    start.phase === "widow"
      ? step(start, seat, plan.give === null ? { type: "keep" } : { type: "swap", tile: plan.give })
      : start;
  return traded?.phase === "contract" ? step(traded, seat, { type: "contract", contract: plan.contract }) : traded;
}

/** Whether the bid winner, `seat`, makes the bid on `state` with `plan`, the bots playing every tile. */
function makes(start: MoonState, seat: Seat, plan: Plan): boolean {
  let state = settled(start, seat, plan);
  while (state?.phase === "play") {
    const view = moonView(state, state.turn);
    const move = quietly(() => moonPlayMove(view)) ?? view.legal[0];
    state = move === undefined ? null : step(state, state.turn, move);
  }
  return state?.result?.made === true;
}

/** Of `plans` (best by the formula first), the one that makes the bid on the most sampled layouts; the first on a tie. */
export function bestPlan(view: MoonView, plans: readonly Plan[]): Plan | undefined {
  const [first] = plans;
  if (plans.length < 2 || skills().look <= 4) return first;
  const made = plans.map(() => 0);
  let rng = seedRng(seedOf(view));
  for (let n = 0; n < LAYOUTS; n++) {
    const [state, next] = layout(view, rng);
    rng = next;
    plans.forEach((plan, i) => (made[i] = (made[i] ?? 0) + (makes(state, view.seat, plan) ? 1 : 0)));
  }
  let best = 0;
  made.forEach((m, i) => {
    if (m > (made[best] ?? 0)) best = i;
  });
  if (noting())
    note(`Played out ${LAYOUTS} likely layouts for each plan`, {
      plans: plans.map((p, i) => ({
        give: p.give === null ? null : tileWord(p.give),
        contract: contractWord(p.contract),
        made: `${made[i] ?? 0}/${LAYOUTS}`,
      })),
    });
  return plans[best];
}
