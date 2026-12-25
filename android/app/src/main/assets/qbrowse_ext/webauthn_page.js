(() => {
  if (window.__qbWebAuthnInstalled) return;
  window.__qbWebAuthnInstalled = true;

  const curScript = document.currentScript;
  const token = curScript && curScript.dataset ? curScript.dataset.qbToken : "";
  if (curScript && curScript.parentNode) {
    try { curScript.parentNode.removeChild(curScript); } catch (_) {}
  }
  if (!token) return;

  const creds = navigator.credentials;
  if (!creds || typeof creds.get !== "function" || typeof creds.create !== "function") return;
  const nativeGet = creds.get.bind(creds);
  const nativeCreate = creds.create.bind(creds);

  const pendingReqs = new Map();
  let qvaultPasskeyRps = [];
  window.addEventListener("qb_wa_rps_" + token, (ev) => {
    qvaultPasskeyRps = Array.isArray(ev && ev.detail) ? ev.detail.map((r) => String(r || "").toLowerCase().replace(/\.$/, "")).filter(Boolean) : [];
  });
  function hasQVaultPasskeyForRp(rpId) {
    const clean = String(rpId || "").trim().toLowerCase().replace(/\.$/, "");
    if (!clean || qvaultPasskeyRps.length === 0) return false;
    return qvaultPasskeyRps.some((rp) => rp === clean || clean.endsWith("." + rp) || rp.endsWith("." + clean));
  }
  async function invokeNativeGet(options, rpId) {
    try {
      return await nativeGet(options);
    } catch (err) {
      const name = err && err.name ? String(err.name) : "Error";
      if (name === "SecurityError" || name === "NotSupportedError" || name === "InvalidStateError") {
        try {
          window.dispatchEvent(new CustomEvent("qb_wa_req_" + token, {
            detail: { type: "passkeySystemBlocked", rpId: String(rpId || ""), errorName: name },
          }));
        } catch (_) {}
      }
      throw err;
    }
  }
  async function invokeNativeCreate(options, rpId) {
    try {
      return await nativeCreate(options);
    } catch (err) {
      const name = err && err.name ? String(err.name) : "Error";
      if (name === "SecurityError" || name === "NotSupportedError" || name === "InvalidStateError") {
        try {
          window.dispatchEvent(new CustomEvent("qb_wa_req_" + token, {
            detail: { type: "passkeySystemBlocked", rpId: String(rpId || ""), errorName: name },
          }));
        } catch (_) {}
      }
      throw err;
    }
  }
  window.addEventListener("qb_wa_res_" + token, (ev) => {
    const detail = ev && ev.detail;
    if (!detail || !detail.reqId) return;
    const resolver = pendingReqs.get(detail.reqId);
    if (resolver) {
      pendingReqs.delete(detail.reqId);
      resolver(detail);
    }
  });

  function askBridge(payload, timeoutMs = 90000) {
    return new Promise((resolve) => {
      const reqId = payload.reqId;
      const timer = setTimeout(() => {
        if (pendingReqs.has(reqId)) {
          pendingReqs.delete(reqId);
          resolve({ fallbackToSystem: true });
        }
      }, timeoutMs);
      pendingReqs.set(reqId, (detail) => {
        clearTimeout(timer);
        resolve(detail);
      });
      window.dispatchEvent(new CustomEvent("qb_wa_req_" + token, { detail: payload }));
    });
  }

  function toUint8Array(bufOrView) {
    if (!bufOrView) return new Uint8Array(0);
    if (bufOrView instanceof Uint8Array) return bufOrView;
    if (ArrayBuffer.isView(bufOrView)) {
      return new Uint8Array(bufOrView.buffer, bufOrView.byteOffset, bufOrView.byteLength);
    }
    if (bufOrView instanceof ArrayBuffer) return new Uint8Array(bufOrView);
    return new Uint8Array(bufOrView);
  }

  function base64url(buf) {
    const bytes = toUint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function base64urlToBytes(str) {
    const clean = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
    const pad = clean.length % 4 === 0 ? "" : "=".repeat(4 - (clean.length % 4));
    const bin = atob(clean + pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function bytesToHex(buf) {
    const bytes = toUint8Array(buf);
    let out = "";
    for (let i = 0; i < bytes.length; i++) {
      out += bytes[i].toString(16).padStart(2, "0");
    }
    return out;
  }

  function hexToBytes(hex) {
    const clean = String(hex || "").replace(/[^0-9a-fA-F]/g, "");
    const out = new Uint8Array(Math.floor(clean.length / 2));
    for (let i = 0; i < out.length; i++) {
      out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
  }

  function padTo32Bytes(bytes) {
    if (bytes.length === 32) return bytes;
    if (bytes.length > 32) return bytes.slice(bytes.length - 32);
    const out = new Uint8Array(32);
    out.set(bytes, 32 - bytes.length);
    return out;
  }

  function encodeCborBstrHeader(len) {
    if (len < 24) return new Uint8Array([0x40 | len]);
    if (len < 256) return new Uint8Array([0x58, len]);
    return new Uint8Array([0x59, (len >> 8) & 0xff, len & 0xff]);
  }

  function isValidRpIdForHost(rpId, host) {
    if (!rpId || !host) return false;
    if (rpId === host) return true;
    return host.endsWith("." + rpId);
  }

  function isHardwareOnlyAllowCredentials(allowCredentials) {
    if (!Array.isArray(allowCredentials) || allowCredentials.length === 0) return false;
    let hasAnyTransport = false;
    for (const c of allowCredentials) {
      if (!c || !Array.isArray(c.transports) || c.transports.length === 0) return false;
      hasAnyTransport = true;
      for (const t of c.transports) {
        if (t === "internal" || t === "hybrid") return false;
      }
    }
    return hasAnyTransport;
  }

  function makeAbortError(signal) {
    if (signal && signal.reason instanceof Error) return signal.reason;
    return new DOMException("The operation was aborted.", "AbortError");
  }

  const P256_N = BigInt("0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551");
  const P256_HALF_N = P256_N >> 1n;

  function p1363ToDER(sigBuffer) {
    const sig = toUint8Array(sigBuffer);
    if (sig.length !== 64) throw new Error("Unexpected P1363 length: " + sig.length);
    const rBytes = sig.slice(0, 32);
    let sBytes = sig.slice(32, 64);

    try {
      let sVal = 0n;
      for (let i = 0; i < 32; i++) sVal = (sVal << 8n) | BigInt(sBytes[i]);
      if (sVal > P256_HALF_N) {
        sVal = P256_N - sVal;
        const lowS = new Uint8Array(32);
        for (let i = 31; i >= 0; i--) {
          lowS[i] = Number(sVal & 0xffn);
          sVal >>= 8n;
        }
        sBytes = lowS;
      }
    } catch (_) {}

    const toDerInt = (bytes) => {
      let i = 0;
      while (i < bytes.length - 1 && bytes[i] === 0) i++;
      let val = bytes.slice(i);
      if ((val[0] & 0x80) !== 0) {
        const padded = new Uint8Array(val.length + 1);
        padded[0] = 0;
        padded.set(val, 1);
        val = padded;
      }
      return val;
    };

    const rDer = toDerInt(rBytes);
    const sDer = toDerInt(sBytes);
    const der = new Uint8Array(2 + 2 + rDer.length + 2 + sDer.length);
    let offset = 0;
    der[offset++] = 0x30;
    der[offset++] = 2 + rDer.length + 2 + sDer.length;
    der[offset++] = 0x02;
    der[offset++] = rDer.length;
    der.set(rDer, offset); offset += rDer.length;
    der[offset++] = 0x02;
    der[offset++] = sDer.length;
    der.set(sDer, offset);
    return der.buffer;
  }

  async function buildAttestationObject(rpId, credIdBytes, pubJwk, backupEligible = true) {
    const rpIdHash = new Uint8Array(await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(rpId)));
    const credIdLen = new Uint8Array([(credIdBytes.length >> 8) & 0xff, credIdBytes.length & 0xff]);
    const xBytes = padTo32Bytes(base64urlToBytes(pubJwk.x));
    const yBytes = padTo32Bytes(base64urlToBytes(pubJwk.y));

    const coseKey = new Uint8Array(77);
    let offset = 0;
    coseKey.set([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01], offset); offset += 7;
    coseKey.set([0x21, 0x58, 0x20], offset); offset += 3;
    coseKey.set(xBytes, offset); offset += 32;
    coseKey.set([0x22, 0x58, 0x20], offset); offset += 3;
    coseKey.set(yBytes, offset); offset += 32;

    const authData = new Uint8Array(32 + 1 + 4 + 16 + 2 + credIdBytes.length + coseKey.length);
    offset = 0;
    authData.set(rpIdHash, offset); offset += 32;
    authData[offset++] = backupEligible ? 0x5d : 0x45;
    authData.set([0, 0, 0, 0], offset); offset += 4;
    authData.set(new Uint8Array(16), offset); offset += 16;
    authData.set(credIdLen, offset); offset += 2;
    authData.set(credIdBytes, offset); offset += credIdBytes.length;
    authData.set(coseKey, offset);

    const mapPrefix = new Uint8Array([
      0xa3,
      0x63, 0x66, 0x6d, 0x74, 0x64, 0x6e, 0x6f, 0x6e, 0x65,
      0x67, 0x61, 0x74, 0x74, 0x53, 0x74, 0x6d, 0x74, 0xa0,
      0x68, 0x61, 0x75, 0x74, 0x68, 0x44, 0x61, 0x74, 0x61,
    ]);
    const authDataLenHeader = encodeCborBstrHeader(authData.length);
    const attestationObject = new Uint8Array(mapPrefix.length + authDataLenHeader.length + authData.length);
    attestationObject.set(mapPrefix, 0);
    attestationObject.set(authDataLenHeader, mapPrefix.length);
    attestationObject.set(authData, mapPrefix.length + authDataLenHeader.length);

    return { attestationObject: attestationObject.buffer, authData: authData.buffer };
  }

  function createAssertionResponseInstance(fields) {
    const proto = typeof AuthenticatorAssertionResponse !== "undefined" ? AuthenticatorAssertionResponse.prototype : Object.prototype;
    const obj = Object.create(proto);
    Object.defineProperties(obj, {
      clientDataJSON: { value: fields.clientDataJSON, enumerable: true },
      authenticatorData: { value: fields.authenticatorData, enumerable: true },
      signature: { value: fields.signature, enumerable: true },
      userHandle: { value: fields.userHandle, enumerable: true },
    });
    return obj;
  }

  function createAttestationResponseInstance(fields) {
    const proto = typeof AuthenticatorAttestationResponse !== "undefined" ? AuthenticatorAttestationResponse.prototype : Object.prototype;
    const obj = Object.create(proto);
    Object.defineProperties(obj, {
      clientDataJSON: { value: fields.clientDataJSON, enumerable: true },
      attestationObject: { value: fields.attestationObject, enumerable: true },
      getTransports: { value: () => ["internal", "hybrid"], enumerable: true },
      getAuthenticatorData: { value: () => fields.authData, enumerable: true },
      getPublicKey: { value: () => fields.spkiBuffer, enumerable: true },
      getPublicKeyAlgorithm: { value: () => -7, enumerable: true },
    });
    return obj;
  }

  function createPublicKeyCredentialInstance(fields) {
    const proto = typeof PublicKeyCredential !== "undefined" ? PublicKeyCredential.prototype : Object.prototype;
    const obj = Object.create(proto);
    Object.defineProperties(obj, {
      id: { value: fields.id, enumerable: true },
      rawId: { value: fields.rawId, enumerable: true },
      type: { value: fields.type, enumerable: true },
      authenticatorAttachment: { value: fields.authenticatorAttachment, enumerable: true },
      response: { value: fields.response, enumerable: true },
      getClientExtensionResults: { value: fields.getClientExtensionResults, enumerable: true },
      toJSON: { value: fields.toJSON, enumerable: true },
    });
    return obj;
  }

  creds.get = async function(options) {
    if (!options || !options.publicKey) {
      return await nativeGet(options);
    }
    if (options.signal && options.signal.aborted) {
      throw makeAbortError(options.signal);
    }
    if (!window.crypto || !window.crypto.subtle) {
      return await nativeGet(options);
    }
    const pk = options.publicKey;
    if (options.mediation === "conditional" || pk.mediation === "conditional") {
      return await nativeGet(options);
    }
    if (isHardwareOnlyAllowCredentials(pk.allowCredentials)) {
      return await nativeGet(options);
    }

    const currentHost = String(window.location.hostname || "").trim().toLowerCase().replace(/\.$/, "");
    const effectiveRpId = String(pk.rpId || currentHost).trim().toLowerCase().replace(/\.$/, "");
    if (!isValidRpIdForHost(effectiveRpId, currentHost)) {
      throw new DOMException("The relying party ID is not valid for the current domain.", "SecurityError");
    }

    const allowCredIds = Array.isArray(pk.allowCredentials)
      ? pk.allowCredentials.map((c) => {
          try { return c && c.id ? bytesToHex(c.id) : null; } catch (_) { return null; }
        }).filter(Boolean)
      : [];

    if (!hasQVaultPasskeyForRp(effectiveRpId)) {
      return await invokeNativeGet(options, effectiveRpId);
    }

    const reqId = "pkg_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
    const res = await askBridge({
      type: "qvaultPasskeyGet",
      reqId,
      rpId: effectiveRpId,
      allowCredentials: allowCredIds,
    });

    if (options.signal && options.signal.aborted) {
      throw makeAbortError(options.signal);
    }
    if (res && res.denied) {
      throw new DOMException("The operation either timed out or was not allowed.", "NotAllowedError");
    }
    if (!res || res.fallbackToSystem || !res.useQVault || !res.credIdHex || !res.privateKeyJwk) {
      return await invokeNativeGet(options, effectiveRpId);
    }

    try {
      const rawIdBytes = hexToBytes(res.credIdHex);
      const challengeStr = typeof pk.challenge === "string"
        ? pk.challenge
        : (pk.challenge ? base64url(pk.challenge) : "");

      const clientDataObj = {
        type: "webauthn.get",
        challenge: challengeStr,
        origin: window.location.origin,
        crossOrigin: window.self !== window.top,
      };
      const clientDataJSON = new TextEncoder().encode(JSON.stringify(clientDataObj)).buffer;
      const id = base64url(rawIdBytes);

      const authData = new Uint8Array(37);
      authData.set(new Uint8Array(await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(effectiveRpId))), 0);
      authData[32] = res.backupEligible !== false ? 0x1d : 0x05;

      const privKey = await window.crypto.subtle.importKey(
        "jwk",
        res.privateKeyJwk,
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["sign"],
      );
      const clientDataHash = await window.crypto.subtle.digest("SHA-256", clientDataJSON);
      const signedData = new Uint8Array(authData.length + clientDataHash.byteLength);
      signedData.set(authData, 0);
      signedData.set(new Uint8Array(clientDataHash), authData.length);
      const rawSig = await window.crypto.subtle.sign(
        { name: "ECDSA", hash: { name: "SHA-256" } },
        privKey,
        signedData,
      );
      const signatureBuffer = p1363ToDER(rawSig);
      const userHandleBuffer = res.userHandleHex ? hexToBytes(res.userHandleHex).buffer : null;

      const responseObj = createAssertionResponseInstance({
        clientDataJSON,
        authenticatorData: authData.buffer,
        signature: signatureBuffer,
        userHandle: userHandleBuffer,
      });

      const jsonResponse = {
        clientDataJSON: base64url(clientDataJSON),
        authenticatorData: base64url(authData.buffer),
        signature: base64url(signatureBuffer),
      };
      if (userHandleBuffer) jsonResponse.userHandle = base64url(userHandleBuffer);

      return createPublicKeyCredentialInstance({
        id,
        rawId: rawIdBytes.buffer,
        type: "public-key",
        authenticatorAttachment: "platform",
        response: responseObj,
        getClientExtensionResults: () => ({}),
        toJSON: () => ({
          id,
          rawId: id,
          type: "public-key",
          authenticatorAttachment: "platform",
          clientExtensionResults: {},
          response: jsonResponse,
        }),
      });
    } catch (_) {
      return await nativeGet(options);
    }
  };

  creds.create = async function(options) {
    if (!options || !options.publicKey) {
      return await nativeCreate(options);
    }
    if (options.signal && options.signal.aborted) {
      throw makeAbortError(options.signal);
    }
    if (!window.crypto || !window.crypto.subtle) {
      return await nativeCreate(options);
    }
    const pk = options.publicKey;
    if (pk.authenticatorSelection && pk.authenticatorSelection.authenticatorAttachment === "cross-platform") {
      return await nativeCreate(options);
    }
    if (Array.isArray(pk.pubKeyCredParams) && pk.pubKeyCredParams.length > 0) {
      const acceptsEs256 = pk.pubKeyCredParams.some((p) => p && p.type === "public-key" && Number(p.alg) === -7);
      if (!acceptsEs256) {
        return await nativeCreate(options);
      }
    }

    const currentHost = String(window.location.hostname || "").trim().toLowerCase().replace(/\.$/, "");
    const effectiveRpId = String((pk.rp && pk.rp.id) || currentHost).trim().toLowerCase().replace(/\.$/, "");
    if (!isValidRpIdForHost(effectiveRpId, currentHost)) {
      throw new DOMException("The relying party ID is not valid for the current domain.", "SecurityError");
    }

    const username = String((pk.user && (pk.user.name || pk.user.displayName)) || "user");
    const displayName = String((pk.user && pk.user.displayName) || username);
    const userHandleBytes = pk.user && pk.user.id ? toUint8Array(pk.user.id) : new Uint8Array(0);
    const userHandleHex = userHandleBytes.byteLength > 0 ? bytesToHex(userHandleBytes) : "";

    const reqId = "pkc_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
    const res = await askBridge({
      type: "qvaultPasskeyCreate",
      reqId,
      rpId: effectiveRpId,
      rpName: (pk.rp && pk.rp.name) || "",
      username,
      displayName,
    });

    if (options.signal && options.signal.aborted) {
      throw makeAbortError(options.signal);
    }
    if (res && res.denied) {
      throw new DOMException("The operation either timed out or was not allowed.", "NotAllowedError");
    }
    if (!res || res.fallbackToSystem || !res.useQVault) {
      return await invokeNativeCreate(options, effectiveRpId);
    }

    try {
      const keyPair = await window.crypto.subtle.generateKey(
        { name: "ECDSA", namedCurve: "P-256" },
        true,
        ["sign", "verify"],
      );
      const pubJwk = await window.crypto.subtle.exportKey("jwk", keyPair.publicKey);
      const privJwk = await window.crypto.subtle.exportKey("jwk", keyPair.privateKey);
      const spkiBuffer = await window.crypto.subtle.exportKey("spki", keyPair.publicKey);

      const credIdBytes = new Uint8Array(32);
      window.crypto.getRandomValues(credIdBytes);
      const credIdHex = bytesToHex(credIdBytes);
      const id = base64url(credIdBytes);

      const challengeStr = typeof pk.challenge === "string"
        ? pk.challenge
        : (pk.challenge ? base64url(pk.challenge) : "");

      const clientDataObj = {
        type: "webauthn.create",
        challenge: challengeStr,
        origin: window.location.origin,
        crossOrigin: window.self !== window.top,
      };
      const clientDataJSON = new TextEncoder().encode(JSON.stringify(clientDataObj)).buffer;
      const { attestationObject, authData } = await buildAttestationObject(effectiveRpId, credIdBytes, pubJwk, true);

      window.dispatchEvent(new CustomEvent("qb_wa_req_" + token, {
        detail: {
          type: "qvaultPasskeySave",
          rpId: effectiveRpId,
          rpName: (pk.rp && pk.rp.name) || "",
          username,
          displayName,
          credentialIdHex: credIdHex,
          userHandleHex,
          publicKeyJwk: pubJwk,
          privateKeyJwk: privJwk,
          backupEligible: true,
        },
      }));

      const responseObj = createAttestationResponseInstance({
        clientDataJSON,
        attestationObject,
        authData,
        spkiBuffer,
      });

      return createPublicKeyCredentialInstance({
        id,
        rawId: credIdBytes.buffer,
        type: "public-key",
        authenticatorAttachment: "platform",
        response: responseObj,
        getClientExtensionResults: () => ({}),
        toJSON: () => ({
          id,
          rawId: id,
          type: "public-key",
          authenticatorAttachment: "platform",
          clientExtensionResults: {},
          response: {
            clientDataJSON: base64url(clientDataJSON),
            attestationObject: base64url(attestationObject),
            transports: ["internal", "hybrid"],
          },
        }),
      });
    } catch (_) {
      return await nativeCreate(options);
    }
  };
})();
