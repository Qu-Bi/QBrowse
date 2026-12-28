package com.qbrowse.android

import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import androidx.browser.customtabs.CustomTabsService
import androidx.browser.customtabs.CustomTabsSessionToken
import com.qbrowse.android.engine.GeckoEngine

/**
 * Exposes QBrowse as an Android Custom Tabs provider so external apps
 * (Google News, Discover, Gmail, Slack, etc.) open links inside QBrowse's
 * Liquid Glass mini-browser with shared cookies, Shield, Smart Dark, and Passkeys.
 */
class QBrowseCustomTabsService : CustomTabsService() {
    override fun warmup(flags: Long): Boolean {
        Handler(Looper.getMainLooper()).post {
            runCatching { GeckoEngine.getRuntime(applicationContext) }
        }
        return true
    }

    override fun newSession(sessionToken: CustomTabsSessionToken): Boolean = true

    override fun mayLaunchUrl(
        sessionToken: CustomTabsSessionToken,
        url: Uri?,
        extras: Bundle?,
        otherLikelyBundles: MutableList<Bundle>?,
    ): Boolean = true

    override fun extraCommand(commandName: String, args: Bundle?): Bundle? = null

    override fun updateVisuals(sessionToken: CustomTabsSessionToken, bundle: Bundle?): Boolean = false

    override fun requestPostMessageChannel(
        sessionToken: CustomTabsSessionToken,
        postMessageOrigin: Uri,
    ): Boolean = false

    override fun postMessage(
        sessionToken: CustomTabsSessionToken,
        message: String,
        extras: Bundle?,
    ): Int = RESULT_FAILURE_DISALLOWED

    override fun validateRelationship(
        sessionToken: CustomTabsSessionToken,
        relation: Int,
        origin: Uri,
        extras: Bundle?,
    ): Boolean = false

    override fun receiveFile(
        sessionToken: CustomTabsSessionToken,
        uri: Uri,
        purpose: Int,
        extras: Bundle?,
    ): Boolean = false
}
