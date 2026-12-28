import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  hashManageSecret,
  parsePushHeaders,
  normalizeRelayPath,
  webPushRelay,
} = require("../index.js");

test("hashManageSecret produces deterministic 64-char SHA-256 hex", () => {
  const h1 = hashManageSecret("my-secret-value");
  const h2 = hashManageSecret("my-secret-value");
  const h3 = hashManageSecret("different-secret");
  assert.equal(h1.length, 64);
  assert.match(h1, /^[0-9a-f]{64}$/);
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
});

test("parsePushHeaders extracts encoding, keys, urgency, and clamps TTL", () => {
  const parsed = parsePushHeaders({
    "content-encoding": "AES128GCM",
    "crypto-key": "dh=abc",
    encryption: "salt=xyz",
    urgency: "HIGH",
    ttl: "99999999",
  });
  assert.deepEqual(parsed, {
    encoding: "aes128gcm",
    cryptoKey: "dh=abc",
    encryption: "salt=xyz",
    urgency: "high",
    ttlSeconds: 2419200,
  });

  const defaults = parsePushHeaders({});
  assert.equal(defaults.ttlSeconds, 86400);
  assert.equal(defaults.urgency, "normal");
  assert.equal(defaults.encoding, "");

  const negativeTtl = parsePushHeaders({ ttl: "-10" });
  assert.equal(negativeTtl.ttlSeconds, 0);
});

test("normalizeRelayPath strips trailing slash and query string", () => {
  assert.equal(normalizeRelayPath("/register/"), "/register");
  assert.equal(normalizeRelayPath("/p/abc123/?foo=bar"), "/p/abc123");
  assert.equal(normalizeRelayPath("/"), "/");
});

test("webPushRelay cloud function is exported", () => {
  assert.equal(typeof webPushRelay, "function");
});
