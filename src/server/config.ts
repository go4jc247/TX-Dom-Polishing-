// Every setting the server has, in one place: where it listens, where it keeps rooms and finds the built client, its
// rate limits and socket limits, and the room pacing. A few can be set from the environment; the rest are fixed here.

import { resolve } from "node:path";
import type { Pacing } from "../host/pacing.ts";
import { PACING } from "../host/pacing.ts";

/** A token bucket: up to `burst` at once, then one more every `refillMs`. */
export interface Rate {
  readonly burst: number;
  readonly refillMs: number;
}

export interface Limits {
  /** create, join and resume, per client IP: how fast anyone can open rooms or try codes. */
  readonly entry: Rate;
  /** Every message, per connection. */
  readonly messages: Rate;
  /** Chat lines, per connection. */
  readonly chat: Rate;
}

export interface ServerConfig {
  readonly host: string;
  /** 0 picks a free port (tests). */
  readonly port: number;
  /** Where rooms are saved, one JSON file each. */
  readonly dataDir: string;
  /** The built client. */
  readonly distDir: string;
  readonly pacing: Pacing;
  readonly limits: Limits;
  /** The largest message a client may send, in bytes; a bigger one closes the connection. */
  readonly maxPayload: number;
  /** How often each socket is pinged; one that hasn't answered the last ping by the next is dropped. */
  readonly pingMs: number;
  /** A client this far behind on reading (bytes queued) is dropped rather than queued for without end. */
  readonly maxBuffered: number;
  /** How long changes to a room collect before its file is written. */
  readonly saveDelayMs: number;
}

export const DEFAULT_PORT = 8152;

/** The settings, with PORT, TX_DOM_DATA and TX_DOM_DIST from `env`; relative paths are taken from `cwd`. */
export function loadConfig(env: Readonly<Record<string, string | undefined>>, cwd: string): ServerConfig {
  const port = Number(env.PORT ?? DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65_535) throw new Error(`PORT must be a port number: ${env.PORT}`);
  return {
    host: "127.0.0.1",
    port,
    dataDir: resolve(cwd, env.TX_DOM_DATA ?? "data"),
    distDir: resolve(cwd, env.TX_DOM_DIST ?? "dist"),
    pacing: PACING,
    limits: {
      entry: { burst: 10, refillMs: 6_000 },
      messages: { burst: 40, refillMs: 100 },
      chat: { burst: 5, refillMs: 2_000 },
    },
    maxPayload: 4_096,
    pingMs: 25_000,
    maxBuffered: 1_000_000,
    saveDelayMs: 500,
  };
}
