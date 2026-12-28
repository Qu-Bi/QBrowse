"use strict";

const crypto = require("node:crypto");
const { initializeApp, getApps } = require("firebase-admin/app");
const { FieldValue, getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { onRequest } = require("firebase-functions/v2/https");
const { logger } = require("firebase-functions");

if (getApps().length === 0) {
  initializeApp();
}

const STALE_TOKEN_CODES = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
]);

/**
 * Pure helper that compares before/after Firestore snapshots of `users/{uid}`
 * and returns deduplicated FCM wake targets for newly updated `deviceInbox`
 * or broadcast `pushedTabs` entries.
 *
 * Returns `Array<{ deviceKey: string, token: string }>`.
 */
function collectWakeTargets(beforeData, afterData) {
  if (!afterData || typeof afterData !== "object") {
    return [];
  }
  const fcmTokens =
    afterData.fcmTokens && typeof afterData.fcmTokens === "object"
      ? afterData.fcmTokens
      : null;
  if (!fcmTokens) {
    return [];
  }

  const targetsByToken = new Map();

  // 1. Targeted deviceInbox.{deviceKey} writes
  const afterInbox =
    afterData.deviceInbox && typeof afterData.deviceInbox === "object"
      ? afterData.deviceInbox
      : null;
  const beforeInbox =
    beforeData?.deviceInbox && typeof beforeData.deviceInbox === "object"
      ? beforeData.deviceInbox
      : {};

  if (afterInbox) {
    for (const [devKey, afterEntry] of Object.entries(afterInbox)) {
      if (!afterEntry || typeof afterEntry !== "object") continue;
      const beforeEntry = beforeInbox[devKey];
      const hasNewTimestamp =
        typeof afterEntry.updatedAt === "string" &&
        afterEntry.updatedAt.length > 0 &&
        afterEntry.updatedAt !== beforeEntry?.updatedAt;
      if (!hasNewTimestamp || !afterEntry.encrypted) continue;

      const tokenRaw = fcmTokens[devKey]?.token;
      if (typeof tokenRaw === "string" && tokenRaw.trim().length > 0) {
        targetsByToken.set(tokenRaw.trim(), devKey);
      }
    }
  }

  // 2. Broadcast pushedTabs writes
  const afterPush = afterData.pushedTabs;
  const beforePush = beforeData?.pushedTabs;
  const hasNewBroadcast =
    afterPush &&
    typeof afterPush === "object" &&
    typeof afterPush.updatedAt === "string" &&
    afterPush.updatedAt.length > 0 &&
    afterPush.updatedAt !== beforePush?.updatedAt &&
    Boolean(afterPush.encrypted);

  if (hasNewBroadcast) {
    const senderKey =
      afterData.lastSync === afterPush.updatedAt &&
      typeof afterData.lastSyncDeviceId === "string"
        ? afterData.lastSyncDeviceId
        : "";
    for (const [devKey, entry] of Object.entries(fcmTokens)) {
      if (devKey === senderKey) continue;
      const tokenRaw = entry?.token;
      if (typeof tokenRaw === "string" && tokenRaw.trim().length > 0) {
        targetsByToken.set(tokenRaw.trim(), devKey);
      }
    }
  }

  return Array.from(targetsByToken.entries()).map(([token, deviceKey]) => ({
    deviceKey,
    token,
  }));
}

const onQSyncInboxUpdated = onDocumentWritten(
  {
    document: "users/{uid}",
    region: process.env.QSYNC_FUNCTION_REGION || "europe-west1",
    maxInstances: 10,
    memory: "256MiB",
    timeoutSeconds: 15,
  },
  async (event) => {
    const beforeData = event.data?.before?.data() || null;
    const afterData = event.data?.after?.data() || null;
    if (!afterData) return;

    const targets = collectWakeTargets(beforeData, afterData);
    if (targets.length === 0) return;

    const tokens = targets.map((t) => t.token);
    const response = await getMessaging().sendEachForMulticast({
      tokens,
      data: {
        type: "qsync_wake",
        ts: String(Date.now()),
      },
      android: {
        priority: "high",
        ttl: 300000,
        collapseKey: "qsync_wake",
      },
    });

    const staleKeys = [];
    response.responses.forEach((res, idx) => {
      if (!res.success && STALE_TOKEN_CODES.has(res.error?.code)) {
        staleKeys.push(targets[idx].deviceKey);
      }
    });

    if (staleKeys.length > 0) {
      const cleanupUpdate = {};
      for (const devKey of staleKeys) {
        cleanupUpdate[`fcmTokens.${devKey}`] = FieldValue.delete();
      }
      await event.data.after.ref.update(cleanupUpdate);
      logger.info("Pruned stale QSync FCM tokens", {
        uid: event.params.uid,
        count: staleKeys.length,
      });
    }

    logger.info("Sent QSync FCM wake pings", {
      uid: event.params.uid,
      targeted: targets.length,
      successCount: response.successCount,
      failureCount: response.failureCount,
    });
  },
);

