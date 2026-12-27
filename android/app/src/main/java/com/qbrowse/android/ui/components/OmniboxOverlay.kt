package com.qbrowse.android.ui.components

import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import android.view.textclassifier.TextClassifier
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.Calculate
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentPaste
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.NorthWest
import androidx.compose.material.icons.rounded.Public
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.ViewCarousel
import com.qbrowse.android.i18n.LocalQStrings
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.qbrowse.android.data.LiveSuggestClient
import com.qbrowse.android.model.AddressBarPosition
import com.qbrowse.android.model.BookmarkEntry
import com.qbrowse.android.model.BrowserTab
import com.qbrowse.android.model.HistoryEntry
import com.qbrowse.android.model.RecentSearchEntry
import com.qbrowse.android.model.SearchEngine
import com.qbrowse.android.theme.LocalLiveGlGlassActive
import com.qbrowse.android.theme.LocalQBrowseColors
import com.qbrowse.android.theme.bounceClick
import com.qbrowse.android.theme.glassCard
import com.qbrowse.android.theme.liquidGlassSurface
import com.qbrowse.android.theme.qStatusBarsPadding
import com.qbrowse.android.ui.rememberQBrowseHaptics

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun OmniboxOverlay(
    initialQuery: String,
    searchEngine: SearchEngine,
    liveSuggestions: List<String>,
    openTabs: List<BrowserTab>,
    bookmarks: List<BookmarkEntry>,
    history: List<HistoryEntry>,
    recentSearches: List<RecentSearchEntry> = emptyList(),
    recentSearchesEnabled: Boolean = true,
    clipboardLinkSuggestionsEnabled: Boolean = true,
    addressBarPosition: AddressBarPosition = AddressBarPosition.BOTTOM,
    onQueryChanged: (String) -> Unit,
    onSelectTab: (Long) -> Unit,
    onDeleteRecentSearch: (String) -> Unit = {},
    onClearRecentSearches: () -> Unit = {},
    onOpenQrScanner: () -> Unit = {},
    onSubmit: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val qColors = LocalQBrowseColors.current
    val s = LocalQStrings.current
    val haptics = rememberQBrowseHaptics()
    var tfv by remember(initialQuery) {
        mutableStateOf(
            TextFieldValue(
                text = initialQuery,
                selection = TextRange(0, initialQuery.length),
            ),
        )
    }
    val query = tfv.text
    val focusRequester = remember { FocusRequester() }
    val context = LocalContext.current
    val clipboardManager = remember(context) {
        context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
    }
    val legacyClipboardUrl = remember(clipboardLinkSuggestionsEnabled) {
        if (!clipboardLinkSuggestionsEnabled || Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ""
        } else {
            val raw = runCatching {
                clipboardManager?.primaryClip?.getItemAt(0)?.coerceToText(context)?.toString()?.trim().orEmpty()
            }.getOrDefault("")
            if (raw.startsWith("http://", ignoreCase = true) ||
                raw.startsWith("https://", ignoreCase = true) ||
                raw.startsWith("magnet:?", ignoreCase = true)
            ) raw else ""
        }
    }
    val hasClipboardLinkMeta = remember(clipboardLinkSuggestionsEnabled) {
        if (!clipboardLinkSuggestionsEnabled || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            false
        } else {
            val desc = runCatching { clipboardManager?.primaryClipDescription }.getOrNull()
            if (desc == null) {
                false
            } else {
                val urlConfidence = if (desc.classificationStatus == ClipDescription.CLASSIFICATION_COMPLETE) {
                    desc.getConfidenceScore(TextClassifier.TYPE_URL)
                } else {
                    0f
                }
                urlConfidence >= 0.5f || desc.hasMimeType("text/uri-list")
            }
        }
    }

    LaunchedEffect(Unit) {
        focusRequester.requestFocus()
    }

    val qLower = query.trim().lowercase()
    val mathAnswer = remember(query) { LiveSuggestClient.tryEvalMath(query) }
    val instantDomains = remember(qLower) { LiveSuggestClient.instantTopSiteMatches(qLower) }
    val tabMatches = remember(qLower, openTabs) {
        if (qLower.length < 2) emptyList()
        else openTabs.filter { !it.isNewTab && (it.title.lowercase().contains(qLower) || it.url.lowercase().contains(qLower)) }.take(2)
    }
    val bookmarkMatches = remember(qLower, bookmarks) {
        if (qLower.isEmpty()) bookmarks.take(3)
        else bookmarks.filter { it.title.lowercase().contains(qLower) || it.url.lowercase().contains(qLower) }.take(3)
    }
    val historyMatches = remember(qLower, history) {
        if (qLower.isEmpty()) history.take(4)
        else history.filter { it.title.lowercase().contains(qLower) || it.url.lowercase().contains(qLower) }.take(4)
    }
    val recentSearchMatches = remember(qLower, recentSearches, recentSearchesEnabled) {
        if (!recentSearchesEnabled) emptyList()
        else if (qLower.isEmpty()) recentSearches.take(7)
        else recentSearches.filter { it.query.lowercase().contains(qLower) }.take(5)
    }

    val hasClipboard = clipboardLinkSuggestionsEnabled && (legacyClipboardUrl.isNotEmpty() || hasClipboardLinkMeta)
    val hasAnyResults = hasClipboard ||
        mathAnswer != null ||
        instantDomains.isNotEmpty() ||
        tabMatches.isNotEmpty() ||
        liveSuggestions.isNotEmpty() ||
        recentSearchMatches.isNotEmpty() ||
        bookmarkMatches.isNotEmpty() ||
        historyMatches.isNotEmpty()

    val isGlGlass = LocalLiveGlGlassActive.current
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(if (isGlGlass) Color(0x4004060A) else Color(0x7004060A))
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onDismiss,
            )
            .qStatusBarsPadding()
            .navigationBarsPadding()
            .imePadding()
            .padding(horizontal = 14.dp, vertical = 12.dp),
    ) {
        val isTop = addressBarPosition == AddressBarPosition.TOP
        val renderInputBar: @Composable () -> Unit = {
            // Frosted Glass Omnibox input bar
            WebBackdropGlassContainer(
                shape = RoundedCornerShape(26.dp),
                webBackdrop = null,
                borderColor = qColors.spaceAccent.copy(alpha = 0.55f),
                tintScale = 0.72f,
                priority = 1,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(54.dp),
            ) {
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = {},
                    )
                    .padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    imageVector = Icons.Rounded.Search,
                    contentDescription = null,
                    tint = qColors.spaceAccent,
                    modifier = Modifier.size(20.dp),
                )
                Spacer(Modifier.width(10.dp))
                Box(modifier = Modifier.weight(1f)) {
                    if (query.isEmpty()) {
                        Text(
                            text = String.format(s.omniboxPlaceholder, searchEngine.label),
                            color = qColors.textSecondary,
                            fontSize = 15.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    BasicTextField(
                        value = tfv,
                        onValueChange = {
                            tfv = it
                            onQueryChanged(it.text)
                        },
                        singleLine = true,
                        textStyle = TextStyle(
                            color = qColors.textPrimary,
                            fontSize = 15.sp,
                            lineHeight = 20.sp,
                            platformStyle = PlatformTextStyle(includeFontPadding = false),
                        ),
                        cursorBrush = SolidColor(qColors.spaceAccent),
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Uri,
                            autoCorrectEnabled = false,
                            imeAction = ImeAction.Go,
                        ),
                        keyboardActions = KeyboardActions(onGo = { onSubmit(query) }),
                        modifier = Modifier
                            .fillMaxWidth()
                            .focusRequester(focusRequester),
                    )
                }
                if (query.isNotEmpty()) {
                    IconButton(
                        onClick = {
                            tfv = TextFieldValue("")
                            onQueryChanged("")
                        },
                        modifier = Modifier.size(32.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Close,
                            contentDescription = "Clear",
                            tint = qColors.textSecondary,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
                IconButton(
                    onClick = onOpenQrScanner,
                    modifier = Modifier.size(32.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.QrCodeScanner,
                        contentDescription = s.scanQr,
                        tint = qColors.spaceAccent,
                        modifier = Modifier.size(19.dp),
                    )
                }
            }
            }
        }
        val renderBangsRow: @Composable () -> Unit = {
            // Sleek single-line horizontal Quick Search Bangs inside one blurred glass pill
            WebBackdropGlassContainer(
                shape = RoundedCornerShape(999.dp),
                webBackdrop = null,
                borderColor = qColors.uniformBorder,
                priority = 1,
                modifier = Modifier.fillMaxWidth(),
            ) {
                LazyRow(
                    contentPadding = PaddingValues(horizontal = 6.dp, vertical = 5.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    items(listOf("!g Google", "!yt YouTube", "!gh GitHub", "!w Wiki", "!ddg DDG", "!t Torrents")) { chip ->
                        val prefix = chip.substringBefore(" ") + " "
                        Box(
                            modifier = Modifier
                                .glassCard(
                                    shape = RoundedCornerShape(999.dp),
                                    backgroundColor = Color.White.copy(alpha = 0.08f),
                                    borderColor = qColors.uniformBorder.copy(alpha = 0.55f),
                                )
                                .bounceClick {
                                    haptics.tap()
                                    val next = if (!query.startsWith(prefix)) prefix + query.trimStart() else query
                                    tfv = TextFieldValue(next, TextRange(next.length))
                                    onQueryChanged(next)
                                }
                                .padding(horizontal = 11.dp, vertical = 6.dp),
                        ) {
                            Text(
                                text = chip,
                                color = qColors.spaceAccent,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                            )
                        }
                    }
                }
            }
        }
        val renderSuggestionsList: @Composable () -> Unit = {
            if (hasAnyResults) {
                WebBackdropGlassContainer(
                    shape = RoundedCornerShape(24.dp),
                    webBackdrop = null,
                    borderColor = qColors.uniformBorder,
                    priority = 1,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = {},
                        )
                        .padding(vertical = 8.dp),
                ) {
                    if (hasClipboard) {
                        item("clip") {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        haptics.tap()
                                        val target = if (legacyClipboardUrl.isNotEmpty()) {
                                            legacyClipboardUrl
                                        } else {
                                            runCatching {
                                                clipboardManager?.primaryClip
                                                    ?.getItemAt(0)
                                                    ?.coerceToText(context)
                                                    ?.toString()
                                                    ?.trim()
                                                    .orEmpty()
                                            }.getOrDefault("")
                                        }
                                        if (target.isNotBlank()) onSubmit(target)
                                    }
                                    .padding(horizontal = 14.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(Icons.Rounded.ContentPaste, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(10.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = if (legacyClipboardUrl.isNotEmpty()) "Paste & Go" else "Open copied link",
                                        color = qColors.spaceAccent,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                    Text(
                                        text = legacyClipboardUrl.ifEmpty { "Link detected in clipboard • Tap to open" },
                                        color = qColors.textSecondary,
                                        fontSize = 12.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                        }
                    }

                    if (mathAnswer != null) {
                        item("math") {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { onSubmit(query) }
                                    .padding(horizontal = 14.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(Icons.Rounded.Calculate, contentDescription = null, tint = qColors.shieldGreen, modifier = Modifier.size(19.dp))
                                Spacer(Modifier.width(10.dp))
                                Text("= $mathAnswer", color = qColors.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }

                    // 0ms Instant Top-Site Domain Autocomplete
                    items(instantDomains, key = { "top_$it" }) { domain ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    haptics.tap()
                                    onSubmit(domain)
                                }
                                .padding(horizontal = 14.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            FaviconImage(url = "https://$domain", title = domain, size = 24.dp, cornerRadius = 7.dp)
                            Spacer(Modifier.width(10.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(domain, color = qColors.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                                Text("Visit https://$domain", color = qColors.spaceAccent, fontSize = 11.sp, maxLines = 1)
                            }
                        }
                    }

                    items(tabMatches, key = { "tab_${it.id}" }) { tab ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    haptics.tap()
                                    onSelectTab(tab.id)
                                }
                                .padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            FaviconImage(url = tab.url, title = tab.title, size = 24.dp, cornerRadius = 7.dp)
                            Spacer(Modifier.width(10.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(tab.title, color = qColors.textPrimary, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text("Switch to tab • ${tab.displayHost}", color = qColors.spaceAccent, fontSize = 11.sp, maxLines = 1)
                            }
                            Icon(Icons.Rounded.ViewCarousel, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(16.dp))
                        }
                    }

                    items(liveSuggestions, key = { "sug_$it" }) { suggestion ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    haptics.tap()
                                    onSubmit(suggestion)
                                }
                                .padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(Icons.Rounded.Search, contentDescription = null, tint = qColors.textSecondary, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(12.dp))
                            Text(
                                text = suggestion,
                                color = qColors.textPrimary,
                                fontSize = 14.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            IconButton(
                                onClick = {
                                    tfv = TextFieldValue(suggestion, TextRange(suggestion.length))
                                    onQueryChanged(suggestion)
                                },
                                modifier = Modifier.size(28.dp),
                            ) {
                                Icon(Icons.Rounded.NorthWest, contentDescription = "Fill", tint = qColors.textSecondary, modifier = Modifier.size(15.dp))
                            }
                        }
                    }

                    if (recentSearchMatches.isNotEmpty() && liveSuggestions.isEmpty()) {
                        item("recent_searches_hdr") {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 14.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = "RECENT SEARCHES",
                                    color = qColors.textSecondary,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    letterSpacing = 0.7.sp,
                                )
                                Text(
                                    text = "Clear",
                                    color = qColors.spaceAccent,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier
                                        .bounceClick { onClearRecentSearches() }
                                        .padding(horizontal = 6.dp, vertical = 2.dp),
                                )
                            }
                        }
                        items(recentSearchMatches, key = { "rs_${it.id}" }) { entry ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { onSubmit(entry.query) }
                                    .padding(horizontal = 14.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(Icons.Rounded.History, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(17.dp))
                                Spacer(Modifier.width(12.dp))
                                Text(
                                    text = entry.query,
                                    color = qColors.textPrimary,
                                    fontSize = 13.5.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                IconButton(
                                    onClick = {
                                        tfv = TextFieldValue(entry.query, TextRange(entry.query.length))
                                        onQueryChanged(entry.query)
                                    },
                                    modifier = Modifier.size(26.dp),
                                ) {
                                    Icon(Icons.Rounded.NorthWest, contentDescription = "Fill", tint = qColors.textSecondary, modifier = Modifier.size(14.dp))
                                }
                                IconButton(
                                    onClick = { onDeleteRecentSearch(entry.id) },
                                    modifier = Modifier.size(26.dp),
                                ) {
                                    Icon(Icons.Rounded.Close, contentDescription = "Remove", tint = qColors.textSecondary, modifier = Modifier.size(14.dp))
                                }
                            }
                        }
                    }

                    items(bookmarkMatches, key = { "bm_${it.id}" }) { bm ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { onSubmit(bm.url) }
                                .padding(horizontal = 14.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            FaviconImage(url = bm.url, title = bm.title, size = 24.dp, cornerRadius = 7.dp)
                            Spacer(Modifier.width(10.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(bm.title, color = qColors.textPrimary, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(bm.url, color = qColors.textSecondary, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            Icon(Icons.Rounded.Bookmark, contentDescription = null, tint = qColors.spaceAccent, modifier = Modifier.size(15.dp))
                        }
                    }

                    items(historyMatches, key = { "hist_${it.id}" }) { h ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { onSubmit(h.url) }
                                .padding(horizontal = 14.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            FaviconImage(url = h.url, title = h.title, size = 24.dp, cornerRadius = 7.dp)
                            Spacer(Modifier.width(10.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(h.title, color = qColors.textPrimary, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(h.url, color = qColors.textSecondary, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            Icon(Icons.Rounded.Public, contentDescription = null, tint = qColors.textSecondary.copy(alpha = 0.6f), modifier = Modifier.size(14.dp))
                        }
                    }
                }
                }
            }
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .animateContentSize(spring(dampingRatio = 0.84f, stiffness = Spring.StiffnessMediumLow)),
            verticalArrangement = if (isTop) Arrangement.Top else Arrangement.Bottom,
        ) {
            if (isTop) {
                renderInputBar()
                Spacer(Modifier.height(10.dp))
                renderBangsRow()
                if (hasAnyResults) {
                    Spacer(Modifier.height(10.dp))
                    Box(modifier = Modifier.weight(1f, fill = false)) {
                        renderSuggestionsList()
                    }
                }
            } else {
                if (hasAnyResults) {
                    Box(modifier = Modifier.weight(1f, fill = false)) {
                        renderSuggestionsList()
                    }
                    Spacer(Modifier.height(10.dp))
                }
                renderBangsRow()
                Spacer(Modifier.height(10.dp))
                renderInputBar()
            }
        }
    }
}
