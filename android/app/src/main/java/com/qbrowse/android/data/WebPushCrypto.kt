package com.qbrowse.android.data

import java.io.ByteArrayOutputStream
import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.PrivateKey
import java.security.PublicKey
import java.security.SecureRandom
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import java.security.spec.PKCS8EncodedKeySpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

data class WebPushKeys(
    val publicKey65: ByteArray,
    val privateKeyPkcs8: ByteArray,
    val authSecret16: ByteArray,
)

/**
 * Pure JVM/Android RFC 8291 (`aes128gcm`) and legacy `aesgcm` Web Push decryption.
 */
object WebPushCrypto {
    private val random = SecureRandom()
    private val P256_SPEC: ECParameterSpec by lazy {
        val params = AlgorithmParameters.getInstance("EC")
        params.init(ECGenParameterSpec("secp256r1"))
        params.getParameterSpec(ECParameterSpec::class.java)
    }

    fun generateKeys(): WebPushKeys {
        val kpg = KeyPairGenerator.getInstance("EC")
        kpg.initialize(ECGenParameterSpec("secp256r1"), random)
        val kp = kpg.generateKeyPair()
        val pub65 = encodeUncompressedP256(kp.public as ECPublicKey)
        val privPkcs8 = kp.private.encoded
        val auth16 = ByteArray(16).also { random.nextBytes(it) }
        return WebPushKeys(
            publicKey65 = pub65,
            privateKeyPkcs8 = privPkcs8,
            authSecret16 = auth16,
        )
    }

    fun encodeUncompressedP256(pub: ECPublicKey): ByteArray {
        val out = ByteArray(65)
        out[0] = 0x04
        copyFixed32(pub.w.affineX, out, 1)
        copyFixed32(pub.w.affineY, out, 33)
        return out
    }

    fun decodeUncompressedP256(bytes: ByteArray): ECPublicKey {
        require(bytes.size == 65 && bytes[0] == 0x04.toByte()) {
            "Expected 65-byte uncompressed P-256 public key"
        }
        val x = BigInteger(1, bytes.copyOfRange(1, 33))
        val y = BigInteger(1, bytes.copyOfRange(33, 65))
        val kf = KeyFactory.getInstance("EC")
        return kf.generatePublic(ECPublicKeySpec(ECPoint(x, y), P256_SPEC)) as ECPublicKey
    }

    fun decodePrivateKey(pkcs8: ByteArray): PrivateKey =
        KeyFactory.getInstance("EC").generatePrivate(PKCS8EncodedKeySpec(pkcs8))

    fun decryptPayload(
        privateKeyPkcs8: ByteArray,
        uaPublicKey65: ByteArray,
        authSecret16: ByteArray,
        body: ByteArray,
        contentEncoding: String,
        cryptoKeyHeader: String = "",
        encryptionHeader: String = "",
    ): ByteArray? {
        if (body.isEmpty()) return null
        val enc = contentEncoding.trim().lowercase()
        return runCatching {
            when {
                enc == "aes128gcm" -> decryptAes128Gcm(privateKeyPkcs8, uaPublicKey65, authSecret16, body)
                enc == "aesgcm" -> decryptAesGcmLegacy(
                    privateKeyPkcs8,
                    uaPublicKey65,
                    authSecret16,
                    body,
                    cryptoKeyHeader,
                    encryptionHeader,
                )
                body.size >= 21 + 65 && (body[20].toInt() and 0xFF) == 65 && body[21] == 0x04.toByte() ->
                    decryptAes128Gcm(privateKeyPkcs8, uaPublicKey65, authSecret16, body)
                cryptoKeyHeader.contains("dh=", ignoreCase = true) && encryptionHeader.contains("salt=", ignoreCase = true) ->
                    decryptAesGcmLegacy(
                        privateKeyPkcs8,
                        uaPublicKey65,
                        authSecret16,
                        body,
                        cryptoKeyHeader,
                        encryptionHeader,
                    )
                else -> body
            }
        }.getOrNull()
    }

