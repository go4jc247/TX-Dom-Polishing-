import assert from "node:assert/strict";
import { test } from "node:test";
import type { Limits } from "../../../src/server/config.ts";
import { addressKey, MessageLimits, RateLimiter } from "../../../src/server/limits.ts";

class Clock {
  ms = 0;
  readonly now = (): number => this.ms;
}

const LIMITS: Limits = {
  entry: { burst: 2, refillMs: 1_000 },
  messages: { burst: 5, refillMs: 100 },
  chat: { burst: 1, refillMs: 500 },
};

test("a bucket allows its burst, then one more per refill period", () => {
  const clock = new Clock();
  const limiter = new RateLimiter({ burst: 3, refillMs: 100 }, clock.now);
  assert.deepEqual(
    [1, 2, 3, 4].map(() => limiter.take("a")),
    [true, true, true, false],
  );
  clock.ms = 99;
  assert.equal(limiter.take("a"), false);
  clock.ms = 100;
  assert.equal(limiter.take("a"), true);
  assert.equal(limiter.take("a"), false);
});

test("keys have their own buckets", () => {
  const limiter = new RateLimiter({ burst: 1, refillMs: 100 }, new Clock().now);
  assert.equal(limiter.take("a"), true);
  assert.equal(limiter.take("a"), false);
  assert.equal(limiter.take("b"), true);
});

test("a bucket never fills past its burst", () => {
  const clock = new Clock();
  const limiter = new RateLimiter({ burst: 2, refillMs: 100 }, clock.now);
  limiter.take("a");
  clock.ms = 10_000;
  assert.deepEqual(
    [1, 2, 3].map(() => limiter.take("a")),
    [true, true, false],
  );
});

test("prune forgets keys whose bucket filled again, and keeps the rest", () => {
  const clock = new Clock();
  const limiter = new RateLimiter({ burst: 2, refillMs: 100 }, clock.now);
  limiter.take("a");
  clock.ms = 150;
  limiter.take("b");
  assert.equal(limiter.size, 2);
  clock.ms = 200;
  limiter.prune();
  assert.equal(limiter.size, 1);
  limiter.forget("b");
  assert.equal(limiter.size, 0);
});

test("create, join and resume share one bucket per address, across connections", () => {
  const limits = new MessageLimits(LIMITS, new Clock().now);
  assert.equal(limits.allow("1.2.3.4", "c1", { t: "create" }), true);
  limits.closed("c1");
  assert.equal(limits.allow("1.2.3.4", "c2", { t: "join" }), true);
  assert.equal(limits.allow("1.2.3.4", "c3", { t: "resume" }), false);
  assert.equal(limits.allow("5.6.7.8", "c4", { t: "join" }), true);
});

test("an IPv6 client is limited by its /64 network, an IPv4 one by its address however it is written", () => {
  assert.equal(addressKey("203.0.113.7"), "203.0.113.7");
  assert.equal(addressKey("::ffff:203.0.113.7"), "203.0.113.7");
  assert.equal(addressKey("::FFFF:cb00:7107"), "203.0.113.7");
  assert.equal(addressKey("2001:db8:1:2:aaaa::1"), "2001:0db8:0001:0002::/64");
  assert.equal(addressKey("2001:DB8:1:2:bbbb:cccc:dddd:eeee"), "2001:0db8:0001:0002::/64");
  assert.equal(addressKey("2001:db8::1"), "2001:0db8:0000:0000::/64");
  assert.equal(addressKey("fe80::1%eth0"), "fe80:0000:0000:0000::/64");
  assert.equal(addressKey("64:ff9b::203.0.113.7"), "0064:ff9b:0000:0000::/64");
  assert.equal(addressKey("::1"), "0000:0000:0000:0000::/64");
  assert.equal(addressKey("not an address"), "not an address");

  const limits = new MessageLimits(LIMITS, new Clock().now);
  assert.equal(limits.allow("2001:db8:1:2::a", "c1", { t: "join" }), true);
  assert.equal(limits.allow("2001:db8:1:2::b", "c2", { t: "join" }), true);
  assert.equal(limits.allow("2001:db8:1:2:ffff::c", "c3", { t: "join" }), false, "the same /64 shares one bucket");
  assert.equal(limits.allow("2001:db8:1:3::a", "c4", { t: "join" }), true, "the next /64 has its own");
});

test("every message counts against its connection", () => {
  const limits = new MessageLimits(LIMITS, new Clock().now);
  const sent = Array.from({ length: 6 }, () => limits.allow("ip", "c1", { t: "act" }));
  assert.deepEqual(sent, [true, true, true, true, true, false]);
  assert.equal(limits.allow("ip", "c2", { t: "act" }), true);
});

test("chat has its own tighter limit per connection, and closing the connection clears it", () => {
  const limits = new MessageLimits(LIMITS, new Clock().now);
  assert.equal(limits.allow("ip", "c1", { t: "chat" }), true);
  assert.equal(limits.allow("ip", "c1", { t: "chat" }), false);
  assert.equal(limits.allow("ip", "c1", { t: "act" }), true);
  limits.closed("c1");
  assert.equal(limits.allow("ip", "c1", { t: "chat" }), true);
});

test("messages that aren't objects only count against the connection", () => {
  const limits = new MessageLimits(LIMITS, new Clock().now);
  for (const raw of [null, 3, "create", [], { t: 5 }]) assert.equal(limits.allow("ip", "c1", raw), true);
  assert.equal(limits.allow("ip", "c1", null), false);
});
