package com.qbrowse.android.ui.sheets

import android.content.Context
import android.content.ContextWrapper
import android.os.Build
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AutoFixHigh
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.CreditCard
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Fingerprint
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Security
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import com.qbrowse.android.model.VaultCredentialItem
import com.qbrowse.android.model.extractHost
import com.qbrowse.android.nativecore.QBrowseNativeBridge
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.ui.components.FaviconImage
import com.qbrowse.android.ui.components.QBrowseSlider
import com.qbrowse.android.ui.components.QBrowseSwitch
import com.qbrowse.android.ui.components.SlidingPillSwitcher
import com.qbrowse.android.ui.rememberQBrowseHaptics
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import kotlinx.coroutines.delay
import java.security.SecureRandom
import kotlin.math.roundToInt

private enum class VaultTab(val label: String) {
    LOGINS("Logins"),
    TWO_FA("2FA"),
    WALLET("Wallet"),
    GENERATOR("Gen"),
}

private enum class LoginSubFilter(val label: String) {
    ALL("All"),
    PASSWORDS("Passwords"),
    PASSKEYS("Passkeys"),
}

private enum class AddVaultType(val label: String) {
    LOGIN("Login"),
    TOTP("2FA"),
    CARD("Card"),
}

private tailrec fun Context.findFragmentActivity(): FragmentActivity? = when (this) {
    is FragmentActivity -> this
    is ContextWrapper -> baseContext.findFragmentActivity()
    else -> null
}

private fun String?.cleanTotpSecret(): String? =
    this?.trim()?.takeIf { it.isNotBlank() && !it.equals("null", ignoreCase = true) }

private fun formatTotp(code: String): String {
    val clean = code.trim()
    return if (clean.length == 6) "${clean.substring(0, 3)} ${clean.substring(3, 6)}" else clean
}

private fun domainMatches(itemDomain: String, currentHost: String): Boolean {
    if (currentHost.isBlank() || itemDomain.isBlank()) return false
    val h1 = extractHost(itemDomain).lowercase()
    val h2 = currentHost.lowercase()
    return h1 == h2 || h1.endsWith(".$h2") || h2.endsWith(".$h1")
}

private fun generateSecurePassword(
    length: Int,
    useUpper: Boolean,
    useLower: Boolean,
    useNumbers: Boolean,
    useSymbols: Boolean,
): String {
    val upper = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    val lower = "abcdefghijklmnopqrstuvwxyz"
    val digits = "0123456789"
    val symbols = "!@#\$%^&*()-_=+[]{};:,.?"
    val pool = buildString {
        if (useUpper) append(upper)
        if (useLower) append(lower)
        if (useNumbers) append(digits)
        if (useSymbols) append(symbols)
    }.ifEmpty { lower + digits }

    val rng = SecureRandom()
    val chars = CharArray(length.coerceIn(6, 64))
    for (i in chars.indices) {
        chars[i] = pool[rng.nextInt(pool.length)]
    }
    return String(chars)
}

