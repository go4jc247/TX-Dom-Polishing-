// Every setting the server has, in one place: where it listens, where it keeps rooms and finds the built client, its
// rate limits and socket limits, and the room pacing. A few can be set from the environment; the rest are fixed here.

import { isIP } from "node:net";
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

/**
 * Where a client's address (which the entry rate limit is kept by) comes from:
 * - `cloudflare-tunnel`: Cloudflare's `CF-Connecting-IP` when the socket is loopback (`cloudflared` on the same
 *   machine), else the socket's address.
 * - `x-forwarded-for`: the right-most `X-Forwarded-For` entry, the one the hosting service's proxy added (the entries
 *   left of it are whatever the client sent), else the socket's address.
 * - `socket`: the socket's address, for a server players reach directly.
 */
export const CLIENT_ADDRESS_SOURCES = ["cloudflare-tunnel", "x-forwarded-for", "socket"] as const;
export type ClientAddressSource = (typeof CLIENT_ADDRESS_SOURCES)[number];

function isClientAddressSource(value: string): value is ClientAddressSource {
  return (CLIENT_ADDRESS_SOURCES as readonly string[]).includes(value);
}

type Env = Readonly<Record<string, string | undefined>>;

export interface ServerConfig {
  /** The address it listens on: 127.0.0.1 behind a tunnel on the same machine, 0.0.0.0 on a hosting service. */
  readonly host: string;
  readonly clientAddress: ClientAddressSource;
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
export const DEFAULT_HOST = "127.0.0.1";
export const DEFAULT_CLIENT_ADDRESS: ClientAddressSource = "cloudflare-tunnel";

// Each setting read from the environment is checked as it is read: a value that isn't allowed stops the start, rather
// than the server running on a guess.

function portOf(env: Env): number {
  const port = Number(env.PORT ?? DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65_535) throw new Error(`PORT must be a port number: ${env.PORT}`);
  return port;
}

function hostOf(env: Env): string {
  const host = env.HOST ?? DEFAULT_HOST;
  if (isIP(host) === 0) throw new Error(`HOST must be an IP address to listen on, like 127.0.0.1 or 0.0.0.0: ${host}`);
  return host;
}

function clientAddressOf(env: Env): ClientAddressSource {
  const source = env.TX_DOM_CLIENT_ADDRESS ?? DEFAULT_CLIENT_ADDRESS;
  if (isClientAddressSource(source)) return source;
  throw new Error(`TX_DOM_CLIENT_ADDRESS must be one of ${CLIENT_ADDRESS_SOURCES.join(", ")}: ${source}`);
}

/**
 * The settings, with PORT, HOST, TX_DOM_CLIENT_ADDRESS, TX_DOM_DATA and TX_DOM_DIST from `env`; relative paths are
 * taken from `cwd`.
 */
export function loadConfig(env: Env, cwd: string): ServerConfig {
  return {
    host: hostOf(env),
    clientAddress: clientAddressOf(env),
    port: portOf(env),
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
