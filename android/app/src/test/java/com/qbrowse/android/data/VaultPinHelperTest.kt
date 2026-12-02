package com.qbrowse.android.data

import com.qbrowse.android.model.DockAction
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class VaultPinHelperTest {
    @Test
    fun pinHashingAndVerificationWorks() {
        val salt1 = VaultPinHelper.generateSaltHex()
        val salt2 = VaultPinHelper.generateSaltHex()
        val hash1 = VaultPinHelper.hashPin("4829", salt1)
        val hash2 = VaultPinHelper.hashPin("4829", salt2)

        assertNotEquals(hash1, hash2)
        assertTrue(VaultPinHelper.verifyPin("4829", salt1, hash1))
        assertFalse(VaultPinHelper.verifyPin("0000", salt1, hash1))
        assertFalse(VaultPinHelper.verifyPin("", salt1, hash1))
        assertFalse(VaultPinHelper.verifyPin("4829", salt2, hash1))
    }

    @Test
    fun reorderListSwapsWithoutDroppingOrDuplicatingItems() {
        val initial = listOf(
            DockAction.BACK,
            DockAction.FORWARD,
            DockAction.TABS,
            DockAction.AI,
            DockAction.MENU,
        )

        val step1 = VaultPinHelper.reorderList(initial, 0, 1)
        assertEquals(
            listOf(DockAction.FORWARD, DockAction.BACK, DockAction.TABS, DockAction.AI, DockAction.MENU),
            step1,
        )

        val step2 = VaultPinHelper.reorderList(step1, 1, 2)
        assertEquals(
            listOf(DockAction.FORWARD, DockAction.TABS, DockAction.BACK, DockAction.AI, DockAction.MENU),
            step2,
        )

        val step3 = VaultPinHelper.reorderList(step2, 2, 0)
        assertEquals(
            listOf(DockAction.BACK, DockAction.FORWARD, DockAction.TABS, DockAction.AI, DockAction.MENU),
            step3,
        )

        // Out-of-bounds is a safe no-op
        assertEquals(initial, VaultPinHelper.reorderList(initial, -1, 2))
        assertEquals(initial, VaultPinHelper.reorderList(initial, 0, 99))
    }
}
