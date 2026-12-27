"use strict";

const { initializeApp, getApps } = require("firebase-admin/app");
const { FieldValue } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const { onDocumentWritten } = require("firebase-functions/v2/firestore");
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

module.exports = {
  collectWakeTargets,
  onQSyncInboxUpdated,
};
