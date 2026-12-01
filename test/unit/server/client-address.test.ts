// Where the client's address comes from, in each TX_DOM_CLIENT_ADDRESS mode: the address the entry rate limit is kept
// by, so a forged header must not give a client a fresh address.

import assert from "node:assert/strict";
import { IncomingMessage } from "node:http";
import type { IncomingHttpHeaders } from "node:http";
import { Socket } from "node:net";
import { test } from "node:test";
import { clientIp } from "../../../src/server/server.ts";

/** A request as the server sees it: from `remoteAddress`, with `headers` (names in lower case, as Node gives them). */
function request(remoteAddress: string, headers: IncomingHttpHeaders = {}): IncomingMessage {
  const socket = new Socket();
  Object.defineProperty(socket, "remoteAddress", { value: remoteAddress });
  const req = new IncomingMessage(socket);
  req.headers = headers;
  return req;
}

test("cloudflare-tunnel: through the tunnel on this machine, the address is Cloudflare's header", () => {
  const req = request("127.0.0.1", { "cf-connecting-ip": "203.0.113.1" });
  assert.equal(clientIp(req, "cloudflare-tunnel"), "203.0.113.1");
  assert.equal(clientIp(request("::1", { "cf-connecting-ip": "2001:db8::1" }), "cloudflare-tunnel"), "2001:db8::1");
});

test("cloudflare-tunnel: from anywhere else the header is ignored, so nobody can forge it", () => {
  const req = request("198.51.100.7", { "cf-connecting-ip": "203.0.113.1" });
  assert.equal(clientIp(req, "cloudflare-tunnel"), "198.51.100.7");
  assert.equal(clientIp(request("127.0.0.1"), "cloudflare-tunnel"), "127.0.0.1");
});

test("x-forwarded-for: the address is the entry the hosting service's proxy added, the right-most", () => {
  const req = request("10.0.0.5", { "x-forwarded-for": "203.0.113.1" });
  assert.equal(clientIp(req, "x-forwarded-for"), "203.0.113.1");
});

test("x-forwarded-for: entries a client wrote itself, left of the proxy's, are ignored", () => {
  const forged = request("10.0.0.5", { "x-forwarded-for": "192.0.2.99, 192.0.2.100,203.0.113.1" });
  assert.equal(clientIp(forged, "x-forwarded-for"), "203.0.113.1");
});

test("x-forwarded-for: with no header, or an entry that isn't an address, it is the socket's address", () => {
  assert.equal(clientIp(request("10.0.0.5"), "x-forwarded-for"), "10.0.0.5");
  assert.equal(clientIp(request("10.0.0.5", { "x-forwarded-for": "1.2.3.4, unknown" }), "x-forwarded-for"), "10.0.0.5");
});

test("x-forwarded-for: Cloudflare's header counts for nothing", () => {
  const req = request("10.0.0.5", { "cf-connecting-ip": "203.0.113.1" });
  assert.equal(clientIp(req, "x-forwarded-for"), "10.0.0.5");
});

test("socket: the socket's address, whatever the headers say, even from loopback", () => {
  const req = request("127.0.0.1", { "cf-connecting-ip": "203.0.113.1", "x-forwarded-for": "203.0.113.2" });
  assert.equal(clientIp(req, "socket"), "127.0.0.1");
});
