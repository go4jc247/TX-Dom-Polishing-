// The server: HTTP for the built client, and a WebSocket at /ws for play. Each socket gets a session from the room
// registry; its text frames are parsed as JSON and checked against the rate limits before the session sees them.
// Sockets are pinged so dead ones are dropped (their players get the grace period), and a client that stops reading is
// dropped rather than queued for without end.

import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { isIP } from "node:net";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import type { RawData } from "ws";
import type { ServerMessage } from "../protocol/messages.ts";
import type { Connection } from "../host/room.ts";
import { refuse } from "../host/room.ts";
import type { Rooms } from "../host/rooms.ts";
import type { Log } from "../host/sources.ts";
import type { ClientAddressSource, ServerConfig } from "./config.ts";
import { MessageLimits } from "./limits.ts";
import { serveStatic } from "./static-files.ts";

export interface ServerDeps {
  readonly rooms: Rooms;
  /** Milliseconds, for the rate limits. */
  readonly now: () => number;
  readonly log: Log;
}

export interface RunningServer {
  /** The port it listens on (the one picked, when the config asked for 0). */
  readonly port: number;
  /** Cuts every socket and stops listening. The rooms aren't told, so a shutdown leaves them as last saved. */
  close(): Promise<void>;
}

const LOOPBACK: ReadonlySet<string> = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

/**
 * The address the proxy in front put in the header: Cloudflare's own header, or the right-most `X-Forwarded-For`
 * entry (a proxy appends the address it saw; the entries left of it come from the client, who can write anything).
 * Null when there is none, or it isn't an IP address.
 */
function proxiedIp(req: IncomingMessage, from: ClientAddressSource): string | null {
  const header = from === "cloudflare-tunnel" ? req.headers["cf-connecting-ip"] : req.headers["x-forwarded-for"];
  const entry = typeof header === "string" ? header.split(",").at(-1)?.trim() : undefined;
  return entry !== undefined && isIP(entry) !== 0 ? entry : null;
}

/**
 * The client's address, from where the settings say (`ClientAddressSource`): Cloudflare's header only when the socket
 * is loopback (the tunnel on this machine), the hosting proxy's `X-Forwarded-For` entry, or the socket's own address.
 */
export function clientIp(req: IncomingMessage, from: ClientAddressSource): string {
  const direct = req.socket.remoteAddress ?? "";
  if (from === "socket" || (from === "cloudflare-tunnel" && !LOOPBACK.has(direct))) return direct;
  return proxiedIp(req, from) ?? direct;
}

function frameText(data: RawData): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString("utf8");
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString("utf8");
  return data.toString("utf8");
}

/** A text frame's JSON, or null for a binary frame or text that isn't JSON. */
function readFrame(data: RawData, isBinary: boolean): { readonly raw: unknown } | null {
  if (isBinary) return null;
  try {
    return { raw: JSON.parse(frameText(data)) };
  } catch {
    return null;
  }
}

/** A room's link to one WebSocket. Sending hands the frame to the socket and returns; nothing calls back in. */
class Socket implements Connection {
  readonly #ws: WebSocket;
  readonly #maxBuffered: number;

  constructor(ws: WebSocket, maxBuffered: number) {
    this.#ws = ws;
    this.#maxBuffered = maxBuffered;
  }

  send(message: ServerMessage): void {
    if (this.#ws.readyState !== WebSocket.OPEN) return;
    if (this.#ws.bufferedAmount > this.#maxBuffered) this.#ws.terminate();
    else this.#ws.send(JSON.stringify(message));
  }

  close(): void {
    this.#ws.close(1000);
  }
}

class GameServer implements RunningServer {
  readonly #config: ServerConfig;
  readonly #deps: ServerDeps;
  readonly #http: Server;
  readonly #wss: WebSocketServer;
  readonly #limits: MessageLimits;
  readonly #alive = new WeakMap<WebSocket, boolean>();
  readonly #heartbeat: ReturnType<typeof setInterval>;
  #nextId = 0;
  /** Set once close() starts: sockets are cut without the rooms hearing of it, so their records stay as saved. */
  #closing = false;

  constructor(config: ServerConfig, deps: ServerDeps) {
    this.#config = config;
    this.#deps = deps;
    this.#limits = new MessageLimits(config.limits, deps.now);
    this.#wss = new WebSocketServer({ noServer: true, maxPayload: config.maxPayload });
    this.#http = createServer((req: IncomingMessage, res: ServerResponse) => serveStatic(config.distDir, req, res));
    this.#http.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => this.#upgrade(req, socket, head));
    this.#heartbeat = setInterval(() => this.#ping(), config.pingMs);
  }

  get port(): number {
    return (this.#http.address() as AddressInfo).port;
  }

  listen(): Promise<void> {
    return new Promise((done, fail) => {
      this.#http.once("error", fail);
      this.#http.listen(this.#config.port, this.#config.host, () => {
        this.#http.off("error", fail);
        done();
      });
    });
  }

  close(): Promise<void> {
    this.#closing = true;
    clearInterval(this.#heartbeat);
    for (const ws of this.#wss.clients) ws.terminate();
    this.#wss.close();
    return new Promise((done) => {
      this.#http.close(() => done());
      this.#http.closeAllConnections();
    });
  }

  #upgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    // The path is compared as text: parsing it as a URL throws on some paths, and a throw here would stop the process.
    if ((req.url ?? "").split("?")[0] !== "/ws") {
      socket.destroy();
      return;
    }
    this.#wss.handleUpgrade(req, socket, head, (ws: WebSocket) =>
      this.#connected(ws, clientIp(req, this.#config.clientAddress)),
    );
  }

  #connected(ws: WebSocket, ip: string): void {
    const id = String(this.#nextId++);
    const conn = new Socket(ws, this.#config.maxBuffered);
    const session = this.#deps.rooms.connect(conn);
    this.#alive.set(ws, true);
    ws.on("pong", () => this.#alive.set(ws, true));
    ws.on("message", (data: RawData, isBinary: boolean) => {
      if (this.#closing) return;
      const frame = readFrame(data, isBinary);
      if (frame === null) return refuse(conn, "badMessage", "a message must be JSON text");
      if (!this.#limits.allow(ip, id, frame.raw)) return refuse(conn, "tooFast", "too many messages: slow down");
      this.#guard(ws, () => session.receive(frame.raw));
    });
    ws.on("close", () => {
      this.#limits.closed(id);
      if (!this.#closing) this.#guard(ws, () => session.closed());
    });
    ws.on("error", (err: Error) => this.#deps.log(`socket ${id} from ${ip}: ${err.message}`));
  }

  /** A bug in a room is logged and drops that socket, rather than taking every other room down with the process. */
  #guard(ws: WebSocket, run: () => void): void {
    try {
      run();
    } catch (err) {
      this.#deps.log(`room error: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
      ws.terminate();
    }
  }

  #ping(): void {
    for (const ws of this.#wss.clients) {
      if (this.#alive.get(ws) !== true) {
        ws.terminate();
        continue;
      }
      this.#alive.set(ws, false);
      ws.ping();
    }
    this.#limits.prune();
  }
}

/** Starts listening; resolves once the port is open. */
export async function startServer(config: ServerConfig, deps: ServerDeps): Promise<RunningServer> {
  const server = new GameServer(config, deps);
  await server.listen();
  return server;
}
