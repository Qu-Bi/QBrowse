import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { collectWakeTargets } = require("../index.js");

test("targeted deviceInbox update wakes only matching device", () => {
  const before = {
    fcmTokens: {
      android_abc: { token: "tok_abc" },
      android_xyz: { token: "tok_xyz" },
    },
    deviceInbox: {
      android_abc: { updatedAt: "2026-12-27T10:00:00.000Z", encrypted: { cipher: "old" } },
    },
  };
  const after = {
    fcmTokens: before.fcmTokens,
    deviceInbox: {
      android_abc: { updatedAt: "2026-12-27T10:05:00.000Z", encrypted: { cipher: "new" } },
    },
  };

  assert.deepEqual(collectWakeTargets(before, after), [
    { deviceKey: "android_abc", token: "tok_abc" },
  ]);
});

test("unrelated updates and stale token pruning return no targets", () => {
  const before = {
    fcmTokens: {
      android_abc: { token: "tok_abc" },
      android_old: { token: "tok_old" },
    },
    deviceInbox: {
      android_abc: { updatedAt: "2026-12-27T10:05:00.000Z", encrypted: { cipher: "same" } },
    },
    history: { updatedAt: "2026-12-27T10:00:00.000Z" },
  };
  const after = {
    fcmTokens: {
      android_abc: { token: "tok_abc" },
    },
    deviceInbox: before.deviceInbox,
    history: { updatedAt: "2026-12-27T10:06:00.000Z" },
  };

  assert.deepEqual(collectWakeTargets(before, after), []);
});

test("broadcast pushedTabs wakes all registered tokens except sender", () => {
  const ts = "2026-12-27T11:00:00.000Z";
  const before = {
    fcmTokens: {
      android_sender: { token: "tok_sender" },
      android_phone: { token: "tok_phone" },
      android_tablet: { token: "tok_tablet" },
    },
    pushedTabs: { updatedAt: "2026-12-27T10:00:00.000Z", encrypted: { cipher: "old" } },
  };
  const after = {
    fcmTokens: before.fcmTokens,
    lastSync: ts,
    lastSyncDeviceId: "android_sender",
    pushedTabs: { updatedAt: ts, encrypted: { cipher: "new" } },
  };

  const targets = collectWakeTargets(before, after);
  assert.deepEqual(
    targets.map((t) => t.deviceKey).sort(),
    ["android_phone", "android_tablet"],
  );
});

test("duplicate FCM tokens across device keys are deduplicated", () => {
  const before = {
    fcmTokens: {
      android_a: { token: "same_tok" },
      android_b: { token: "same_tok" },
    },
    deviceInbox: {},
  };
  const after = {
    fcmTokens: before.fcmTokens,
    deviceInbox: {
      android_a: { updatedAt: "2026-12-27T12:00:00.000Z", encrypted: { cipher: "x" } },
      android_b: { updatedAt: "2026-12-27T12:00:00.000Z", encrypted: { cipher: "y" } },
    },
  };

  const targets = collectWakeTargets(before, after);
  assert.equal(targets.length, 1);
  assert.equal(targets[0].token, "same_tok");
});

test("document deletion returns no targets", () => {
  assert.deepEqual(collectWakeTargets({ fcmTokens: { android_a: { token: "t" } } }, null), []);
});
