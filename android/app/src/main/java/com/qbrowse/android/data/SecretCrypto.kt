package com.qbrowse.android.data

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.KeyStore
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Hardware-backed Android Keystore AES-256-GCM encryption for secrets stored at rest
 * (QSync E2EE master passphrase, Firebase refresh token, QVault items, Web Push private keys).
 *
 * Ciphertext format: `enc:v1:<iv_b64>:<ct_b64>`.
 * Plaintext values from older installs are returned unchanged on decrypt for seamless migration.
 */
object SecretCrypto {
    private const val PREFIX = "enc:v1:"
    private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
    private const val KEY_ALIAS = "qbrowse_secrets_v1"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val IV_LEN = 12
    private const val TAG_BITS = 128

    private val random = SecureRandom()

    @Volatile
    private var cachedKey: SecretKey? = null

    private fun getOrCreateKey(): SecretKey? {
        cachedKey?.let { return it }
        return synchronized(this) {
            cachedKey?.let { return it }
            runCatching {
                val ks = KeyStore.getInstance(KEYSTORE_PROVIDER)
                ks.load(null)
                val existing = ks.getKey(KEY_ALIAS, null) as? SecretKey
                if (existing != null) {
                    cachedKey = existing
                    existing
                } else {
                    val kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER)
                    kg.init(
                        KeyGenParameterSpec.Builder(
                            KEY_ALIAS,
                            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
                        )
                            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                            .setKeySize(256)
                            .build(),
                    )
                    kg.generateKey().also { cachedKey = it }
                }
            }.getOrNull()
        }
    }

    fun encrypt(plaintext: String): String {
        if (plaintext.isEmpty()) return ""
        val key = getOrCreateKey() ?: return plaintext
        return runCatching { encryptWithKey(plaintext, key) }.getOrDefault(plaintext)
    }

    fun decrypt(stored: String): String {
        if (stored.isEmpty()) return ""
        if (!stored.startsWith(PREFIX)) return stored
        val key = getOrCreateKey() ?: return ""
        return runCatching { decryptWithKey(stored, key) }.getOrDefault("")
    }

    internal fun encryptWithKey(plaintext: String, key: SecretKey): String {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key)
        val iv = cipher.iv
        val ct = cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8))
        val enc = Base64.getEncoder()
        return "$PREFIX${enc.encodeToString(iv)}:${enc.encodeToString(ct)}"
    }

    internal fun decryptWithKey(stored: String, key: SecretKey): String {
        require(stored.startsWith(PREFIX)) { "Missing enc:v1 prefix" }
        val rest = stored.removePrefix(PREFIX)
        val parts = rest.split(":", limit = 2)
        require(parts.size == 2) { "Malformed encrypted payload" }
        val dec = Base64.getDecoder()
        val iv = dec.decode(parts[0])
        val ct = dec.decode(parts[1])
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
        return String(cipher.doFinal(ct), Charsets.UTF_8)
    }
}
