package com.qbrowse.android

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TabSwitchStabilityTest {
    private fun shouldAcceptSurfaceCallback(
        incomingGen: Long,
        currentGen: Long,
        surfaceValid: Boolean,
        liveGlassEnabled: Boolean,
    ): Boolean = liveGlassEnabled && surfaceValid && incomingGen >= currentGen

    private fun shouldBindDisplaySurface(
        boundSameSurface: Boolean,
        boundW: Int,
        boundH: Int,
        newW: Int,
        newH: Int,
    ): Boolean = !(boundSameSurface && boundW == newW && boundH == newH)

    @Test
    fun rejectsStaleOrInvalidSurfaceGenerations() {
        assertTrue(shouldAcceptSurfaceCallback(incomingGen = 2, currentGen = 2, surfaceValid = true, liveGlassEnabled = true))
        assertTrue(shouldAcceptSurfaceCallback(incomingGen = 3, currentGen = 2, surfaceValid = true, liveGlassEnabled = true))
        assertFalse(shouldAcceptSurfaceCallback(incomingGen = 1, currentGen = 2, surfaceValid = true, liveGlassEnabled = true))
        assertFalse(shouldAcceptSurfaceCallback(incomingGen = 3, currentGen = 2, surfaceValid = false, liveGlassEnabled = true))
        assertFalse(shouldAcceptSurfaceCallback(incomingGen = 3, currentGen = 2, surfaceValid = true, liveGlassEnabled = false))
    }

    @Test
    fun deduplicatesIdenticalDisplaySurfaceBind() {
        assertFalse(shouldBindDisplaySurface(boundSameSurface = true, boundW = 1080, boundH = 2340, newW = 1080, newH = 2340))
        assertTrue(shouldBindDisplaySurface(boundSameSurface = true, boundW = 1080, boundH = 2340, newW = 1080, newH = 2200))
        assertTrue(shouldBindDisplaySurface(boundSameSurface = false, boundW = 1080, boundH = 2340, newW = 1080, newH = 2340))
    }

    @Test
    fun pausesDisplaySurfaceOnlyOnceWhileAttached() {
        var attached = true
        var pauseCalls = 0
        fun pauseIfAttached() {
            if (attached) {
                attached = false
                pauseCalls++
            }
        }
        pauseIfAttached()
        pauseIfAttached()
        assertFalse(attached)
        org.junit.Assert.assertEquals(1, pauseCalls)
    }

    @Test
    fun defersSessionActivationUntilSurfaceAttached() {
        fun shouldActivateNow(
            desiredActive: Boolean,
            displaySurfaceAttached: Boolean,
            mediaPlaying: Boolean,
        ): Boolean = desiredActive && (displaySurfaceAttached || mediaPlaying)

        assertFalse(shouldActivateNow(desiredActive = true, displaySurfaceAttached = false, mediaPlaying = false))
        assertTrue(shouldActivateNow(desiredActive = true, displaySurfaceAttached = true, mediaPlaying = false))
        assertTrue(shouldActivateNow(desiredActive = true, displaySurfaceAttached = false, mediaPlaying = true))
        assertFalse(shouldActivateNow(desiredActive = false, displaySurfaceAttached = true, mediaPlaying = true))
    }
}
