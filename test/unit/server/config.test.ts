// The settings read from the environment: what each defaults to, and that a bad value stops the start.

import assert from "node:assert/strict";
import { test } from "node:test";
import { loadConfig } from "../../../src/server/config.ts";

const CWD = process.cwd();

test("with nothing set, it listens on 127.0.0.1:8152 and takes the address from the local tunnel", () => {
  const config = loadConfig({}, CWD);
  assert.equal(config.host, "127.0.0.1");
  assert.equal(config.port, 8152);
  assert.equal(config.clientAddress, "cloudflare-tunnel");
});

test("HOST sets the listening address; a hosting service needs 0.0.0.0", () => {
  assert.equal(loadConfig({ HOST: "0.0.0.0" }, CWD).host, "0.0.0.0");
  assert.equal(loadConfig({ HOST: "::" }, CWD).host, "::");
});

test("a HOST that isn't an IP address stops the start", () => {
  for (const host of ["", "everywhere", "0.0.0.0:8152"]) {
    assert.throws(() => loadConfig({ HOST: host }, CWD), /HOST must be an IP address/, host);
  }
});

test("TX_DOM_CLIENT_ADDRESS takes each of its modes", () => {
  for (const mode of ["cloudflare-tunnel", "x-forwarded-for", "socket"]) {
    assert.equal(loadConfig({ TX_DOM_CLIENT_ADDRESS: mode }, CWD).clientAddress, mode);
  }
});

test("an unknown TX_DOM_CLIENT_ADDRESS stops the start", () => {
  for (const mode of ["", "proxy", "X-Forwarded-For"]) {
    assert.throws(() => loadConfig({ TX_DOM_CLIENT_ADDRESS: mode }, CWD), /TX_DOM_CLIENT_ADDRESS must be one of/, mode);
  }
});
