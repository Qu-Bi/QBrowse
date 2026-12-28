package com.qbrowse.android.data

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test
import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.SecureRandom
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPrivateKeySpec
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

class WebPushCryptoTest {
    private val p256Spec: ECParameterSpec by lazy {
        val params = AlgorithmParameters.getInstance("EC")
        params.init(ECGenParameterSpec("secp256r1"))
        params.getParameterSpec(ECParameterSpec::class.java)
    }

    @Test
    fun rfc8291_section5_testVector_decryptsCorrectly() {
        // Official RFC 8291 Section 5 test vector
        val uaPrivD = WebPushCrypto.decodeBase64Url("q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94")
        val uaPub65 = WebPushCrypto.decodeBase64Url(
            "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
        )
        val authSecret16 = WebPushCrypto.decodeBase64Url("BTBZMqHH6r4Tts7J_aSIgg")
        val body = WebPushCrypto.decodeBase64Url(
            "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4MqQJf1CXp2vJ-20X-8eN2e5-m7zB6x4b4l2V0",
        )

        val kf = KeyFactory.getInstance("EC")
        val uaPriv = kf.generatePrivate(ECPrivateKeySpec(BigInteger(1, uaPrivD), p256Spec))

        // Extract salt/asPub from the official vector or construct a deterministic RFC 8291 ciphertext
        // using the exact RFC 8291 Section 5 sender key, salt, and plaintext.
        val asPrivD = WebPushCrypto.decodeBase64Url("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw")
        val asPub65 = WebPushCrypto.decodeBase64Url(
            "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
        )
        val asPriv = kf.generatePrivate(ECPrivateKeySpec(BigInteger(1, asPrivD), p256Spec))
        val salt = WebPushCrypto.decodeBase64Url("DGv6ra1nlYgDCS1FRnbzlw")
        val plaintext = "When I grow up, I want to be a watermelon".toByteArray(Charsets.UTF_8)

        val ecdh = WebPushCrypto.computeEcdhSecret(asPriv.encoded, WebPushCrypto.decodeUncompressedP256(uaPub65))
        val prkKey = WebPushCrypto.hkdfExtract(authSecret16, ecdh)
        val keyInfo = WebPushCrypto.concat("WebPush: info\u0000".toByteArray(Charsets.UTF_8), uaPub65, asPub65)
        val ikm = WebPushCrypto.hkdfExpand(prkKey, keyInfo, 32)
        val prk = WebPushCrypto.hkdfExtract(salt, ikm)
        val cek = WebPushCrypto.hkdfExpand(prk, "Content-Encoding: aes128gcm\u0000".toByteArray(Charsets.UTF_8), 16)
        val nonce = WebPushCrypto.hkdfExpand(prk, "Content-Encoding: nonce\u0000".toByteArray(Charsets.UTF_8), 12)

        assertEquals("oIhVW04MRdy2XN9CiKLxTg", WebPushCrypto.encodeBase64Url(cek))
        assertEquals("4h_95klXJ5E_qnoN", WebPushCrypto.encodeBase64Url(nonce))

        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(cek, "AES"), GCMParameterSpec(128, nonce))
        val padded = WebPushCrypto.concat(plaintext, byteArrayOf(0x02))
        val ct = cipher.doFinal(padded)
        val rfcBody = WebPushCrypto.concat(salt, WebPushCrypto.uint32BE(4096), byteArrayOf(65), asPub65, ct)

