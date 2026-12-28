package com.qbrowse.android.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import javax.crypto.KeyGenerator

class SecretCryptoTest {
    private fun generateTestKey() = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()

    @Test
    fun encryptAndDecrypt_roundTripsUtf8Payload() {
        val key = generateTestKey()
        val secret = "passphrase-✓-p@ssword-12345"
        val encrypted = SecretCrypto.encryptWithKey(secret, key)
        assertTrue(encrypted.startsWith("enc:v1:"))
        assertFalse(encrypted.contains(secret))
        assertEquals(secret, SecretCrypto.decryptWithKey(encrypted, key))
    }

    @Test
    fun decrypt_returnsLegacyPlaintextUnchanged() {
        assertEquals("", SecretCrypto.decrypt(""))
        assertEquals("legacy_plaintext_value", SecretCrypto.decrypt("legacy_plaintext_value"))
    }
}