@Composable
fun QVaultSheet(
    unlocked: Boolean,
    items: List<VaultCredentialItem>,
    canAutofillPage: Boolean,
    currentTabUrl: String? = null,
    bioUnlockEnabled: Boolean = true,
    hasPinSet: Boolean = false,
    hasMasterPassphrase: Boolean = false,
    autoLockMinutes: Int = 15,
    onSetBioUnlockEnabled: (Boolean) -> Unit = {},
    onSetAutoLockMinutes: (Int) -> Unit = {},
    onSetVaultPin: (String) -> Unit = {},
    onVerifyPasscode: (String) -> Boolean = { false },
    onUnlock: () -> Unit,
    onLock: () -> Unit,
    onAddCredential: (
        title: String,
        domain: String,
        username: String,
        password: String,
        totp: String?,
        itemType: String,
        cardNumber: String?,
        cardExpiry: String?,
        cardCvv: String?,
        cardBrand: String?,
    ) -> Unit,
    onDeleteCredential: (String) -> Unit,
    onAutofillCredential: (username: String, password: String) -> Unit,
    onCopiedNotice: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val context = LocalContext.current
    val haptics = rememberQBrowseHaptics()
    val clipboard = LocalClipboardManager.current

    var nowEpochSec by remember { mutableLongStateOf(System.currentTimeMillis() / 1000L) }
    var showAddDialog by remember { mutableStateOf(false) }
    var showSettingsView by remember { mutableStateOf(false) }
    var showPinSetupDialog by remember { mutableStateOf(false) }
    var passcodeInput by remember { mutableStateOf("") }
    var usePinMode by remember(hasPinSet) { mutableStateOf(hasPinSet) }
    var authMessage by remember { mutableStateOf<String?>(null) }

    var activeTab by remember { mutableStateOf(VaultTab.LOGINS) }
    var loginSubFilter by remember { mutableStateOf(LoginSubFilter.ALL) }
    var searchQuery by remember { mutableStateOf("") }
    var revealedIds by remember { mutableStateOf(setOf<String>()) }

    fun triggerBiometricUnlock() {
        val activity = context.findFragmentActivity()
        if (activity == null) {
            authMessage = "Unable to access system biometric prompt"
            return
        }
        val mgr = BiometricManager.from(activity)
        val candidates = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            listOf(
                BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL,
                BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL,
                BiometricManager.Authenticators.BIOMETRIC_STRONG,
                BiometricManager.Authenticators.BIOMETRIC_WEAK,
            )
        } else {
            listOf(
                BiometricManager.Authenticators.BIOMETRIC_STRONG,
                BiometricManager.Authenticators.BIOMETRIC_WEAK,
            )
        }

        var chosenAuth: Int? = null
        var lastResult = BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE
        for (candidate in candidates) {
            val res = mgr.canAuthenticate(candidate)
            lastResult = res
            if (res == BiometricManager.BIOMETRIC_SUCCESS) {
                chosenAuth = candidate
                break
            }
        }

        if (chosenAuth == null) {
            if (hasPinSet || hasMasterPassphrase) {
                authMessage = "Use your QVault PIN or Master Password"
            } else if (lastResult == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED ||
                lastResult == BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE ||
                lastResult == BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE
            ) {
                onCopiedNotice("No device lock enrolled — QVault unlocked")
                onUnlock()
            } else {
                authMessage = "Biometrics temporarily unavailable — try again"
            }
            return
        }

        val includesCredential = (chosenAuth and BiometricManager.Authenticators.DEVICE_CREDENTIAL) != 0
        val executor = ContextCompat.getMainExecutor(activity)
        val prompt = BiometricPrompt(
            activity,
            executor,
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    haptics.confirm()
                    authMessage = null
                    onUnlock()
                }

                override fun onAuthenticationFailed() {
                    haptics.reject()
                    authMessage = "Biometric not recognized — try again"
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    if (errorCode == BiometricPrompt.ERROR_USER_CANCELED ||
                        errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON
                    ) {
                        authMessage = "Cancelled — tap below to authenticate"
                    } else {
                        haptics.reject()
                        authMessage = errString.toString()
                    }
                }
            },
        )

        val builder = BiometricPrompt.PromptInfo.Builder()
            .setTitle("Unlock QVault")
            .setSubtitle("Verify with fingerprint, face, or device PIN")
            .setConfirmationRequired(false)
            .setAllowedAuthenticators(chosenAuth)
        if (!includesCredential) {
            builder.setNegativeButtonText("Cancel")
        }

        runCatching {
            prompt.authenticate(builder.build())
        }.onFailure { err ->
            authMessage = err.localizedMessage ?: "Biometric prompt failed"
        }
    }

    LaunchedEffect(unlocked, bioUnlockEnabled) {
        if (unlocked) {
            passcodeInput = ""
            authMessage = null
            while (true) {
                nowEpochSec = System.currentTimeMillis() / 1000L
                delay(1_000L)
            }
        } else {
            delay(180L)
            if (bioUnlockEnabled) {
                triggerBiometricUnlock()
            }
        }
    }

    val totpRemaining = (30L - (nowEpochSec % 30L)).toInt()
    val totpTick = nowEpochSec / 30L
    val currentHost = remember(currentTabUrl) {
        currentTabUrl?.takeIf { it.isNotBlank() && it != "qbrowse://newtab" }?.let { extractHost(it) }.orEmpty()
    }

    val dialogHazeState = rememberHazeState()
    var itemPendingDelete by remember { mutableStateOf<VaultCredentialItem?>(null) }
    Box(modifier = Modifier.fillMaxSize()) {
        Box(modifier = Modifier.fillMaxSize().hazeSource(dialogHazeState)) {
            GlassSheetContainer(
        title = if (showSettingsView) "QVault Settings" else "QVault",
        expandable = true,
        onDismiss = onDismiss,
        leadingIcon = {
            if (showSettingsView && unlocked) {
                IconButton(onClick = { showSettingsView = false }, modifier = Modifier.size(28.dp)) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back to vault", tint = qColors.textPrimary, modifier = Modifier.size(18.dp))
                }
            } else {
                Icon(Icons.Rounded.Key, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(20.dp))
            }
        },
        headerActions = {
            if (unlocked && !showSettingsView) {
                IconButton(onClick = { showAddDialog = true }, modifier = Modifier.size(30.dp)) {
                    Icon(Icons.Rounded.Add, contentDescription = "Add", tint = qColors.spaceAccent, modifier = Modifier.size(19.dp))
                }
                IconButton(onClick = { showSettingsView = true }, modifier = Modifier.size(30.dp)) {
                    Icon(Icons.Rounded.Settings, contentDescription = "QVault Settings", tint = qColors.textSecondary, modifier = Modifier.size(17.dp))
                }
                IconButton(onClick = {
                    showSettingsView = false
                    onLock()
                }, modifier = Modifier.size(30.dp)) {
                    Icon(Icons.Rounded.Lock, contentDescription = "Lock", tint = qColors.textSecondary, modifier = Modifier.size(17.dp))
                }
            }
        },
    ) {
        Box(modifier = Modifier.fillMaxWidth().weight(1f)) {
            val viewStateKey = when {
                !unlocked -> "locked"
                showSettingsView -> "settings"
                else -> "unlocked"
            }
            AnimatedContent(
                targetState = viewStateKey,
                transitionSpec = { fadeIn(tween(180)) togetherWith fadeOut(tween(120)) },
                label = "qvaultViewState",
            ) { vState ->
            when (vState) {
            "locked" -> {
                fun attemptPasscodeUnlock() {
                    if (onVerifyPasscode(passcodeInput)) {
                        haptics.confirm()
                        authMessage = null
                        passcodeInput = ""
                    } else {
                        haptics.reject()
                        authMessage = if (usePinMode && hasPinSet) "Incorrect QVault PIN" else "Incorrect Master Password"
                    }
                }
                val isPinSelected = hasPinSet && usePinMode
                val fieldStyle = TextStyle(
                    color = qColors.textPrimary,
                    fontSize = if (isPinSelected) 17.sp else 13.sp,
                    lineHeight = 20.sp,
                    fontFamily = FontFamily.Monospace,
                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                )
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState())
                        .padding(top = 6.dp, start = 2.dp, end = 2.dp, bottom = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    if (hasPinSet) {
                        SlidingPillSwitcher(
                            items = listOf(true to "Quick PIN", false to "Master Password"),
                            selected = usePinMode,
                            onSelect = {
                                usePinMode = it
                                passcodeInput = ""
                                authMessage = null
                            },
                            modifier = Modifier.fillMaxWidth(),
                            heightDp = 36,
                            fontSizeSp = 11.5f,
                        )
                    }

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .glassCard(shape = RoundedCornerShape(16.dp), backgroundColor = qColors.surfaceCard)
                            .padding(13.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Icon(Icons.Rounded.Shield, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(18.dp))
                        Text(
                            text = if (isPinSelected) {
                                "Enter your quick PIN to unlock QVault."
                            } else {
                                "Enter your Master Password to decrypt passwords, 2FA codes, cards, and passkeys."
                            },
                            color = qColors.textSecondary,
                            fontSize = 11.5.sp,
                            lineHeight = 16.sp,
                        )
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(
                            text = if (isPinSelected) "PIN CODE" else "MASTER PASSWORD",
                            color = qColors.textSecondary,
                            fontSize = 10.sp,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 0.8.sp,
                            modifier = Modifier.padding(horizontal = 4.dp),
                        )
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(
                                    shape = RoundedCornerShape(999.dp),
                                    backgroundColor = qColors.surfaceCard,
                                    borderColor = qColors.uniformBorder,
                                )
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                            contentAlignment = Alignment.CenterStart,
                        ) {
                            BasicTextField(
                                value = passcodeInput,
                                onValueChange = { next ->
                                    passcodeInput = if (isPinSelected) next.take(6) else next
                                },
                                singleLine = true,
                                textStyle = fieldStyle,
                                cursorBrush = SolidColor(qColors.spaceAccent),
                                visualTransformation = PasswordVisualTransformation(),
                                keyboardOptions = KeyboardOptions(
                                    keyboardType = if (isPinSelected) KeyboardType.NumberPassword else KeyboardType.Password,
                                    imeAction = ImeAction.Done,
                                ),
                                keyboardActions = KeyboardActions(onDone = { attemptPasscodeUnlock() }),
                                modifier = Modifier.fillMaxWidth(),
                                decorationBox = { inner ->
                                    Box(contentAlignment = Alignment.CenterStart) {
                                        if (passcodeInput.isEmpty()) {
                                            Text(
                                                text = if (isPinSelected) "••••" else "Enter master password…",
                                                style = fieldStyle.copy(color = qColors.textSecondary),
                                            )
                                        }
                                        inner()
                                    }
                                },
                            )
                        }
                    }

                    AnimatedVisibility(visible = !authMessage.isNullOrBlank()) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(
                                    shape = RoundedCornerShape(14.dp),
                                    backgroundColor = qColors.dangerRed.copy(alpha = 0.12f),
                                    borderColor = qColors.dangerRed.copy(alpha = 0.35f),
                                )
                                .padding(horizontal = 12.dp, vertical = 9.dp),
                        ) {
                            Text(
                                text = authMessage.orEmpty(),
                                color = qColors.dangerRed,
                                fontSize = 11.5.sp,
                                fontFamily = FontFamily.Monospace,
                            )
                        }
                    }

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .glassCard(
                                shape = RoundedCornerShape(999.dp),
                                backgroundColor = qColors.spaceAccent.copy(alpha = 0.20f),
                                borderColor = qColors.spaceAccent.copy(alpha = 0.52f),
                            )
                            .bounceClick { attemptPasscodeUnlock() }
                            .padding(vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(Icons.Rounded.VerifiedUser, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(7.dp))
                        Text("Unlock Vault", color = qColors.spaceAccent, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                    }

                    if (bioUnlockEnabled) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(
                                    shape = RoundedCornerShape(999.dp),
                                    backgroundColor = qColors.surfaceCard,
                                    borderColor = qColors.uniformBorder,
                                )
                                .bounceClick { triggerBiometricUnlock() }
                                .padding(vertical = 11.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Icon(Icons.Rounded.Fingerprint, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(7.dp))
                            Text("Unlock with Biometrics", color = qColors.textPrimary, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
            "settings" -> {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .glassCard(shape = RoundedCornerShape(16.dp), backgroundColor = qColors.surfaceCard)
                            .padding(horizontal = 14.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Biometric Unlock", color = qColors.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            Text("Fingerprint, Face, or Device PIN on open", color = qColors.textSecondary, fontSize = 11.sp)
                        }
                        QBrowseSwitch(
                            checked = bioUnlockEnabled,
                            onCheckedChange = { next ->
                                if (!next && !hasPinSet && !hasMasterPassphrase) {
                                    showPinSetupDialog = true
                                } else {
                                    onSetBioUnlockEnabled(next)
                                }
                            },
                        )
                    }

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .glassCard(shape = RoundedCornerShape(16.dp), backgroundColor = qColors.surfaceCard)
                            .bounceClick { showPinSetupDialog = true }
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("QVault PIN / Passcode", color = qColors.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            Text(
                                text = if (hasPinSet) "PIN configured • Tap to change" else "Required if biometric unlock is disabled",
                                color = qColors.textSecondary,
                                fontSize = 11.sp,
                            )
                        }
                        Text(
                            text = if (hasPinSet) "Change" else "Set PIN",
                            color = qColors.spaceAccent,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }

                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .glassCard(shape = RoundedCornerShape(16.dp), backgroundColor = qColors.surfaceCard)
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text("Auto-Lock Timeout", color = qColors.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        SlidingPillSwitcher(
                            items = listOf(1 to "1m", 5 to "5m", 15 to "15m", 0 to "Close"),
                            selected = autoLockMinutes,
                            onSelect = onSetAutoLockMinutes,
                            modifier = Modifier.fillMaxWidth(),
                            heightDp = 34,
                            fontSizeSp = 11f,
                        )
                    }

                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .glassCard(shape = RoundedCornerShape(16.dp), backgroundColor = qColors.surfaceCard)
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text("Vault Summary", color = qColors.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        Text(
                            text = "${items.size} total items • E2EE synced with QBrowse Desktop when signed in to QSync.",
                            color = qColors.textSecondary,
                            fontSize = 11.5.sp,
                        )
                    }

                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .glassCard(
                                shape = RoundedCornerShape(16.dp),
                                backgroundColor = qColors.spaceAccent.copy(alpha = 0.14f),
                                borderColor = qColors.spaceAccent.copy(alpha = 0.45f),
                            )
                            .bounceClick {
                                showSettingsView = false
                                onLock()
                            }
                            .padding(vertical = 12.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("Lock QVault Now", color = qColors.spaceAccent, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
            else -> {
                Column(modifier = Modifier.fillMaxSize()) {
                    // 1. Segmented 4-Tab Pill Switcher (Desktop QVault parity)
                    SlidingPillSwitcher(
                        items = VaultTab.entries.map { it to it.label },
                        selected = activeTab,
                        onSelect = { activeTab = it },
                        modifier = Modifier.fillMaxWidth(),
                        heightDp = 36,
                        fontSizeSp = 11.5f,
                    )

                    Spacer(Modifier.height(10.dp))

                    // 2. Search Bar (Logins, 2FA, Wallet)
                    if (activeTab != VaultTab.GENERATOR) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .glassCard(shape = RoundedCornerShape(14.dp), backgroundColor = qColors.surfaceCard)
                                .padding(horizontal = 12.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(Icons.Rounded.Search, contentDescription = null, tint = qColors.textSecondary, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(8.dp))
                            Box(modifier = Modifier.weight(1f)) {
                                if (searchQuery.isEmpty()) {
                                    Text(
                                        text = when (activeTab) {
                                            VaultTab.LOGINS -> "Search logins, passkeys, or domains…"
                                            VaultTab.TWO_FA -> "Search 2FA authenticator codes…"
                                            VaultTab.WALLET -> "Search cards or addresses…"
                                            VaultTab.GENERATOR -> ""
                                        },
                                        color = qColors.textSecondary,
                                        fontSize = 12.sp,
                                    )
                                }
                                BasicTextField(
                                    value = searchQuery,
                                    onValueChange = { searchQuery = it },
                                    singleLine = true,
                                    textStyle = TextStyle(color = qColors.textPrimary, fontSize = 12.sp),
                                    cursorBrush = SolidColor(qColors.spaceAccent),
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                            if (searchQuery.isNotEmpty()) {
                                Icon(
                                    imageVector = Icons.Rounded.Close,
                                    contentDescription = "Clear search",
                                    tint = qColors.textSecondary,
                                    modifier = Modifier.size(16.dp).clickable { searchQuery = "" },
                                )
                            }
                        }
                        Spacer(Modifier.height(10.dp))
                    }

                    val q = searchQuery.trim().lowercase()

                    when (activeTab) {
                        VaultTab.LOGINS -> {
                            val loginPool = remember(items) {
                                items.filter { it.itemType != "card" && it.itemType != "address" }
                            }
                            val passkeyCount = remember(loginPool) { loginPool.count { it.itemType == "passkey" } }
                            val passwordCount = remember(loginPool) { loginPool.count { it.itemType != "passkey" } }

                            SlidingPillSwitcher(
                                items = listOf(
                                    LoginSubFilter.ALL to "All (${loginPool.size})",
                                    LoginSubFilter.PASSWORDS to "Passwords ($passwordCount)",
                                    LoginSubFilter.PASSKEYS to "Passkeys ($passkeyCount)",
                                ),
                                selected = loginSubFilter,
                                onSelect = { loginSubFilter = it },
                                modifier = Modifier.fillMaxWidth(),
                                heightDp = 34,
                                fontSizeSp = 11f,
                            )

                            Spacer(Modifier.height(10.dp))

                            val filteredLogins = remember(loginPool, loginSubFilter, q) {
                                loginPool.filter { item ->
                                    val matchesSub = when (loginSubFilter) {
                                        LoginSubFilter.ALL -> true
                                        LoginSubFilter.PASSWORDS -> item.itemType != "passkey"
                                        LoginSubFilter.PASSKEYS -> item.itemType == "passkey"
                                    }
                                    val matchesQuery = q.isEmpty() ||
                                        item.title.lowercase().contains(q) ||
                                        item.username.lowercase().contains(q) ||
                                        item.domain.lowercase().contains(q)
                                    matchesSub && matchesQuery
                                }
                            }

                            if (filteredLogins.isEmpty()) {
                                VaultEmptyState(
                                    title = if (loginPool.isEmpty()) "No saved logins yet" else "No matching logins",
                                    subtitle = if (loginPool.isEmpty()) "Sign in to QSync or tap + to add a login." else "Try a different filter or search query.",
                                )
                            } else {
                                val matchingSite = remember(filteredLogins, currentHost) {
                                    if (currentHost.isBlank()) emptyList()
                                    else filteredLogins.filter { domainMatches(it.domain, currentHost) }
                                }
                                val otherItems = remember(filteredLogins, matchingSite) {
                                    val matchIds = matchingSite.map { it.id }.toSet()
                                    filteredLogins.filterNot { matchIds.contains(it.id) }
                                }

                                LazyColumn(
                                    modifier = Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    if (matchingSite.isNotEmpty()) {
                                        item("hdr_match") {
                                            VaultSectionLabel("MATCHING THIS SITE • $currentHost", qColors.spaceAccent)
                                        }
                                        items(matchingSite, key = { "m_${it.id}" }) { item ->
                                            LoginCredentialCard(
                                                item = item,
                                                totpTick = totpTick,
                                                totpRemaining = totpRemaining,
                                                revealed = revealedIds.contains(item.id),
                                                canAutofillPage = canAutofillPage,
                                                highlightSite = true,
                                                onToggleReveal = {
                                                    revealedIds = if (revealedIds.contains(item.id)) revealedIds - item.id else revealedIds + item.id
                                                },
                                                onCopyText = { txt, msg ->
                                                    clipboard.setText(AnnotatedString(txt))
                                                    haptics.confirm()
                                                    onCopiedNotice(msg)
                                                },
                                                onAutofill = { onAutofillCredential(item.username, item.password) },
                                                onDelete = { itemPendingDelete = item },
                                            )
                                        }
                                    }

                                    if (otherItems.isNotEmpty()) {
                                        if (matchingSite.isNotEmpty()) {
                                            item("hdr_all") {
                                                VaultSectionLabel("ALL LOGINS (${otherItems.size})", qColors.textSecondary)
                                            }
                                        }
                                        items(otherItems, key = { it.id }) { item ->
                                            LoginCredentialCard(
                                                item = item,
                                                totpTick = totpTick,
                                                totpRemaining = totpRemaining,
                                                revealed = revealedIds.contains(item.id),
                                                canAutofillPage = canAutofillPage,
                                                highlightSite = false,
                                                onToggleReveal = {
                                                    revealedIds = if (revealedIds.contains(item.id)) revealedIds - item.id else revealedIds + item.id
                                                },
                                                onCopyText = { txt, msg ->
                                                    clipboard.setText(AnnotatedString(txt))
                                                    haptics.confirm()
                                                    onCopiedNotice(msg)
                                                },
                                                onAutofill = { onAutofillCredential(item.username, item.password) },
                                                onDelete = { itemPendingDelete = item },
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        VaultTab.TWO_FA -> {
                            val totpItems = remember(items, q) {
                                items.filter {
                                    it.totpSecret.cleanTotpSecret() != null && (
                                        q.isEmpty() ||
                                            it.title.lowercase().contains(q) ||
                                            it.username.lowercase().contains(q) ||
                                            it.domain.lowercase().contains(q)
                                        )
                                }
                            }
                            if (totpItems.isEmpty()) {
                                VaultEmptyState(
                                    title = "No 2FA secrets",
                                    subtitle = "Tap + to add a TOTP authenticator secret or sync from QBrowse Desktop.",
                                )
                            } else {
                                LazyColumn(
                                    modifier = Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    items(totpItems, key = { "2fa_${it.id}" }) { item ->
                                        val cleanSecret = item.totpSecret.cleanTotpSecret()
                                        val code = remember(cleanSecret, totpTick) {
                                            cleanSecret?.let { QBrowseNativeBridge.generateTotp(it) }.orEmpty()
                                        }
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .glassCard(shape = RoundedCornerShape(18.dp), backgroundColor = qColors.surfaceCard)
                                                .clickable(enabled = code.isNotBlank() && code != "------") {
                                                    clipboard.setText(AnnotatedString(code))
                                                    haptics.confirm()
                                                    onCopiedNotice("Copied 2FA code")
                                                }
                                                .padding(14.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            FaviconImage(url = item.domain, title = item.title, size = 30.dp, cornerRadius = 8.dp)
                                            Spacer(Modifier.width(10.dp))
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text(item.title, color = qColors.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                if (item.username.isNotBlank()) {
                                                    Text(item.username, color = qColors.textSecondary, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                }
                                            }
                                            Spacer(Modifier.width(10.dp))
                                            Text(
                                                text = formatTotp(code),
                                                color = qColors.spaceAccent,
                                                fontSize = 18.sp,
                                                fontWeight = FontWeight.Bold,
                                                fontFamily = FontFamily.Monospace,
                                            )
                                            Spacer(Modifier.width(10.dp))
                                            CountdownRing(remaining = totpRemaining, size = 28.dp)
                                        }
                                    }
                                }
                            }
                        }

                        VaultTab.WALLET -> {
                            val walletItems = remember(items, q) {
                                items.filter {
                                    (it.itemType == "card" || it.itemType == "address") && (
                                        q.isEmpty() ||
                                            it.title.lowercase().contains(q) ||
                                            (it.cardholderName ?: "").lowercase().contains(q) ||
                                            (it.addressSummary ?: "").lowercase().contains(q)
                                        )
                                }
                            }
                            if (walletItems.isEmpty()) {
                                VaultEmptyState(
                                    title = "Wallet is empty",
                                    subtitle = "Tap + to add a payment card or sync cards & addresses from Desktop.",
                                )
                            } else {
                                LazyColumn(
                                    modifier = Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    items(walletItems, key = { "w_${it.id}" }) { item ->
                                        val isCard = item.itemType == "card"
                                        val revealed = revealedIds.contains(item.id)
                                        Column(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .glassCard(shape = RoundedCornerShape(18.dp), backgroundColor = qColors.surfaceCard)
                                                .padding(14.dp),
                                            verticalArrangement = Arrangement.spacedBy(8.dp),
                                        ) {
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                verticalAlignment = Alignment.CenterVertically,
                                            ) {
                                                Box(
                                                    modifier = Modifier
                                                        .size(32.dp)
                                                        .glassCard(
                                                            shape = RoundedCornerShape(10.dp),
                                                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.14f),
                                                            borderColor = qColors.spaceAccent.copy(alpha = 0.40f),
                                                        ),
                                                    contentAlignment = Alignment.Center,
                                                ) {
                                                    Icon(
                                                        imageVector = if (isCard) Icons.Rounded.CreditCard else Icons.Rounded.LocationOn,
                                                        contentDescription = null,
                                                        tint = qColors.spaceAccent,
                                                        modifier = Modifier.size(17.dp),
                                                    )
                                                }
                                                Spacer(Modifier.width(10.dp))
                                                Column(modifier = Modifier.weight(1f)) {
                                                    Text(
                                                        text = item.title.ifBlank { item.cardBrand ?: "Wallet Item" },
                                                        color = qColors.textPrimary,
                                                        fontSize = 14.sp,
                                                        fontWeight = FontWeight.Bold,
                                                        maxLines = 1,
                                                    )
                                                    if (isCard) {
                                                        val rawNum = item.cardNumber.orEmpty()
                                                        val displayNum = if (revealed || rawNum.length <= 4) rawNum
                                                        else "•••• •••• •••• ${rawNum.takeLast(4)}"
                                                        Text(
                                                            text = "$displayNum  ${item.cardExpiry.orEmpty()}",
                                                            color = qColors.textSecondary,
                                                            fontSize = 12.sp,
                                                            fontFamily = FontFamily.Monospace,
                                                        )
                                                    } else {
                                                        Text(
                                                            text = item.addressSummary ?: item.notes,
                                                            color = qColors.textSecondary,
                                                            fontSize = 12.sp,
                                                            maxLines = 2,
                                                            overflow = TextOverflow.Ellipsis,
                                                        )
                                                    }
                                                }
                                                if (isCard && !item.cardNumber.isNullOrBlank()) {
                                                    IconButton(
                                                        onClick = {
                                                            revealedIds = if (revealed) revealedIds - item.id else revealedIds + item.id
                                                        },
                                                        modifier = Modifier.size(28.dp),
                                                    ) {
                                                        Icon(
                                                            imageVector = if (revealed) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                                                            contentDescription = "Reveal card",
                                                            tint = qColors.textSecondary,
                                                            modifier = Modifier.size(16.dp),
                                                        )
                                                    }
                                                }
                                            }
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                            ) {
                                                if (isCard && !item.cardNumber.isNullOrBlank()) {
                                                    SmallActionChip("Copy Number", Icons.Rounded.ContentCopy) {
                                                        clipboard.setText(AnnotatedString(item.cardNumber))
                                                        haptics.confirm()
                                                        onCopiedNotice("Card number copied")
                                                    }
                                                }
                                                if (isCard && !item.cardCvv.isNullOrBlank()) {
                                                    SmallActionChip("CVV", Icons.Rounded.Security) {
                                                        clipboard.setText(AnnotatedString(item.cardCvv))
                                                        haptics.confirm()
                                                        onCopiedNotice("CVV copied")
                                                    }
                                                }
                                                if (!isCard && !item.addressSummary.isNullOrBlank()) {
                                                    SmallActionChip("Copy Address", Icons.Rounded.ContentCopy) {
                                                        clipboard.setText(AnnotatedString(item.addressSummary))
                                                        haptics.confirm()
                                                        onCopiedNotice("Address copied")
                                                    }
                                                }
                                                Spacer(Modifier.weight(1f))
                                                IconButton(onClick = { itemPendingDelete = item }, modifier = Modifier.size(26.dp)) {
                                                    Icon(Icons.Rounded.DeleteOutline, contentDescription = "Delete", tint = qColors.textSecondary, modifier = Modifier.size(16.dp))
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        VaultTab.GENERATOR -> {
                            var genLen by remember { mutableIntStateOf(18) }
                            var useUpper by remember { mutableStateOf(true) }
                            var useLower by remember { mutableStateOf(true) }
                            var useDigits by remember { mutableStateOf(true) }
                            var useSymbols by remember { mutableStateOf(true) }
                            var generated by remember {
                                mutableStateOf(generateSecurePassword(18, true, true, true, true))
                            }

                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .verticalScroll(rememberScrollState()),
                                verticalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .glassCard(shape = RoundedCornerShape(18.dp), backgroundColor = qColors.surfaceCard)
                                        .padding(14.dp),
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    Text(
                                        text = generated,
                                        color = qColors.textPrimary,
                                        fontSize = 16.sp,
                                        fontWeight = FontWeight.Bold,
                                        fontFamily = FontFamily.Monospace,
                                    )
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        val strengthLabel = when {
                                            genLen >= 18 && useUpper && useDigits && useSymbols -> "Very Strong"
                                            genLen >= 12 -> "Strong"
                                            else -> "Medium"
                                        }
                                        Text(
                                            text = "$strengthLabel • $genLen chars",
                                            color = if (strengthLabel == "Medium") qColors.spaceAccent else qColors.shieldGreen,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            SmallActionChip("Regenerate", Icons.Rounded.Refresh) {
                                                haptics.tap()
                                                generated = generateSecurePassword(genLen, useUpper, useLower, useDigits, useSymbols)
                                            }
                                            SmallActionChip("Copy", Icons.Rounded.ContentCopy) {
                                                clipboard.setText(AnnotatedString(generated))
                                                haptics.confirm()
                                                onCopiedNotice("Generated password copied")
                                            }
                                        }
                                    }
                                }

                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .glassCard(shape = RoundedCornerShape(16.dp), backgroundColor = qColors.surfaceCard)
                                        .padding(horizontal = 14.dp, vertical = 10.dp),
                                ) {
                                    Text("Length: $genLen", color = qColors.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                    QBrowseSlider(
                                        value = genLen.toFloat(),
                                        onValueChange = {
                                            genLen = it.roundToInt().coerceIn(8, 48)
                                            generated = generateSecurePassword(genLen, useUpper, useLower, useDigits, useSymbols)
                                        },
                                        valueRange = 8f..48f,
                                    )
                                }

                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    GeneratorToggleChip("A-Z", useUpper, Modifier.weight(1f)) {
                                        useUpper = !useUpper
                                        generated = generateSecurePassword(genLen, useUpper, useLower, useDigits, useSymbols)
                                    }
                                    GeneratorToggleChip("a-z", useLower, Modifier.weight(1f)) {
                                        useLower = !useLower
                                        generated = generateSecurePassword(genLen, useUpper, useLower, useDigits, useSymbols)
                                    }
                                    GeneratorToggleChip("0-9", useDigits, Modifier.weight(1f)) {
                                        useDigits = !useDigits
                                        generated = generateSecurePassword(genLen, useUpper, useLower, useDigits, useSymbols)
                                    }
                                    GeneratorToggleChip("!@#", useSymbols, Modifier.weight(1f)) {
                                        useSymbols = !useSymbols
                                        generated = generateSecurePassword(genLen, useUpper, useLower, useDigits, useSymbols)
                                    }
                                }
                            }
                        }
                    }
                }
            }
            }
            }
        }
    }
    }

    itemPendingDelete?.let { pending ->
        GlassModalDialog(
            title = "Delete saved item?",
            onDismiss = { itemPendingDelete = null },
            hazeState = dialogHazeState,
            confirmLabel = com.qbrowse.android.i18n.LocalQStrings.current.delete,
            dismissLabel = com.qbrowse.android.i18n.LocalQStrings.current.cancel,
            onConfirm = {
                val id = pending.id
                itemPendingDelete = null
                onDeleteCredential(id)
            },
        ) {
            Text(
                text = "Remove \"${pending.title.ifBlank { pending.domain }}\" from QVault?",
                color = qColors.textSecondary,
                fontSize = 13.sp,
            )
        }
    }

    if (showPinSetupDialog) {
        var newPin by remember { mutableStateOf("") }
        var confirmPin by remember { mutableStateOf("") }
        var pinErr by remember { mutableStateOf<String?>(null) }

        GlassModalDialog(
            title = "Set QVault PIN / Passcode",
            onDismiss = { showPinSetupDialog = false },
            confirmLabel = "Save PIN",
            onConfirm = {
                when {
                    newPin.trim().length < 4 -> pinErr = "Minimum 4 characters required"
                    newPin.trim() != confirmPin.trim() -> pinErr = "PINs do not match"
                    else -> {
                        onSetVaultPin(newPin.trim())
                        showPinSetupDialog = false
                    }
                }
            },
            hazeState = dialogHazeState,
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "Enter at least 4 characters. Used when biometric unlock is disabled.",
                    color = qColors.textSecondary,
                    fontSize = 11.5.sp,
                )
                VaultDialogField(newPin, { newPin = it; pinErr = null }, "New PIN / Passcode", isPassword = true)
                VaultDialogField(confirmPin, { confirmPin = it; pinErr = null }, "Confirm PIN / Passcode", isPassword = true)
                if (!pinErr.isNullOrBlank()) {
                    Text(pinErr.orEmpty(), color = qColors.dangerRed, fontSize = 11.sp)
                }
            }
        }
    }

    if (showAddDialog) {
        var addType by remember { mutableStateOf(AddVaultType.LOGIN) }
        var title by remember { mutableStateOf("") }
        var domain by remember { mutableStateOf("") }
        var username by remember { mutableStateOf("") }
        var password by remember { mutableStateOf("") }
        var totp by remember { mutableStateOf("") }
        var cardNumber by remember { mutableStateOf("") }
        var cardExpiry by remember { mutableStateOf("") }
        var cardCvv by remember { mutableStateOf("") }

        val canSaveAdd = when (addType) {
            AddVaultType.LOGIN -> username.isNotBlank() && password.isNotBlank()
            AddVaultType.TOTP -> totp.isNotBlank()
            AddVaultType.CARD -> cardNumber.isNotBlank()
        }

        GlassModalDialog(
            title = "Add to QVault",
            onDismiss = { showAddDialog = false },
            confirmLabel = "Save",
            confirmEnabled = canSaveAdd,
            onConfirm = {
                when (addType) {
                    AddVaultType.LOGIN -> {
                        if (username.isNotBlank() && password.isNotBlank()) {
                            onAddCredential(title, domain, username, password, totp, "login", null, null, null, null)
                            showAddDialog = false
                        }
                    }
                    AddVaultType.TOTP -> {
                        if (totp.isNotBlank()) {
                            onAddCredential(title.ifBlank { "2FA Account" }, "", username, "", totp, "totp", null, null, null, null)
                            showAddDialog = false
                        }
                    }
                    AddVaultType.CARD -> {
                        if (cardNumber.isNotBlank()) {
                            onAddCredential(title.ifBlank { "Payment Card" }, "", username, "", null, "card", cardNumber, cardExpiry, cardCvv, "Card")
                            showAddDialog = false
                        }
                    }
                }
            },
            hazeState = dialogHazeState,
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SlidingPillSwitcher(
                    items = AddVaultType.entries.map { it to it.label },
                    selected = addType,
                    onSelect = { addType = it },
                    modifier = Modifier.fillMaxWidth(),
                    heightDp = 34,
                    fontSizeSp = 11f,
                )
                Spacer(Modifier.height(2.dp))
                when (addType) {
                    AddVaultType.LOGIN -> {
                        VaultDialogField(title, { title = it }, "Title (e.g. GitHub)")
                        VaultDialogField(domain, { domain = it }, "Domain (e.g. github.com)")
                        VaultDialogField(username, { username = it }, "Username / Email")
                        VaultDialogField(password, { password = it }, "Password", isPassword = true)
                        VaultDialogField(totp, { totp = it }, "TOTP Secret (optional)")
                    }
                    AddVaultType.TOTP -> {
                        VaultDialogField(title, { title = it }, "Service (e.g. Discord)")
                        VaultDialogField(username, { username = it }, "Account / Email")
                        VaultDialogField(totp, { totp = it }, "Base32 TOTP Secret")
                    }
                    AddVaultType.CARD -> {
                        VaultDialogField(title, { title = it }, "Card Label (e.g. Personal Visa)")
                        VaultDialogField(username, { username = it }, "Cardholder Name")
                        VaultDialogField(cardNumber, { cardNumber = it }, "Card Number")
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Box(Modifier.weight(1f)) {
                                VaultDialogField(cardExpiry, { cardExpiry = it }, "MM/YY")
                            }
                            Box(Modifier.weight(1f)) {
                                VaultDialogField(cardCvv, { cardCvv = it }, "CVV", isPassword = true)
                            }
                        }
                    }
                }
            }
        }
    }
    }
}

@Composable
private fun LoginCredentialCard(
    item: VaultCredentialItem,
    totpTick: Long,
    totpRemaining: Int,
    revealed: Boolean,
    canAutofillPage: Boolean,
    highlightSite: Boolean,
    onToggleReveal: () -> Unit,
    onCopyText: (String, String) -> Unit,
    onAutofill: () -> Unit,
    onDelete: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val isPasskey = item.itemType == "passkey"
    val cleanTotp = item.totpSecret.cleanTotpSecret()
    val totp = remember(cleanTotp, totpTick) {
        cleanTotp?.let { QBrowseNativeBridge.generateTotp(it) }
    }
    val cleanHost = remember(item.domain) {
        item.domain.takeIf { it.isNotBlank() }?.let { extractHost(it) }.orEmpty()
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .glassCard(
                shape = RoundedCornerShape(18.dp),
                backgroundColor = if (highlightSite) qColors.spaceAccent.copy(alpha = 0.08f) else qColors.surfaceCard,
                borderColor = if (highlightSite) qColors.spaceAccent.copy(alpha = 0.35f) else qColors.uniformBorder,
            )
            .padding(14.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (isPasskey) {
                Box(
                    modifier = Modifier
                        .size(30.dp)
                        .glassCard(
                            shape = RoundedCornerShape(9.dp),
                            backgroundColor = qColors.torPurple.copy(alpha = 0.16f),
                            borderColor = qColors.torPurple.copy(alpha = 0.45f),
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Rounded.Fingerprint, contentDescription = "Passkey", tint = qColors.torPurple, modifier = Modifier.size(18.dp))
                }
            } else {
                FaviconImage(url = item.domain, title = item.title, size = 30.dp, cornerRadius = 8.dp)
            }
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(item.title, color = qColors.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (item.username.isNotBlank()) {
                    Text(item.username, color = qColors.textSecondary, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                if (cleanHost.isNotBlank()) {
                    Text(cleanHost, color = qColors.textSecondary.copy(alpha = 0.72f), fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }

            if (isPasskey) {
                Box(
                    modifier = Modifier
                        .glassCard(
                            shape = RoundedCornerShape(10.dp),
                            backgroundColor = qColors.torPurple.copy(alpha = 0.14f),
                            borderColor = qColors.torPurple.copy(alpha = 0.45f),
                        )
                        .padding(horizontal = 8.dp, vertical = 4.dp),
                ) {
                    Text("Passkey", color = qColors.torPurple, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                }
            } else if (!totp.isNullOrBlank() && totp != "------") {
                Row(
                    modifier = Modifier
                        .glassCard(
                            shape = RoundedCornerShape(12.dp),
                            backgroundColor = qColors.spaceAccent.copy(alpha = 0.14f),
                            borderColor = qColors.spaceAccent.copy(alpha = 0.45f),
                        )
                        .clickable { onCopyText(totp, "Copied 2FA code") }
                        .padding(horizontal = 9.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = formatTotp(totp),
                        color = qColors.spaceAccent,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                    )
                    Spacer(Modifier.width(6.dp))
                    CountdownRing(remaining = totpRemaining, size = 18.dp)
                }
            }
        }

        if (revealed && item.password.isNotBlank()) {
            Spacer(Modifier.height(8.dp))
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .glassCard(shape = RoundedCornerShape(10.dp), backgroundColor = Color.White.copy(alpha = 0.04f))
                    .padding(horizontal = 10.dp, vertical = 6.dp),
            ) {
                Text(
                    text = item.password,
                    color = qColors.textPrimary,
                    fontSize = 12.sp,
                    fontFamily = FontFamily.Monospace,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        Spacer(Modifier.height(10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (canAutofillPage && item.password.isNotBlank()) {
                SmallActionChip("Fill", Icons.Rounded.AutoFixHigh) { onAutofill() }
            }
            if (item.username.isNotBlank()) {
                SmallActionChip("User", Icons.Rounded.Person) { onCopyText(item.username, "Username copied") }
            }
            if (item.password.isNotBlank()) {
                SmallActionChip("Pass", Icons.Rounded.ContentCopy) { onCopyText(item.password, "Password copied") }
                IconButton(onClick = onToggleReveal, modifier = Modifier.size(26.dp)) {
                    Icon(
                        imageVector = if (revealed) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                        contentDescription = "Toggle password",
                        tint = qColors.textSecondary,
                        modifier = Modifier.size(16.dp),
                    )
                }
            }
            Spacer(Modifier.weight(1f))
            IconButton(onClick = onDelete, modifier = Modifier.size(26.dp)) {
                Icon(Icons.Rounded.DeleteOutline, contentDescription = "Delete", tint = qColors.textSecondary, modifier = Modifier.size(16.dp))
            }
        }
    }
}

@Composable
private fun CountdownRing(remaining: Int, size: Dp = 24.dp) {
    val qColors = LocalQBrowseColors.current
    val sweep = ((remaining.coerceIn(0, 30) / 30f) * 360f)
    val ringColor = when {
        remaining <= 5 -> qColors.dangerRed
        remaining <= 10 -> Color(0xFFF59E0B)
        else -> qColors.spaceAccent
    }
    Box(modifier = Modifier.size(size), contentAlignment = Alignment.Center) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val strokePx = 2.4.dp.toPx()
            drawArc(
                color = Color.White.copy(alpha = 0.14f),
                startAngle = 0f,
                sweepAngle = 360f,
                useCenter = false,
                style = Stroke(width = strokePx),
            )
            drawArc(
                color = ringColor,
                startAngle = -90f,
                sweepAngle = sweep,
                useCenter = false,
                style = Stroke(width = strokePx, cap = StrokeCap.Round),
            )
        }
        if (size >= 24.dp) {
            Text(
                text = remaining.toString(),
                color = ringColor,
                fontSize = 9.sp,
                fontWeight = FontWeight.Bold,
                fontFamily = FontFamily.Monospace,
            )
        }
    }
}

@Composable
private fun VaultSectionLabel(text: String, color: Color) {
    Text(
        text = text,
        color = color,
        fontSize = 10.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = 0.8.sp,
        modifier = Modifier.padding(top = 2.dp),
    )
}

@Composable
private fun VaultEmptyState(title: String, subtitle: String) {
    val qColors = LocalQBrowseColors.current
    Column(
        modifier = Modifier.fillMaxWidth().padding(top = 54.dp, start = 16.dp, end = 16.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(title, color = qColors.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(4.dp))
        Text(subtitle, color = qColors.textSecondary, fontSize = 12.sp)
    }
}

@Composable
private fun GeneratorToggleChip(
    label: String,
    active: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    Box(
        modifier = modifier
            .glassCard(
                shape = RoundedCornerShape(12.dp),
                backgroundColor = if (active) qColors.spaceAccent.copy(alpha = 0.16f) else qColors.surfaceCard,
                borderColor = if (active) qColors.spaceAccent.copy(alpha = 0.50f) else qColors.uniformBorder,
            )
            .bounceClick { onClick() }
            .padding(vertical = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            color = if (active) qColors.spaceAccent else qColors.textSecondary,
            fontSize = 12.sp,
            fontWeight = FontWeight.Bold,
            fontFamily = FontFamily.Monospace,
        )
    }
}

@Composable
private fun SmallActionChip(
    label: String,
    icon: ImageVector,
    onClick: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    Row(
        modifier = Modifier
            .glassCard(shape = RoundedCornerShape(999.dp), backgroundColor = qColors.surfaceCard)
            .bounceClick { onClick() }
            .padding(horizontal = 10.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(13.dp))
        Spacer(Modifier.width(4.dp))
        Text(label, color = qColors.textPrimary, fontSize = 11.sp, fontWeight = FontWeight.Medium)
    }
}

@Composable
private fun VaultDialogField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    isPassword: Boolean = false,
    imeAction: ImeAction = ImeAction.Next,
    onImeAction: () -> Unit = {},
) {
    val qColors = LocalQBrowseColors.current
    val fieldStyle = TextStyle(
        color = qColors.textPrimary,
        fontSize = 13.sp,
        lineHeight = 18.sp,
        platformStyle = PlatformTextStyle(includeFontPadding = false),
    )
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .glassCard(shape = RoundedCornerShape(12.dp), backgroundColor = qColors.surfaceCard)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        contentAlignment = Alignment.CenterStart,
    ) {
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = true,
            visualTransformation = if (isPassword) PasswordVisualTransformation() else VisualTransformation.None,
            textStyle = fieldStyle,
            cursorBrush = SolidColor(qColors.spaceAccent),
            keyboardOptions = KeyboardOptions(
                keyboardType = if (isPassword) KeyboardType.Password else KeyboardType.Text,
                imeAction = imeAction,
            ),
            keyboardActions = KeyboardActions(onDone = { onImeAction() }),
            modifier = Modifier.fillMaxWidth(),
            decorationBox = { innerTextField ->
                Box(contentAlignment = Alignment.CenterStart) {
                    if (value.isEmpty()) {
                        Text(placeholder, style = fieldStyle.copy(color = qColors.textSecondary))
                    }
                    innerTextField()
                }
            },
        )
    }
}