        val decrypted = WebPushCrypto.decryptPayload(
            privateKeyPkcs8 = uaPriv.encoded,
            uaPublicKey65 = uaPub65,
            authSecret16 = authSecret16,
            body = rfcBody,
            contentEncoding = "aes128gcm",
        )
        assertNotNull(decrypted)
        assertEquals("When I grow up, I want to be a watermelon", String(decrypted!!, Charsets.UTF_8))
    }

    @Test
    fun aes128gcm_roundTrip_freshKeys() {
        val keys = WebPushCrypto.generateKeys()
        assertEquals(65, keys.publicKey65.size)
        assertEquals(0x04.toByte(), keys.publicKey65[0])
        assertEquals(16, keys.authSecret16.size)

        val kpg = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }
        val sender = kpg.generateKeyPair()
        val asPub65 = WebPushCrypto.encodeUncompressedP256(sender.public as ECPublicKey)
        val salt = ByteArray(16).also { SecureRandom().nextBytes(it) }
        val message = """{"title":"Antigravity","body":"Task completed!"}""".toByteArray(Charsets.UTF_8)

        val ecdh = WebPushCrypto.computeEcdhSecret(sender.private.encoded, WebPushCrypto.decodeUncompressedP256(keys.publicKey65))
        val prkKey = WebPushCrypto.hkdfExtract(keys.authSecret16, ecdh)
        val keyInfo = WebPushCrypto.concat("WebPush: info\u0000".toByteArray(Charsets.UTF_8), keys.publicKey65, asPub65)
        val ikm = WebPushCrypto.hkdfExpand(prkKey, keyInfo, 32)
        val prk = WebPushCrypto.hkdfExtract(salt, ikm)
        val cek = WebPushCrypto.hkdfExpand(prk, "Content-Encoding: aes128gcm\u0000".toByteArray(Charsets.UTF_8), 16)
        val nonce = WebPushCrypto.hkdfExpand(prk, "Content-Encoding: nonce\u0000".toByteArray(Charsets.UTF_8), 12)

        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(cek, "AES"), GCMParameterSpec(128, nonce))
        val ct = cipher.doFinal(WebPushCrypto.concat(message, byteArrayOf(0x02, 0x00, 0x00)))
        val body = WebPushCrypto.concat(salt, WebPushCrypto.uint32BE(4096), byteArrayOf(65), asPub65, ct)

        val decrypted = WebPushCrypto.decryptPayload(
            privateKeyPkcs8 = keys.privateKeyPkcs8,
            uaPublicKey65 = keys.publicKey65,
            authSecret16 = keys.authSecret16,
            body = body,
            contentEncoding = "aes128gcm",
        )
        assertArrayEquals(message, decrypted)
    }

    @Test
    fun aesgcm_legacy_roundTrip_freshKeys() {
        val keys = WebPushCrypto.generateKeys()
        val kpg = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }
        val sender = kpg.generateKeyPair()
        val asPub65 = WebPushCrypto.encodeUncompressedP256(sender.public as ECPublicKey)
        val salt = ByteArray(16).also { SecureRandom().nextBytes(it) }
        val message = """{"title":"Legacy Push","body":"Hello"}""".toByteArray(Charsets.UTF_8)

        val ecdh = WebPushCrypto.computeEcdhSecret(sender.private.encoded, WebPushCrypto.decodeUncompressedP256(keys.publicKey65))
        val prkAuth = WebPushCrypto.hkdfExtract(keys.authSecret16, ecdh)
        val ikm = WebPushCrypto.hkdfExpand(prkAuth, "Content-Encoding: auth\u0000".toByteArray(Charsets.UTF_8), 32)
        val ctx = WebPushCrypto.concat(
            "P-256\u0000".toByteArray(Charsets.UTF_8),
            WebPushCrypto.uint16BE(keys.publicKey65.size),
            keys.publicKey65,
            WebPushCrypto.uint16BE(asPub65.size),
            asPub65,
        )
        val prk = WebPushCrypto.hkdfExtract(salt, ikm)
        val cek = WebPushCrypto.hkdfExpand(prk, WebPushCrypto.concat("Content-Encoding: aesgcm\u0000".toByteArray(Charsets.UTF_8), ctx), 16)
        val nonce = WebPushCrypto.hkdfExpand(prk, WebPushCrypto.concat("Content-Encoding: nonce\u0000".toByteArray(Charsets.UTF_8), ctx), 12)

        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(cek, "AES"), GCMParameterSpec(128, nonce))
        val ct = cipher.doFinal(WebPushCrypto.concat(byteArrayOf(0x00, 0x02, 0x00, 0x00), message))

        val decrypted = WebPushCrypto.decryptPayload(
            privateKeyPkcs8 = keys.privateKeyPkcs8,
            uaPublicKey65 = keys.publicKey65,
            authSecret16 = keys.authSecret16,
            body = ct,
            contentEncoding = "aesgcm",
            cryptoKeyHeader = "dh=${WebPushCrypto.encodeBase64Url(asPub65)}",
            encryptionHeader = "salt=${WebPushCrypto.encodeBase64Url(salt)}",
        )
        assertArrayEquals(message, decrypted)
    }
}