const WEB_PUSH_COLLECTION = "webPushChannels";
const WEB_PUSH_MAX_BODY_BYTES = 4096;
const WEB_PUSH_DEFAULT_TTL = 86400;
const WEB_PUSH_MAX_TTL = 2419200;
const WEB_PUSH_REGION = process.env.QSYNC_FUNCTION_REGION || "europe-west1";
const WEB_PUSH_PUBLIC_BASE =
  process.env.WEB_PUSH_RELAY_BASE_URL ||
  `https://${WEB_PUSH_REGION}-${process.env.GCLOUD_PROJECT || "qbrowse-74811"}.cloudfunctions.net/webPushRelay`;

function hashManageSecret(secret) {
  return crypto.createHash("sha256").update(String(secret || ""), "utf8").digest("hex");
}

function safeEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length || a.length === 0) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

function parsePushHeaders(headers = {}) {
  const get = (name) => {
    const val = headers[name] ?? headers[name.toLowerCase()];
    return typeof val === "string" ? val.trim() : "";
  };
  const encoding = get("content-encoding").toLowerCase();
  const cryptoKey = get("crypto-key");
  const encryption = get("encryption");
  const urgency = get("urgency").toLowerCase() || "normal";
  const rawTtl = Number.parseInt(get("ttl"), 10);
  const ttlSeconds = Number.isFinite(rawTtl)
    ? Math.max(0, Math.min(WEB_PUSH_MAX_TTL, rawTtl))
    : WEB_PUSH_DEFAULT_TTL;
  return { encoding, cryptoKey, encryption, urgency, ttlSeconds };
}

function normalizeRelayPath(rawPath) {
  const p = String(rawPath || "/").split("?")[0];
  return p.length > 1 ? p.replace(/\/+$/, "") : p;
}

