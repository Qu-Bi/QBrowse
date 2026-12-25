function registerPwaIpc({ ipcMain, pwaEngine, assertTrustedAppShell }) {
    ipcMain.handle('pwa-list', (event) => {
        if (assertTrustedAppShell) assertTrustedAppShell(event, 'pwa-list');
        return pwaEngine.listPwas();
    });

    ipcMain.handle('pwa-install', async (event, payload) => {
        if (assertTrustedAppShell) assertTrustedAppShell(event, 'pwa-install');
        return await pwaEngine.installPwa(payload);
    });

    ipcMain.handle('pwa-uninstall', async (event, pwaId) => {
        if (assertTrustedAppShell) assertTrustedAppShell(event, 'pwa-uninstall');
        return await pwaEngine.uninstallPwa(pwaId);
    });

    ipcMain.handle('pwa-launch', (event, pwaId) => {
        if (assertTrustedAppShell) assertTrustedAppShell(event, 'pwa-launch');
        return pwaEngine.launchPwaWindow(pwaId);
    });
}

module.exports = { registerPwaIpc };
