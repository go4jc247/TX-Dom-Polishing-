// A seed from everything a seat's view shows, so a bot's choices are random-looking but the same view always gets the
// same move: no clock, no Math.random.

import type { Seed } from "../rng.ts";
import type { SeatView } from "../t42/view.ts";

/** A seed from everything the view shows this seat: its hand and the hand's public history. */
export function seedOf(view: SeatView): Seed {
  const text = JSON.stringify([view.seat, view.handNo, view.hand, view.bids, view.tricks, view.trick, view.marks]);
  const words = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b].map((basis) => {
    let hash = basis;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
    return hash >>> 0;
  });
  return [words[0] ?? 0, words[1] ?? 0, words[2] ?? 0, words[3] ?? 0];
}
