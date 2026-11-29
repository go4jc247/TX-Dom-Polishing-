// What a real server refuses: messages too fast, bad frames, oversize messages, other WebSocket paths, and HTTP
// requests outside the built client.

import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { request } from "node:http";
import type { IncomingMessage } from "node:http";
import { connect } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import type { Limits } from "../../../src/server/config.ts";
import { live, LOOSE, WsClient } from "./live.ts";

const NEVER = 3_600_000;

function tight(over: Partial<Limits>): Limits {
  return { ...LOOSE, ...over };
}

test("create, join and resume are limited per client address, across connections", async (t: TestContext) => {
  const server = await live(t, {
    limits: tight({ entry: { burst: 2, refillMs: NEVER } }),
  });
  const tries = [await WsClient.open(server.url), await WsClient.open(server.url), await WsClient.open(server.url)];
  for (const c of tries) c.say({ t: "join", code: "BCDFG", name: "Ann" });
  const reasons = await Promise.all(tries.map(async (c) => (await c.wait("error")).reason));
  assert.deepEqual(reasons, ["noRoom", "noRoom", "tooFast"]);
});

test("behind the tunnel, the address is the one Cloudflare passes on", async (t: TestContext) => {
  const server = await live(t, {
    limits: tight({ entry: { burst: 1, refillMs: NEVER } }),
  });
  const ann = await WsClient.open(server.url, "/ws", {
    "cf-connecting-ip": "203.0.113.1",
  });
  const bea = await WsClient.open(server.url, "/ws", {
    "cf-connecting-ip": "203.0.113.2",
  });
  for (const c of [ann, bea]) c.say({ t: "join", code: "BCDFG", name: "Ann" });
  assert.equal((await ann.wait("error")).reason, "noRoom");
  assert.equal((await bea.wait("error")).reason, "noRoom");
});

test("chat is limited per connection", async (t: TestContext) => {
  const server = await live(t, {
    limits: tight({ chat: { burst: 2, refillMs: NEVER } }),
  });
  const ann = await WsClient.open(server.url);
  ann.say({ t: "create", name: "Ann", options: DEFAULT_OPTIONS });
  ann.say({ t: "chat", text: "one" });
  ann.say({ t: "chat", text: "two" });
  ann.say({ t: "chat", text: "three" });
  assert.equal((await ann.wait("error", (e) => e.reason === "tooFast")).reason, "tooFast");
});

test("text that isn't JSON, and binary frames, are refused without closing the connection", async (t: TestContext) => {
  const server = await live(t);
  const ann = await WsClient.open(server.url);
  ann.ws.send("{ not json");
  ann.ws.send(Buffer.from([1, 2, 3]));
  await ann.wait("error", () => ann.all("error").length === 2);
  assert.deepEqual(
    ann.all("error").map((e) => e.reason),
    ["badMessage", "badMessage"],
  );
  assert.equal(ann.ws.readyState, ann.ws.OPEN);
});

test("a message over the size limit closes the connection", async (t: TestContext) => {
  const server = await live(t, { maxPayload: 100 });
  const ann = await WsClient.open(server.url);
  ann.say({ t: "chat", text: "x".repeat(200) });
  assert.equal(await ann.closed, 1009);
});

/** Sends a WebSocket upgrade for `path` exactly as written; resolves once the server has closed the socket. */
function rawUpgrade(url: string, path: string): Promise<void> {
  const [host = "", port = ""] = url.split(":");
  return new Promise((done, fail) => {
    const socket = connect(Number(port), host, () => {
      socket.write(
        `GET ${path} HTTP/1.1\r\nHost: ${url}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n` +
          "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n",
      );
    });
    socket.on("error", fail);
    socket.on("close", () => done());
    socket.resume();
  });
}

test("WebSockets are only taken at /ws, and odd upgrade paths don't stop the server", async (t: TestContext) => {
  const server = await live(t);
  await assert.rejects(WsClient.open(server.url, "/other"));
  for (const path of ["//x:99999/ws", "//[", "//%zz", "/ws/../other"]) await rawUpgrade(server.url, path);
  const still = await WsClient.open(server.url, "/ws?v=1");
  still.say({ t: "create", name: "Ann", options: DEFAULT_OPTIONS });
  await still.wait("joined");
  assert.equal(await rawStatus(server.url, "/index.html"), 200);
});

test("the page is never cached, hashed bundles are cached for good", async (t: TestContext) => {
  const server = await live(t);
  const page = await fetch(`http://${server.url}/`);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get("cache-control"), "no-cache");
  assert.match(await page.text(), /<title>42<\/title>/);
  const bundle = await fetch(`http://${server.url}/assets/main-AB23CD45.js`);
  assert.equal(bundle.status, 200);
  assert.match(bundle.headers.get("cache-control") ?? "", /immutable/);
  await bundle.arrayBuffer();
});

test("a load that sends the file's tag back gets a bare 304 until the file changes", async (t: TestContext) => {
  const server = await live(t);
  const first = await fetch(`http://${server.url}/`);
  const etag = first.headers.get("etag") ?? "";
  await first.arrayBuffer();
  assert.match(etag, /^W\/"/);
  const again = await fetch(`http://${server.url}/`, { headers: { "if-none-match": etag } });
  assert.equal(again.status, 304);
  assert.equal(again.headers.get("cache-control"), "no-cache");
  assert.equal(await again.text(), "");
  writeFileSync(join(server.config.distDir, "index.html"), "<!doctype html><title>43</title>");
  const changed = await fetch(`http://${server.url}/`, { headers: { "if-none-match": etag } });
  assert.equal(changed.status, 200);
  assert.match(await changed.text(), /<title>43<\/title>/);
});

test("a HEAD gets the headers and length without the body, and an empty file is served empty", async (t: TestContext) => {
  const server = await live(t);
  writeFileSync(join(server.config.distDir, "index.html"), "<!doctype html>");
  const head = await fetch(`http://${server.url}/`, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("content-length"), "15");
  assert.equal(await head.text(), "");
  writeFileSync(join(server.config.distDir, "empty.json"), "");
  const empty = await fetch(`http://${server.url}/empty.json`);
  assert.equal(empty.status, 200);
  assert.equal(empty.headers.get("content-length"), "0");
  assert.equal(await empty.text(), "");
});

/** The status of a GET for `path` sent exactly as written (fetch would tidy away the dot segments). */
function rawStatus(url: string, path: string): Promise<number> {
  const [host = "", port = ""] = url.split(":");
  return new Promise((done, fail) => {
    const req = request({ host, port: Number(port), path, method: "GET" }, (res: IncomingMessage) => {
      res.resume();
      done(res.statusCode ?? 0);
    });
    req.on("error", fail);
    req.end();
  });
}

test("hidden files, paths outside the folder and other methods are refused", async (t: TestContext) => {
  const server = await live(t);
  const outside = [
    "/../secret.js",
    "/%2e%2e/secret.js",
    "/..%2fsecret.js",
    "/..%5csecret.js",
    "/assets/../../secret.js",
  ];
  assert.equal(await rawStatus(server.url, "/index.html"), 200);
  for (const path of ["/.env", "/missing.js", ...outside]) assert.equal(await rawStatus(server.url, path), 404, path);
  const post = await fetch(`http://${server.url}/`, {
    method: "POST",
    body: "x",
  });
  assert.equal(post.status, 405);
  await post.arrayBuffer();
});
