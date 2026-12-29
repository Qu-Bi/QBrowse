'use strict';

module.exports = function registerDownloadsAndWindowIpc(ctx) {
    const {
        BrowserWindow,
        activeDownloadItems,
        activeWebviewDialogs,
        app,
        assertTrustedAppShell,
        browserWindows,
        clipboard,
        crypto,
        debugLog,
        fsSync,
        getWindowFocusState,
        ipcMain,
        nativeImage,
        pendingPromptResponses,
        rustBridge,
        session,
        shell,
        tls,
        toggleMaximizeSmooth,
        torEngine,
        verifyAndChecksumFile,
        webContents
    } = ctx;


      ipcMain.handle('open-file', async (event, path) => {
          assertTrustedAppShell(event, 'open-file');
          try {
              if (path) {
                  const res = await shell.openPath(path);
                  return { success: !res, error: res || null };
              }
              return { success: false, error: 'No path provided' };
          } catch (e) {
              return { success: false, error: e.message };
          }
      });

      ipcMain.handle('copy-image-to-clipboard', async (event, filePath) => {
          try {
              if (!filePath) return { success: false, error: 'No path provided' };
              const img = nativeImage.createFromPath(filePath);
              if (!img.isEmpty()) {
                  clipboard.writeImage(img);
                  return { success: true };
              }
              return { success: false, error: 'Failed to create image from path' };
          } catch (e) {
              return { success: false, error: e.message };
          }
      });

      ipcMain.handle('copy-webview-image', async (event, { wcId, x, y, rawX, rawY, srcURL } = {}) => {
          try {
              const wc = wcId ? webContents.fromId(wcId) : null;

              // Clear existing clipboard image so we can reliably detect when copyImageAt succeeds
              clipboard.clear();

              if (wc && !wc.isDestroyed()) {
                  const coordsToTry = [];
                  if (typeof x === 'number' && typeof y === 'number') {
                      coordsToTry.push([Math.round(x), Math.round(y)]);
                  }
                  if (typeof rawX === 'number' && typeof rawY === 'number' && (Math.round(rawX) !== Math.round(x) || Math.round(rawY) !== Math.round(y))) {
                      coordsToTry.push([Math.round(rawX), Math.round(rawY)]);
                  }

                  for (const [cx, cy] of coordsToTry) {
                      try {
                          wc.copyImageAt(cx, cy);
                          for (let i = 0; i < 6; i++) {
                              await new Promise(r => setTimeout(r, 25));
                              const copied = clipboard.readImage();
                              if (copied && !copied.isEmpty()) {
                                  return { success: true, method: 'copyImageAt' };
                              }
                          }
                      } catch (err) {
                          console.warn('[CopyWebviewImage] copyImageAt error:', err);
                      }
                  }
              }

              if (srcURL) {
                  if (srcURL.startsWith('data:image/')) {
                      const img = nativeImage.createFromDataURL(srcURL);
                      if (!img.isEmpty()) {
                          clipboard.writeImage(img);
                          return { success: true, method: 'dataUrl' };
                      }
                  }

                  const targetSession = (wc && !wc.isDestroyed() && wc.session) ? wc.session : session.defaultSession;
                  const resp = await targetSession.fetch(srcURL);
                  if (resp && resp.ok) {
                      const ab = await resp.arrayBuffer();
                      const buf = Buffer.from(ab);
                      const img = nativeImage.createFromBuffer(buf);
                      if (!img.isEmpty()) {
                          clipboard.writeImage(img);
                          return { success: true, method: 'fetchBuffer' };
                      }
                      // Return base64 so renderer can decode WebP/AVIF/SVG via HTMLImageElement + Canvas into PNG
                      const mime = resp.headers.get('content-type') || 'image/png';
                      return {
                          success: false,
                          needsCanvasDecode: true,
                          dataUrl: `data:${mime};base64,${buf.toString('base64')}`
                      };
                  }
              }

              return { success: false, error: 'Could not copy image to clipboard' };
          } catch (e) {
              return { success: false, error: e.message };
          }
      });

      ipcMain.handle('write-clipboard-image-dataurl', async (event, dataUrl) => {
          try {
              if (!dataUrl) return { success: false };
              const img = nativeImage.createFromDataURL(dataUrl);
              if (!img.isEmpty()) {
                  clipboard.writeImage(img);
                  return { success: true };
              }
              return { success: false };
          } catch (e) {
              return { success: false, error: e.message };
          }
      });
      
      ipcMain.handle('show-item-in-folder', async (event, path) => {
          assertTrustedAppShell(event, 'show-item-in-folder');
          try {
              if (path) {
                  shell.showItemInFolder(path);
                  return { success: true };
              }
              return { success: false, error: 'No path provided' };
          } catch (e) {
              return { success: false, error: e.message };
          }
      });

      // Download Verification IPC Handlers
      ipcMain.handle('verify-download-file', async (event, filePath) => {
          assertTrustedAppShell(event, 'verify-download-file');
          return await verifyAndChecksumFile(filePath, 0);
      });

      ipcMain.handle('compare-download-checksum', async (event, { filePath, expectedChecksum, algorithm = 'sha256' }) => {
          assertTrustedAppShell(event, 'compare-download-checksum');
          try {
              if (!filePath || !fsSync.existsSync(filePath)) {
                  return { matches: false, error: 'File does not exist' };
              }
              const algo = (algorithm || 'sha256').toLowerCase();
              const hash = crypto.createHash(algo);
              const stream = fsSync.createReadStream(filePath);
              await new Promise((resolve, reject) => {
                  stream.on('data', chunk => hash.update(chunk));
                  stream.on('end', resolve);
                  stream.on('error', reject);
              });
              const actualChecksum = hash.digest('hex');
              const cleanExpected = (expectedChecksum || '').trim().toLowerCase();
              const cleanActual = actualChecksum.toLowerCase();
              return {
                  matches: cleanExpected === cleanActual,
                  actualChecksum: cleanActual,
                  expectedChecksum: cleanExpected,
                  algorithm: algo.toUpperCase()
              };
          } catch (err) {
              return { matches: false, error: err.message };
          }
      });

      ipcMain.handle('get-file-checksum', async (event, { filePath, algorithm = 'sha256' }) => {
          assertTrustedAppShell(event, 'get-file-checksum');
          try {
              if (!filePath || !fsSync.existsSync(filePath)) {
                  return { success: false, error: 'File does not exist' };
              }
              const algo = (algorithm || 'sha256').toLowerCase();
              const checksum = await rustBridge.mediaHashFile(filePath, algo);
              return {
                  success: true,
                  checksum,
                  algorithm: algo.toUpperCase()
              };
          } catch (err) {
              return { success: false, error: err.message };
          }
      });

      ipcMain.handle('delete-download-file', async (event, filePath) => {
          assertTrustedAppShell(event, 'delete-download-file');
          try {
              if (!filePath || typeof filePath !== 'string') {
                  return { success: false, error: 'No path specified' };
              }
              if (!fsSync.existsSync(filePath)) {
                  return { success: true, removed: false, message: 'File did not exist on disk' };
              }
              try {
                  await shell.trashItem(filePath);
                  return { success: true, removed: true, method: 'trash' };
              } catch (trashErr) {
                  fsSync.unlinkSync(filePath);
                  return { success: true, removed: true, method: 'unlink' };
              }
          } catch (err) {
              console.error('[Download Delete] Error:', err);
              return { success: false, error: err.message };
          }
      });

      ipcMain.handle('download-cancel', async (event, id) => {
          assertTrustedAppShell(event, 'download-cancel');
          try {
              const item = activeDownloadItems.get(String(id || ''));
              if (!item) return { success: false, error: 'Download item not found' };
              item.cancel();
              return { success: true };
          } catch (err) {
              return { success: false, error: err.message };
          }
      });

      ipcMain.handle('download-pause', async (event, id) => {
          assertTrustedAppShell(event, 'download-pause');
          try {
              const item = activeDownloadItems.get(String(id || ''));
              if (!item) return { success: false, error: 'Download item not found' };
              if (!item.isPaused()) {
                  item.pause();
              }
              return { success: true, isPaused: item.isPaused() };
          } catch (err) {
              return { success: false, error: err.message };
          }
      });

      ipcMain.handle('download-resume', async (event, id) => {
          assertTrustedAppShell(event, 'download-resume');
          try {
              const item = activeDownloadItems.get(String(id || ''));
              if (!item) return { success: false, error: 'Download item not found' };
              if (!item.canResume()) {
                  return { success: false, error: 'Download cannot be resumed' };
              }
              item.resume();
              return { success: true, isPaused: item.isPaused() };
          } catch (err) {
              return { success: false, error: err.message };
          }
      });

      ipcMain.handle('site-security-inspect', async (event, rawUrl) => {
          assertTrustedAppShell(event, 'site-security-inspect');
          const emptyResult = {
              ok: false,
              valid: false,
              protocol: null,
              cipher: null,
              issuer: null,
              subject: null,
              validFrom: null,
              validTo: null,
              daysRemaining: null,
              errorCode: 'INVALID_URL',
              errorMessage: 'Invalid or non-HTTPS URL'
          };
          if (!rawUrl || typeof rawUrl !== 'string') return emptyResult;
          let parsed;
          try {
              parsed = new URL(rawUrl);
          } catch (_) {
              return emptyResult;
          }
          if (parsed.protocol !== 'https:' || !parsed.hostname) {
              return { ...emptyResult, errorCode: 'NOT_HTTPS', errorMessage: 'Site does not use HTTPS' };
          }
          const host = parsed.hostname;
          const port = parsed.port ? Number(parsed.port) : 443;
          return await new Promise((resolve) => {
              let settled = false;
              const finish = (payload) => {
                  if (settled) return;
                  settled = true;
                  resolve(payload);
              };
              let socket;
              try {
                  socket = tls.connect({
                      host,
                      port,
                      servername: host,
                      rejectUnauthorized: true,
                      timeout: 4000
                  }, () => {
                      try {
                          const cert = socket.getPeerCertificate();
                          const protocol = socket.getProtocol() || null;
                          const cipherInfo = socket.getCipher() || null;
                          const cipher = cipherInfo ? cipherInfo.name : null;
                          const issuer = cert?.issuer?.O || cert?.issuer?.CN || null;
                          const subject = cert?.subject?.CN || cert?.subject?.O || host;
                          const validFrom = cert?.valid_from || null;
                          const validTo = cert?.valid_to || null;
                          let daysRemaining = null;
                          if (validTo) {
                              const ms = Date.parse(validTo) - Date.now();
                              if (Number.isFinite(ms)) {
                                  daysRemaining = Math.floor(ms / 86400000);
                              }
                          }
                          const authorized = Boolean(socket.authorized);
                          try { socket.end(); } catch (_) {}
                          try { socket.destroy(); } catch (_) {}
                          finish({
                              ok: true,
                              valid: authorized,
                              protocol,
                              cipher,
                              issuer,
                              subject,
                              validFrom,
                              validTo,
                              daysRemaining,
                              errorCode: null,
                              errorMessage: null
                          });
                      } catch (err) {
                          try { socket.destroy(); } catch (_) {}
                          finish({
                              ...emptyResult,
                              errorCode: err.code || 'TLS_INSPECT_ERROR',
                              errorMessage: err.message || 'Failed to inspect certificate'
                          });
                      }
                  });
                  socket.on('timeout', () => {
                      try { socket.destroy(); } catch (_) {}
                      finish({
                          ...emptyResult,
                          errorCode: 'ETIMEDOUT',
                          errorMessage: 'TLS inspection timed out'
                      });
                  });
                  socket.on('error', (err) => {
                      try { socket.destroy(); } catch (_) {}
                      finish({
                          ...emptyResult,
                          errorCode: err?.code || 'TLS_ERROR',
                          errorMessage: err?.message || 'TLS connection failed'
                      });
                  });
              } catch (err) {
                  finish({
                      ...emptyResult,
                      errorCode: err?.code || 'TLS_ERROR',
                      errorMessage: err?.message || 'TLS connection failed'
                  });
              }
          });
      });

      // OAuth Popup Window IPC Handlers (Find in page, navigation, reload)
      ipcMain.on('oauth-find-in-page', (event, { text, forward = true, findNext = false }) => {
          const win = BrowserWindow.fromWebContents(event.sender);
          if (win && !win.isDestroyed() && text) {
              win.webContents.findInPage(text, { forward, findNext });
          }
      });

      ipcMain.on('oauth-stop-find-in-page', (event, action = 'clearSelection') => {
          const win = BrowserWindow.fromWebContents(event.sender);
          if (win && !win.isDestroyed()) {
              win.webContents.stopFindInPage(action);
          }
      });

      ipcMain.on('oauth-navigate-back', (event) => {
          const win = BrowserWindow.fromWebContents(event.sender);
          if (win && !win.isDestroyed()) {
              try {
                  if (win.webContents.navigationHistory.canGoBack()) {
                      win.webContents.navigationHistory.goBack();
                  }
              } catch (_) {}
          }
      });

      ipcMain.on('oauth-navigate-forward', (event) => {
          const win = BrowserWindow.fromWebContents(event.sender);
          if (win && !win.isDestroyed()) {
              try {
                  if (win.webContents.navigationHistory.canGoForward()) {
                      win.webContents.navigationHistory.goForward();
                  }
              } catch (_) {}
          }
      });

      ipcMain.on('oauth-reload', (event) => {
          const win = BrowserWindow.fromWebContents(event.sender);
          if (win && !win.isDestroyed()) {
              win.webContents.reload();
          }
      });

    app.on('window-all-closed', () => {
      if (process.platform !== 'darwin') {
        app.quit();
      }
    });

    app.on('will-quit', () => {
      try {
        torEngine.stopTor();
      } catch (_) {}
    });

    // HTTP Basic & Proxy Authentication Handlers
    const pendingHttpAuthRequests = {};

    app.on('login', (event, webContents, authenticationResponseDetails, authInfo, callback) => {
        event.preventDefault();
        const requestId = `auth_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
        pendingHttpAuthRequests[requestId] = callback;

        if (ctx.mainWindow && !ctx.mainWindow.isDestroyed()) {
            ctx.mainWindow.webContents.send('qbrowse-http-auth-request', {
                requestId,
                host: authInfo.host,
                port: authInfo.port,
                realm: authInfo.realm || 'Authentication required',
                isProxy: authInfo.isProxy || false
            });
        } else {
            callback();
        }
    });

    ipcMain.on('qbrowse-http-auth-response', (event, { requestId, username, password, cancel }) => {
        const callback = pendingHttpAuthRequests[requestId];
        if (callback) {
            delete pendingHttpAuthRequests[requestId];
            if (cancel || (!username && !password)) {
                callback();
            } else {
                callback(username, password);
            }
        }
    });

    // Webview In-Tab JS Dialogs (Alert, Confirm, Prompt) Close Handler
    ipcMain.on('qbrowse-js-dialog-close', (event, { dialogId, accept, promptText }) => {
        debugLog('[Electron Main] qbrowse-js-dialog-close received:', { dialogId, accept, promptText });

        // 1. Resolve synchronous HTTP bridge dialogs
        const pendingHttp = pendingPromptResponses.get(dialogId);
        if (pendingHttp) {
            pendingPromptResponses.delete(dialogId);
            try {
                pendingHttp.writeHead(200, {
                    'Content-Type': 'application/json',
                    'Access-Control-Allow-Origin': '*'
                });
                pendingHttp.end(JSON.stringify({
                    cancelled: !accept,
                    value: accept ? (promptText !== undefined ? String(promptText) : '') : null
                }));
                debugLog('[Electron Main] Responded to synchronous HTTP dialog:', dialogId, { accept, promptText });
            } catch (e) {
                console.error('[Electron Main] Error responding to HTTP dialog:', e);
            }
            return;
        }

        // 2. Resolve Electron dialog.showMessageBox fallback
        const dialog = activeWebviewDialogs.get(dialogId);
        if (dialog) {
            activeWebviewDialogs.delete(dialogId);
            if (typeof dialog.resolve === 'function') {
                dialog.resolve({ response: accept ? 0 : 1, checkboxChecked: false });
                debugLog('[Electron Main] Resolved showMessageBox fallback:', dialogId);
            }
            return;
        }

        console.warn('[Electron Main] No active dialog found for dialogId:', dialogId);
    });

    app.on('will-quit', () => {
      try {
        const ghostSess = session.fromPartition('ghost');
        if (ghostSess) {
          ghostSess.clearStorageData().catch(() => {});
          ghostSess.clearCache().catch(() => {});
        }
      } catch (_) {}
      try {
        const torSess = session.fromPartition('tor');
        if (torSess) {
          torSess.clearStorageData().catch(() => {});
          torSess.clearCache().catch(() => {});
        }
      } catch (_) {}
      try {
        torEngine.stopTor();
      } catch (_) {}
      if (ctx.settingsStore.clearOnExit) {
        try {
          session.defaultSession.clearStorageData({ storages: ['cookies'] }).catch(() => {});
        } catch (_) {}
      }
    });

    // IPC Handlers
    ipcMain.on('window-minimize', (event) => {
        const win = BrowserWindow.fromWebContents(event.sender) || ctx.mainWindow;
        if (win) win.minimize();
    });
    ipcMain.on('window-maximize', (event) => {
        const win = BrowserWindow.fromWebContents(event.sender) || ctx.mainWindow;
        if (win) {
            toggleMaximizeSmooth(win);
        }
    });
    ipcMain.on('window-set-fullscreen', (event, state) => {
        const win = BrowserWindow.fromWebContents(event.sender) || ctx.mainWindow;
        if (win) win.setFullScreen(state);
    });
    ipcMain.on('window-close', (event) => {
        const win = BrowserWindow.fromWebContents(event.sender) || ctx.mainWindow;
        if (win && !win.isDestroyed()) win.close();
    });
    ipcMain.handle('window-get-focus-state', (event) => {
        const win = BrowserWindow.fromWebContents(event.sender) || ctx.mainWindow;
        return getWindowFocusState(win);
    });
    ipcMain.on('window-drag-by', (event, { deltaX, deltaY }) => {
        const win = BrowserWindow.fromWebContents(event.sender) || ctx.mainWindow;
        if (win && !win.isDestroyed() && !win.isMaximized()) {
            const [x, y] = win.getPosition();
            win.setPosition(Math.round(x + deltaX), Math.round(y + deltaY));
        }
    });
    ipcMain.on('open-devtools', (e) => {
        const win = BrowserWindow.fromWebContents(e.sender) || ctx.mainWindow;
        if (win) win.webContents.openDevTools();
    });

    // Native OS Window Corner Curvature Adaptation (Windows 11 DWM)

    function applyWindowCornerPreference(win, preference) {
        if (!win || win.isDestroyed() || process.platform !== 'win32') return;
        try {
            ctx.currentWindowCornerPreference = preference || ctx.currentWindowCornerPreference;
            const hwndBuf = win.getNativeWindowHandle();
            if (!hwndBuf || hwndBuf.length < 4) return;

            const hwndVal = hwndBuf.length >= 8
                ? Number(hwndBuf.readBigInt64LE(0))
                : hwndBuf.readInt32LE(0);

            const mode = String(ctx.currentWindowCornerPreference || 'default').toLowerCase();
            let prefCode = 2; // DWMWCP_ROUND ('default' / 'rounded')
            if (mode === 'square' || mode === 'sharp') {
                prefCode = 1; // DWMWCP_DONOTROUND
            } else if (mode === 'cohesive' || mode === 'small') {
                prefCode = 3; // DWMWCP_ROUNDSMALL
            }

            if (Number.isFinite(hwndVal) && hwndVal > 0) {
                rustBridge.sysSetWindowRoundedCorners(hwndVal, prefCode);
            }
        } catch (err) {
            console.warn('[DWM] Failed to set window corner preference:', err.message);
        }
    }

    ipcMain.handle('window-set-corner-preference', (event, preference) => {
        ctx.currentWindowCornerPreference = preference || 'default';
        for (const win of browserWindows) {
            applyWindowCornerPreference(win, ctx.currentWindowCornerPreference);
        }
        return { success: true, preference: ctx.currentWindowCornerPreference };
    });

    ipcMain.handle('get-hardware-specs', () => {
        const os = require('os');
        return {
            threads: os.cpus().length,
            totalMemoryGB: Math.round(os.totalmem() / (1024 * 1024 * 1024)),
            hostname: os.hostname() || '',
            platform: process.platform,
            arch: process.arch
        };
    });

    ipcMain.on('get-device-info-sync', (event) => {
        try {
            const os = require('os');
            event.returnValue = {
                hostname: os.hostname() || '',
                platform: process.platform,
                arch: process.arch,
                release: os.release() || '',
                appVersion: app.getVersion ? app.getVersion() : ''
            };
        } catch (_) {
            event.returnValue = {
                hostname: '',
                platform: process.platform,
                arch: process.arch,
                release: '',
                appVersion: ''
            };
        }
    });

    // Auto-Updater & GitHub Releases Synchronization Engine

    ipcMain.handle('get-webview-history-url', (event, { webContentsId, offset }) => {
        if (!webContentsId) return null;
        const wc = webContents.fromId(webContentsId);
        if (!wc) return null;
        try {
            if (wc.navigationHistory) {
                const idx = wc.navigationHistory.getActiveIndex();
                const targetIdx = idx + (offset || 0);
                const entry = wc.navigationHistory.getEntryAtIndex(targetIdx);
                return entry ? entry.url : null;
            }
        } catch (e) {
            console.error('[Electron Main] Error retrieving webview history URL:', e);
        }
        return null;
    });

    // Vault IPC

    ipcMain.handle('fetch-suggestions', async (event, query) => {
        try {
            if (typeof query !== 'string' || !query.trim()) return [];
            const { net } = require('electron');
            return new Promise((resolve) => {
                let settled = false;
                const finish = (res) => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timer);
                    resolve(res);
                };
                const request = net.request(`https://suggestqueries.google.com/complete/search?client=chrome&q=${encodeURIComponent(query.trim())}`);
                const timer = setTimeout(() => {
                    try { request.abort(); } catch (_) {}
                    finish([]);
                }, 4000);
                request.on('response', (response) => {
                    let data = '';
                    response.on('data', (chunk) => { data += chunk; });
                    response.on('end', () => {
                        try {
                            const parsed = JSON.parse(data);
                            finish(parsed && Array.isArray(parsed[1]) ? parsed[1].slice(0, 12) : []);
                        } catch (e) {
                            finish([]);
                        }
                    });
                });
                request.on('error', () => finish([]));
                request.end();
            });
        } catch (e) {
            return [];
        }
    });

    ipcMain.on('set-fullscreen', (event, value) => {
        const win = BrowserWindow.fromWebContents(event.sender) || ctx.mainWindow;
        if (win) {
            win.setFullScreen(value);
        }
    });

    return { applyWindowCornerPreference };
};
