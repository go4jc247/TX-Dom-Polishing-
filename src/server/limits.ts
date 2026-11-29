// Rate limits for client messages, as token buckets keyed by client address or connection. An IPv6 client is keyed by
// its /64 network, the block one home or phone line is given, so it can't dodge the limit by changing address inside
// it. Time comes in as a function, so tests step it by hand. Keys whose bucket has filled again are forgotten, since a
// full bucket is the same as none.

import { isIPv6 } from "node:net";
import type { Limits, Rate } from "./config.ts";

/** An IPv6 address's eight groups as four hex digits each; a trailing dotted IPv4 part becomes the last two. */
function groupsOf(address: string): string[] {
  const hex = address.replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/, (_, a: string, b: string, c: string, d: string) => {
    const [w = 0, x = 0, y = 0, z = 0] = [a, b, c, d].map(Number);
    return `${((w << 8) | x).toString(16)}:${((y << 8) | z).toString(16)}`;
  });
  const [head = "", tail] = hex.split("::");
  const left = head === "" ? [] : head.split(":");
  const right = tail === undefined || tail === "" ? [] : tail.split(":");
  const zeros = tail === undefined ? [] : Array<string>(8 - left.length - right.length).fill("0");
  return [...left, ...zeros, ...right].map((g) => g.padStart(4, "0"));
}

/**
 * The key a client address is limited by: an IPv4 address as it is (also when written as IPv4-mapped IPv6), an IPv6
 * address by its /64 network. A zone id (`%eth0`) is dropped.
 */
export function addressKey(ip: string): string {
  const address = (ip.split("%")[0] ?? "").toLowerCase();
  if (!isIPv6(address)) return address;
  const groups = groupsOf(address);
  if (groups.slice(0, 5).every((g) => g === "0000") && groups[5] === "ffff") {
    const v4 = groups.slice(6).flatMap((g) => [parseInt(g.slice(0, 2), 16), parseInt(g.slice(2), 16)]);
    return v4.join(".");
  }
  return `${groups.slice(0, 4).join(":")}::/64`;
}

interface Level {
  readonly tokens: number;
  readonly at: number;
}

export class RateLimiter {
  readonly #rate: Rate;
  readonly #now: () => number;
  readonly #levels = new Map<string, Level>();

  constructor(rate: Rate, now: () => number) {
    this.#rate = rate;
    this.#now = now;
  }

  /** How many keys have a bucket that is not full. */
  get size(): number {
    return this.#levels.size;
  }

  /** Takes one from `key`'s bucket; false (and nothing taken) when it is empty. */
  take(key: string): boolean {
    const now = this.#now();
    const tokens = this.#tokens(key, now);
    if (tokens < 1) return false;
    this.#levels.set(key, { tokens: tokens - 1, at: now });
    return true;
  }

  forget(key: string): void {
    this.#levels.delete(key);
  }

  /** Forgets every key whose bucket has filled again. */
  prune(): void {
    const now = this.#now();
    for (const key of this.#levels.keys()) if (this.#tokens(key, now) >= this.#rate.burst) this.#levels.delete(key);
  }

  #tokens(key: string, now: number): number {
    const level = this.#levels.get(key);
    if (level === undefined) return this.#rate.burst;
    return Math.min(this.#rate.burst, level.tokens + (now - level.at) / this.#rate.refillMs);
  }
}

const ENTRY_TYPES: ReadonlySet<unknown> = new Set(["create", "join", "resume"]);

function typeOf(raw: unknown): unknown {
  return typeof raw === "object" && raw !== null ? (raw as { readonly t?: unknown }).t : undefined;
}

/** The server's limits together: one call per message says whether it may go on to the room. */
export class MessageLimits {
  readonly #entry: RateLimiter;
  readonly #messages: RateLimiter;
  readonly #chat: RateLimiter;

  constructor(limits: Limits, now: () => number) {
    this.#entry = new RateLimiter(limits.entry, now);
    this.#messages = new RateLimiter(limits.messages, now);
    this.#chat = new RateLimiter(limits.chat, now);
  }

  /** Whether the message `raw` from connection `conn` at address `ip` is within the limits; counts it if so. */
  allow(ip: string, conn: string, raw: unknown): boolean {
    if (!this.#messages.take(conn)) return false;
    const t = typeOf(raw);
    if (ENTRY_TYPES.has(t)) return this.#entry.take(addressKey(ip));
    if (t === "chat") return this.#chat.take(conn);
    return true;
  }

  /** The connection closed. Its address keeps its entry bucket, so reconnecting doesn't refill it. */
  closed(conn: string): void {
    this.#messages.forget(conn);
    this.#chat.forget(conn);
  }

  prune(): void {
    this.#entry.prune();
    this.#messages.prune();
    this.#chat.prune();
  }
}