const webPushRelay = onRequest(
  {
    region: WEB_PUSH_REGION,
    invoker: "public",
    maxInstances: 10,
    memory: "256MiB",
    timeoutSeconds: 15,
  },
  async (req, res) => {
    const db = getFirestore();
    const method = (req.method || "GET").toUpperCase();
    const path = normalizeRelayPath(req.path);

    try {
      if (method === "POST" && path === "/register") {
        const body = req.body && typeof req.body === "object" ? req.body : {};
        const fcmToken = typeof body.fcmToken === "string" ? body.fcmToken.trim() : "";
        const scope = typeof body.scope === "string" ? body.scope.trim() : "";
        const manageSecret = typeof body.manageSecret === "string" ? body.manageSecret.trim() : "";
        const oldChannelId = typeof body.oldChannelId === "string" ? body.oldChannelId.trim() : "";

        if (!fcmToken || !scope || manageSecret.length < 16) {
          res.status(400).json({ ok: false, error: "missing_fields" });
          return;
        }

        const manageSecretHash = hashManageSecret(manageSecret);
        const channelId = crypto.randomBytes(24).toString("base64url");
        const now = new Date().toISOString();

        await db.collection(WEB_PUSH_COLLECTION).doc(channelId).set({
          fcmToken,
          scope,
          manageSecretHash,
          createdAt: now,
          updatedAt: now,
        });

        if (oldChannelId) {
          const oldRef = db.collection(WEB_PUSH_COLLECTION).doc(oldChannelId);
          const oldSnap = await oldRef.get();
          if (oldSnap.exists && safeEqualHex(oldSnap.data()?.manageSecretHash, manageSecretHash)) {
            await oldRef.delete();
          }
        }

        res.status(200).json({
          ok: true,
          channelId,
          endpoint: `${WEB_PUSH_PUBLIC_BASE}/p/${channelId}`,
        });
        return;
      }

      if (method === "POST" && path === "/refresh-token") {
        const body = req.body && typeof req.body === "object" ? req.body : {};
        const newFcmToken = typeof body.newFcmToken === "string" ? body.newFcmToken.trim() : "";
        const channels = Array.isArray(body.channels) ? body.channels.slice(0, 50) : [];
        if (!newFcmToken || channels.length === 0) {
          res.status(400).json({ ok: false, error: "missing_fields" });
          return;
        }
        const now = new Date().toISOString();
        let updated = 0;
        for (const item of channels) {
          const chId = typeof item?.channelId === "string" ? item.channelId.trim() : "";
          const secret = typeof item?.manageSecret === "string" ? item.manageSecret.trim() : "";
          if (!chId || !secret) continue;
          const ref = db.collection(WEB_PUSH_COLLECTION).doc(chId);
          const snap = await ref.get();
          if (!snap.exists) continue;
          if (!safeEqualHex(snap.data()?.manageSecretHash, hashManageSecret(secret))) continue;
          await ref.update({ fcmToken: newFcmToken, updatedAt: now });
          updated += 1;
        }
        res.status(200).json({ ok: true, updated });
        return;
      }

      if (method === "POST" && path === "/unregister") {
        const body = req.body && typeof req.body === "object" ? req.body : {};
        const channelId = typeof body.channelId === "string" ? body.channelId.trim() : "";
        const manageSecret = typeof body.manageSecret === "string" ? body.manageSecret.trim() : "";
        if (!channelId || !manageSecret) {
          res.status(400).json({ ok: false, error: "missing_fields" });
          return;
        }
        const ref = db.collection(WEB_PUSH_COLLECTION).doc(channelId);
        const snap = await ref.get();
        if (snap.exists && safeEqualHex(snap.data()?.manageSecretHash, hashManageSecret(manageSecret))) {
          await ref.delete();
        }
        res.status(200).json({ ok: true });
        return;
      }

      const pushMatch = path.match(/^\/p\/([A-Za-z0-9_-]{8,128})$/);
      if (pushMatch && method === "DELETE") {
        const channelId = pushMatch[1];
        const secret = typeof req.headers["x-qbrowse-secret"] === "string" ? req.headers["x-qbrowse-secret"].trim() : "";
        if (secret) {
          const ref = db.collection(WEB_PUSH_COLLECTION).doc(channelId);
          const snap = await ref.get();
          if (snap.exists && safeEqualHex(snap.data()?.manageSecretHash, hashManageSecret(secret))) {
            await ref.delete();
          }
        }
        res.status(204).end();
        return;
      }

      if (pushMatch && method === "POST") {
        const channelId = pushMatch[1];
        const rawBody = Buffer.isBuffer(req.rawBody)
          ? req.rawBody
          : Buffer.isBuffer(req.body)
            ? req.body
            : Buffer.alloc(0);
        if (rawBody.length > WEB_PUSH_MAX_BODY_BYTES) {
          res.status(413).send("Payload too large");
          return;
        }

        const ref = db.collection(WEB_PUSH_COLLECTION).doc(channelId);
        const snap = await ref.get();
        if (!snap.exists) {
          res.status(410).send("Push subscription expired");
          return;
        }
        const doc = snap.data() || {};
        if (!doc.fcmToken || !doc.scope) {
          await ref.delete();
          res.status(410).send("Invalid push subscription");
          return;
        }

        const { encoding, cryptoKey, encryption, urgency, ttlSeconds } = parsePushHeaders(req.headers);
        const fcmPriority = urgency === "very-low" || urgency === "low" ? "normal" : "high";

        try {
          await getMessaging().send({
            token: doc.fcmToken,
            data: {
              type: "web_push",
              channelId,
              scope: String(doc.scope),
              body_b64: rawBody.length > 0 ? rawBody.toString("base64") : "",
              encoding,
              crypto_key: cryptoKey,
              encryption,
            },
            android: {
              priority: fcmPriority,
              ttl: ttlSeconds * 1000,
            },
          });
        } catch (err) {
          if (STALE_TOKEN_CODES.has(err?.code)) {
            await ref.delete();
            res.status(410).send("Push subscription no longer registered");
            return;
          }
          logger.error("webPushRelay FCM send failed", { channelId, code: err?.code, message: err?.message });
          res.status(502).send("Upstream push delivery failed");
          return;
        }

        res.set("Location", `${WEB_PUSH_PUBLIC_BASE}/p/${channelId}`);
        res.status(201).end();
        return;
      }

      res.status(404).json({ ok: false, error: "not_found" });
    } catch (err) {
      logger.error("webPushRelay unhandled error", { path, method, message: err?.message });
      res.status(500).json({ ok: false, error: "internal_error" });
    }
  },
);

module.exports = {
  collectWakeTargets,
  hashManageSecret,
  parsePushHeaders,
  normalizeRelayPath,
  onQSyncInboxUpdated,
  webPushRelay,
};
