'use strict';

module.exports = function registerExtensionsIpc(ctx) {
    const {
        BrowserWindow,
        assertTrustedAppShell,
        dialog,
        extensionEngine,
        ipcMain,
        rawUserscriptDownloadBypass,
        resolvePermissionTargetWindow
    } = ctx;

    // --- Extension Engine Shell IPCs ---
    ipcMain.handle('ext-list', async (event, { profileId } = {}) => {
        assertTrustedAppShell(event, 'ext-list');
        return await extensionEngine.listExtensions(profileId);
    });

    ipcMain.handle('ext-preview-cws', async (event, { extId, profileId } = {}) => {
        assertTrustedAppShell(event, 'ext-preview-cws');
        return await extensionEngine.previewCwsExtension(extId, profileId);
    });

    ipcMain.handle('ext-confirm-install-cws', async (event, { extId, stagedPath, profileId } = {}) => {
        assertTrustedAppShell(event, 'ext-confirm-install-cws');
        return await extensionEngine.confirmInstallCws(extId, stagedPath, profileId);
    });

    ipcMain.handle('ext-install-cws-direct', async (event, { extId, opts, profileId } = {}) => {
        assertTrustedAppShell(event, 'ext-install-cws-direct');
        return await extensionEngine.installCwsDirect(extId, opts, profileId);
    });

    ipcMain.handle('ext-pick-unpacked-folder', async (event) => {
        assertTrustedAppShell(event, 'ext-pick-unpacked-folder');
        const win = BrowserWindow.fromWebContents(event.sender) || ctx.mainWindow;
        const result = await dialog.showOpenDialog(win, {
            title: 'Select Unpacked Extension Folder',
            properties: ['openDirectory']
        });
        if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
            return { canceled: true, path: null };
        }
        return { canceled: false, path: result.filePaths[0] };
    });

    ipcMain.handle('ext-install-unpacked', async (event, { dirPath, profileId } = {}) => {
        assertTrustedAppShell(event, 'ext-install-unpacked');
        return await extensionEngine.installUnpackedExtension(dirPath, profileId);
    });

    ipcMain.handle('ext-set-enabled', async (event, { extId, enabled, profileId } = {}) => {
        assertTrustedAppShell(event, 'ext-set-enabled');
        return await extensionEngine.setExtensionEnabled(extId, enabled, profileId);
    });

    ipcMain.handle('ext-set-pinned', async (event, { extId, pinned, profileId } = {}) => {
        assertTrustedAppShell(event, 'ext-set-pinned');
        return await extensionEngine.setExtensionPinned(extId, pinned, profileId);
    });

    ipcMain.handle('ext-reload', async (event, { extId, profileId } = {}) => {
        assertTrustedAppShell(event, 'ext-reload');
        return await extensionEngine.reloadExtension(extId, profileId);
    });

    ipcMain.handle('ext-remove', async (event, { extId, profileId } = {}) => {
        assertTrustedAppShell(event, 'ext-remove');
        return await extensionEngine.removeExtension(extId, profileId);
    });

    ipcMain.handle('ext-trigger-action-click', async (event, { extId, tabInfo, profileId } = {}) => {
        assertTrustedAppShell(event, 'ext-trigger-action-click');
        return await extensionEngine.triggerActionClick(extId, tabInfo, profileId);
    });

    ipcMain.handle('ext-trigger-context-menu', async (event, { extId, menuItemId, info, profileId } = {}) => {
        assertTrustedAppShell(event, 'ext-trigger-context-menu');
        return await extensionEngine.triggerContextMenuClick(extId, menuItemId, info, profileId);
    });

    ipcMain.handle('ext-open-options', async (event, { extId, profileId } = {}) => {
        assertTrustedAppShell(event, 'ext-open-options');
        const url = extensionEngine.getOptionsUrl(extId, profileId);
        return { url };
    });

    ipcMain.handle('ext-sync-tabs', async (event, { windowId, tabs } = {}) => {
        assertTrustedAppShell(event, 'ext-sync-tabs');
        return extensionEngine.syncTabs(windowId, tabs);
    });

    ipcMain.handle('ext-popout-ready', (event, { winId, webContentsId } = {}) => {
        assertTrustedAppShell(event, 'ext-popout-ready');
        extensionEngine.registerInAppPopoutWebContents(winId, webContentsId);
        return { ok: true };
    });

    ipcMain.handle('ext-popout-closed', (event, { winId } = {}) => {
        assertTrustedAppShell(event, 'ext-popout-closed');
        extensionEngine.closeInAppPopout(winId, { notifyRenderer: false });
        return { ok: true };
    });

    ipcMain.handle('ext-get-dev-mode', (event) => {
        assertTrustedAppShell(event, 'ext-get-dev-mode');
        return { developerMode: Boolean(extensionEngine.developerMode) };
    });

    ipcMain.handle('ext-set-dev-mode', (event, { enabled } = {}) => {
        assertTrustedAppShell(event, 'ext-set-dev-mode');
        return extensionEngine.setDeveloperMode(enabled);
    });

    ipcMain.handle('ext-set-allow-userscripts', async (event, { extId, allow, profileId } = {}) => {
        assertTrustedAppShell(event, 'ext-set-allow-userscripts');
        return await extensionEngine.setAllowUserScripts(extId, allow, profileId);
    });

    ipcMain.handle('ext-inspect-sw', async (event, { extId, profileId } = {}) => {
        assertTrustedAppShell(event, 'ext-inspect-sw');
        return await extensionEngine.inspectExtensionServiceWorker(extId, profileId);
    });

    ipcMain.handle('userscripts-download-raw', (event, url) => {
        assertTrustedAppShell(event, 'userscripts-download-raw');
        if (!url || !/^https?:\/\//i.test(url)) return { ok: false };
        rawUserscriptDownloadBypass.add(url);
        setTimeout(() => rawUserscriptDownloadBypass.delete(url), 8000);
        if (ctx.mainWindow && !ctx.mainWindow.isDestroyed()) {
            ctx.mainWindow.webContents.downloadURL(url);
        }
        return { ok: true };
    });

    ipcMain.handle('userscripts-open-in-tab', (event, url) => {
        assertTrustedAppShell(event, 'userscripts-open-in-tab');
        if (!url || !/^https?:\/\//i.test(url)) return { ok: false };
        rawUserscriptDownloadBypass.add(url);
        setTimeout(() => rawUserscriptDownloadBypass.delete(url), 12000);
        const targetWin = resolvePermissionTargetWindow(event.sender) || ctx.mainWindow;
        if (targetWin && !targetWin.isDestroyed() && targetWin.webContents && !targetWin.webContents.isDestroyed()) {
            targetWin.webContents.send('open-new-tab-url', { url, disposition: 'foreground-tab' });
            return { ok: true };
        }
        return { ok: false };
    });

};
