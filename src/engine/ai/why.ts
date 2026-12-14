// Why a bot moved as it did (John, 2026-12-13: "log the reason why ... a basic reason and an advanced reason", to see
// whether the bots play logically and tune them). While a move is worked out under `explained`, the bot's choices
// note each step: a plain sentence, and the numbers behind it (the options it weighed, their chances or scores).
// Outside `explained` a note costs nothing: `noting()` is false, so no detail is built. Bots hold no state, so the
// notes are the only thing kept, and only for the call being explained.

import type { Contract } from "../core/contract.ts";
import type { Bid } from "../t42/bidding.ts";
import type { Tile } from "../tiles.ts";

/** One step of a bot's thinking: what it did in words, and the numbers behind it. */
export interface WhyStep {
  readonly basic: string;
  readonly detail: Readonly<Record<string, unknown>>;
}

/** Why a bot made a move: the steps in one line (basic), and each step with its numbers (advanced). */
export interface Why {
  readonly basic: string;
  readonly advanced: readonly WhyStep[];
}

let open: WhyStep[] | null = null;

/** How deep the bot is in moves it imagines (`quietly`). */
let imagined = 0;

/**
 * Whether the bot is thinking through imagined moves now: a layout played out to judge a widow trade, say. A choice
 * too slow to repeat in every move of every layout (the Moon throw's own play-outs) is skipped there.
 */
export function imagining(): boolean {
  return imagined > 0;
}

/** Whether a move is being explained now: build a note's detail only then. */
export function noting(): boolean {
  return open !== null;
}

/** Notes a step of the move being explained; nothing while none is. */
export function note(basic: string, detail: Readonly<Record<string, unknown>> = {}): void {
  open?.push({ basic, detail });
}

/** Runs `choose`, keeping the notes its choices make: its result, and why. */
export function explained<T>(choose: () => T): { readonly result: T; readonly why: Why } {
  const outer = open;
  const steps: WhyStep[] = [];
  open = steps;
  try {
    const result = choose();
    return { result, why: { basic: steps.map((s) => s.basic).join(" · "), advanced: steps } };
  } finally {
    open = outer;
  }
}

/**
 * Runs `imagine` without noting: the bot thinking through moves it imagines (a layout played out, a deal it weighs)
 * rather than the move it makes.
 */
export function quietly<T>(imagine: () => T): T {
  const outer = open;
  open = null;
  imagined += 1;
  try {
    return imagine();
  } finally {
    open = outer;
    imagined -= 1;
  }
}

/** A tile as players say it: "6-4". */
export function tileWord(t: Tile): string {
  return `${t[0]}-${t[1]}`;
}

/** A contract as players say it: "4s", "doubles", "no trump", "Nello". */
export function contractWord(c: Contract): string {
  switch (c.kind) {
    case "pip":
      return `${c.pip}s`;
    case "doubles":
      return "doubles";
    case "noTrump":
      return "no trump";
    case "nello":
      return "Nello";
  }
}

/** A Texas 42 or Tennessee 51 bid as players say it: points, or marks ("2x"), Nello as "Low". */
export function bidWord(b: Bid): string {
  const marks = b.marks > 1 ? `${b.marks}x` : "";
  if (b.nello) return marks === "" ? "Low" : `${marks} Low`;
  return marks === "" ? String(b.points) : marks;
}

/** A chance as a whole percent. */
export function percent(chance: number): string {
  return `${Math.round(chance * 100)}%`;
}

/** A number kept short for the log: three decimals. */
export function short(n: number): number {
  return Math.round(n * 1000) / 1000;
}
