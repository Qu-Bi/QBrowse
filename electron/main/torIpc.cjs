'use strict';

module.exports = function registerTorIpc(ctx) {
    const {
        assertTrustedAppShell,
        ipcMain,
        session,
        torEngine
    } = ctx;

    // --- TOR NETWORK & HUD IPC HANDLERS ---
    ipcMain.handle('tor-get-status', async () => {
        return torEngine.getStatusAsync ? await torEngine.getStatusAsync() : torEngine.getStatus();
    });

    ipcMain.handle('tor-start', async (event) => {
        assertTrustedAppShell(event, 'tor-start');
        try {
            const result = await torEngine.startTor(
                (status) => {
                    if (ctx.mainWindow && !ctx.mainWindow.isDestroyed()) {
                        ctx.mainWindow.webContents.send('tor-status-changed', status);
                    }
                },
                (progress) => {
                    if (ctx.mainWindow && !ctx.mainWindow.isDestroyed()) {
                        ctx.mainWindow.webContents.send('tor-bootstrap-progress', progress);
                    }
                }
            );

            // Configure tor partition proxy with SOCKS5 to route traffic through Tor
            const torSession = session.fromPartition('tor');
            const socksPort = torEngine.getStatus().socksPort || 9050;
            await torSession.setProxy({
                proxyRules: `socks5://127.0.0.1:${socksPort}`,
                proxyBypassRules: '<local>'
            });
            if (torSession && typeof torSession.setWebRTCIPHandlingPolicy === 'function') {
                torSession.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
            }
            await torSession.closeAllConnections();

            return { success: true, ...result };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });

    ipcMain.handle('tor-stop', async (event) => {
        assertTrustedAppShell(event, 'tor-stop');
        torEngine.stopTor();
        try {
            const torSession = session.fromPartition('tor');
            await torSession.setProxy({
                proxyRules: 'socks5://127.0.0.1:9050',
                proxyBypassRules: '<local>'
            });
            await torSession.clearStorageData();
            await torSession.closeAllConnections();
        } catch (_) {}
        return { success: true };
    });

    ipcMain.handle('tor-new-circuit', async () => {
        try {
            const torSession = session.fromPartition('tor');
            const res = await torEngine.requestNewTorCircuit();
            
            // Terminate existing keep-alive TCP sockets so Chromium establishes a new SOCKS connection
            if (torSession.closeAllConnections) {
                await torSession.closeAllConnections();
            }
            await torSession.clearStorageData({ storages: ['cookies', 'cachestorage'] });

            // If SIGNAL NEWNYM succeeded, give Tor ~1.2s to negotiate the fresh circuit, then query exit IP
            let newIpData = null;
            if (res.success && !res.rateLimited) {
                try {
                    await new Promise(r => setTimeout(r, 1200));
                    newIpData = await torEngine.checkTorExitIp();
                } catch (err) {
                    console.warn('[Main] IP re-check after new identity failed:', err.message);
                }
            }

            let nodes = [];
            try {
                nodes = await torEngine.getCircuitStatus();
            } catch (_) {}

            return {
                ...res,
                exitIp: newIpData?.ip || null,
                isTor: newIpData?.isTor,
                circuitNodes: nodes
            };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });

    ipcMain.handle('tor-check-ip', async () => {
        return torEngine.checkTorExitIp();
    });

    ipcMain.handle('tor-get-circuit', async () => {
        return torEngine.getCircuitStatus();
    });

    ipcMain.handle('tor-download-binary', async (event) => {
        assertTrustedAppShell(event, 'tor-download-binary');
        try {
            const res = await torEngine.downloadAndInstallTor((progress) => {
                if (ctx.mainWindow && !ctx.mainWindow.isDestroyed()) {
                    ctx.mainWindow.webContents.send('tor-download-progress', progress);
                }
            });
            return { success: true, path: res };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });

    ipcMain.handle('tor-set-security', async (event, level) => {
        return torEngine.setSecurityLevel(level);
    });

    // Performance & Hardware Profile Handlers
};