    private fun decryptAes128Gcm(
        privateKeyPkcs8: ByteArray,
        uaPublicKey65: ByteArray,
        authSecret16: ByteArray,
        body: ByteArray,
    ): ByteArray {
        require(body.size > 21) { "aes128gcm body too short" }
        val salt = body.copyOfRange(0, 16)
        val rs = readUint32BE(body, 16)
        val idLen = body[20].toInt() and 0xFF
        require(idLen == 65 && body.size > 21 + idLen + 16) { "Invalid aes128gcm header" }
        val asPubBytes = body.copyOfRange(21, 21 + idLen)
        val ciphertext = body.copyOfRange(21 + idLen, body.size)

        val ecdhSecret = computeEcdhSecret(privateKeyPkcs8, decodeUncompressedP256(asPubBytes))
        val prkKey = hkdfExtract(authSecret16, ecdhSecret)
        val keyInfo = concat("WebPush: info\u0000".toByteArray(Charsets.UTF_8), uaPublicKey65, asPubBytes)
        val ikm = hkdfExpand(prkKey, keyInfo, 32)
        val prk = hkdfExtract(salt, ikm)
        val cek = hkdfExpand(prk, "Content-Encoding: aes128gcm\u0000".toByteArray(Charsets.UTF_8), 16)
        val baseNonce = hkdfExpand(prk, "Content-Encoding: nonce\u0000".toByteArray(Charsets.UTF_8), 12)

        val recordSize = if (rs > 18L) rs.toInt() else ciphertext.size
        val output = ByteArrayOutputStream()
        var offset = 0
        var seq = 0L
        while (offset < ciphertext.size) {
            val end = minOf(offset + recordSize, ciphertext.size)
            val isLast = end == ciphertext.size
            val chunk = ciphertext.copyOfRange(offset, end)
            val nonce = xorNonce(baseNonce, seq)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(cek, "AES"), GCMParameterSpec(128, nonce))
            val plain = cipher.doFinal(chunk)

            var padIdx = plain.lastIndex
            while (padIdx >= 0 && plain[padIdx] == 0.toByte()) {
                padIdx--
            }
            require(padIdx >= 0) { "Missing RFC 8188 delimiter" }
            val expectedDelimiter = if (isLast) 0x02.toByte() else 0x01.toByte()
            require(plain[padIdx] == expectedDelimiter) { "Unexpected RFC 8188 delimiter" }
            if (padIdx > 0) {
                output.write(plain, 0, padIdx)
            }
            offset = end
            seq++
        }
        return output.toByteArray()
    }

    private fun decryptAesGcmLegacy(
        privateKeyPkcs8: ByteArray,
        uaPublicKey65: ByteArray,
        authSecret16: ByteArray,
        body: ByteArray,
        cryptoKeyHeader: String,
        encryptionHeader: String,
    ): ByteArray {
        val dhB64 = extractHeaderParam(cryptoKeyHeader, "dh")
            ?: error("Missing dh parameter in Crypto-Key")
        val saltB64 = extractHeaderParam(encryptionHeader, "salt")
            ?: error("Missing salt parameter in Encryption")
        val asPubBytes = decodeBase64Url(dhB64)
        val salt = decodeBase64Url(saltB64)

        val ecdhSecret = computeEcdhSecret(privateKeyPkcs8, decodeUncompressedP256(asPubBytes))
        val prkAuth = hkdfExtract(authSecret16, ecdhSecret)
        val ikm = hkdfExpand(prkAuth, "Content-Encoding: auth\u0000".toByteArray(Charsets.UTF_8), 32)
        val context = concat(
            "P-256\u0000".toByteArray(Charsets.UTF_8),
            uint16BE(uaPublicKey65.size),
            uaPublicKey65,
            uint16BE(asPubBytes.size),
            asPubBytes,
        )
        val prk = hkdfExtract(salt, ikm)
        val cek = hkdfExpand(prk, concat("Content-Encoding: aesgcm\u0000".toByteArray(Charsets.UTF_8), context), 16)
        val nonce = hkdfExpand(prk, concat("Content-Encoding: nonce\u0000".toByteArray(Charsets.UTF_8), context), 12)

        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(cek, "AES"), GCMParameterSpec(128, nonce))
        val plain = cipher.doFinal(body)
        require(plain.size >= 2) { "Legacy aesgcm plaintext too short" }
        val padLen = ((plain[0].toInt() and 0xFF) shl 8) or (plain[1].toInt() and 0xFF)
        require(2 + padLen <= plain.size) { "Invalid legacy aesgcm padding" }
        return plain.copyOfRange(2 + padLen, plain.size)
    }

    internal fun computeEcdhSecret(privateKeyPkcs8: ByteArray, peerPublic: PublicKey): ByteArray {
        val ka = KeyAgreement.getInstance("ECDH")
        ka.init(decodePrivateKey(privateKeyPkcs8))
        ka.doPhase(peerPublic, true)
        val raw = ka.generateSecret()
        return when {
            raw.size == 32 -> raw
            raw.size > 32 -> raw.copyOfRange(raw.size - 32, raw.size)
            else -> ByteArray(32).also { System.arraycopy(raw, 0, it, 32 - raw.size, raw.size) }
        }
    }

    internal fun hkdfExtract(salt: ByteArray, ikm: ByteArray): ByteArray {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(if (salt.isEmpty()) ByteArray(32) else salt, "HmacSHA256"))
        return mac.doFinal(ikm)
    }

    internal fun hkdfExpand(prk: ByteArray, info: ByteArray, length: Int): ByteArray {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(prk, "HmacSHA256"))
        val out = ByteArray(length)
        var t = ByteArray(0)
        var pos = 0
        var counter = 1
        while (pos < length) {
            mac.reset()
            mac.update(t)
            mac.update(info)
            mac.update(counter.toByte())
            t = mac.doFinal()
            val copy = minOf(t.size, length - pos)
            System.arraycopy(t, 0, out, pos, copy)
            pos += copy
            counter++
        }
        return out
    }

    internal fun xorNonce(baseNonce: ByteArray, seq: Long): ByteArray {
        val out = baseNonce.copyOf()
        var s = seq
        for (i in out.size - 1 downTo maxOf(0, out.size - 8)) {
            out[i] = (out[i].toInt() xor (s and 0xFFL).toInt()).toByte()
            s = s ushr 8
        }
        return out
    }

    internal fun extractHeaderParam(header: String, key: String): String? {
        val parts = header.split(",", ";")
        val prefix = "${key.lowercase()}="
        for (raw in parts) {
            val trimmed = raw.trim()
            if (trimmed.lowercase().startsWith(prefix)) {
                return trimmed.substring(prefix.length).trim().trim('"')
            }
        }
        return null
    }

    fun decodeBase64Url(input: String): ByteArray {
        val normalized = input.trim().replace('-', '+').replace('_', '/')
        val padded = when (normalized.length % 4) {
            2 -> "$normalized=="
            3 -> "$normalized="
            else -> normalized
        }
        return Base64.getDecoder().decode(padded)
    }

    internal fun encodeBase64Url(bytes: ByteArray): String =
        Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)

    internal fun concat(vararg arrays: ByteArray): ByteArray {
        var total = 0
        for (a in arrays) total += a.size
        val out = ByteArray(total)
        var pos = 0
        for (a in arrays) {
            System.arraycopy(a, 0, out, pos, a.size)
            pos += a.size
        }
        return out
    }

    internal fun uint16BE(v: Int): ByteArray = byteArrayOf(
        ((v ushr 8) and 0xFF).toByte(),
        (v and 0xFF).toByte(),
    )

    internal fun uint32BE(v: Int): ByteArray = byteArrayOf(
        ((v ushr 24) and 0xFF).toByte(),
        ((v ushr 16) and 0xFF).toByte(),
        ((v ushr 8) and 0xFF).toByte(),
        (v and 0xFF).toByte(),
    )

    private fun readUint32BE(buf: ByteArray, offset: Int): Long =
        ((buf[offset].toLong() and 0xFFL) shl 24) or
            ((buf[offset + 1].toLong() and 0xFFL) shl 16) or
            ((buf[offset + 2].toLong() and 0xFFL) shl 8) or
            (buf[offset + 3].toLong() and 0xFFL)

    private fun copyFixed32(value: BigInteger, dest: ByteArray, offset: Int) {
        val raw = value.toByteArray()
        if (raw.size == 32) {
            System.arraycopy(raw, 0, dest, offset, 32)
        } else if (raw.size > 32) {
            System.arraycopy(raw, raw.size - 32, dest, offset, 32)
        } else {
            System.arraycopy(raw, 0, dest, offset + (32 - raw.size), raw.size)
        }
    }
}
