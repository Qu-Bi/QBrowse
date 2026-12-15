'use strict';

module.exports = function registerAiLocalIpc(ctx) {
    const {
        CHROME_USER_AGENT,
        appDataPath,
        assertTrustedAppShell,
        dialog,
        fs,
        fsSync,
        ipcMain,
        path,
        rustBridge,
        spawn
    } = ctx;

    let aiProcess = null;
    ipcMain.handle('start-local-ai', async () => {
        if (aiProcess) return true;
        
        const isWin = process.platform === 'win32';
        const modelPath = path.join(appDataPath, 'models', 'llama-3.2-1b-instruct-q4_0.gguf');
        const serverPath = path.join(appDataPath, 'bin', isWin ? 'llama-server.exe' : 'llama-server');
        
        try {
            await fs.access(modelPath);
            await fs.access(serverPath);
            
            aiProcess = spawn(serverPath, ['-m', modelPath, '--port', '8080']);
            return true;
        } catch {
            return false; // Not downloaded
        }
    });


    const aiEngine = require('../aiEngine.cjs');

    ipcMain.handle('ai-start-server', async (event, options) => {
        assertTrustedAppShell(event, 'ai-start-server');
        return aiEngine.startLlamaServer(
            options,
            (logLine) => {
                if (ctx.mainWindow && !ctx.mainWindow.isDestroyed()) {
                    ctx.mainWindow.webContents.send('ai-log-event', logLine);
                }
            },
            (metrics) => {
                if (ctx.mainWindow && !ctx.mainWindow.isDestroyed()) {
                    ctx.mainWindow.webContents.send('ai-status-event', metrics);
                }
            }
        );
    });

    ipcMain.handle('ai-stop-server', async (event) => {
        assertTrustedAppShell(event, 'ai-stop-server');
        return aiEngine.stopLlamaServer();
    });

    ipcMain.handle('ai-get-auth-token', (event) => {
        assertTrustedAppShell(event, 'ai-get-auth-token');
        return aiEngine.getAiApiToken ? aiEngine.getAiApiToken() : null;
    });

    ipcMain.handle('ai-update-engine', async () => {
        return aiEngine.updateEngine((metrics) => {
            if (ctx.mainWindow && !ctx.mainWindow.isDestroyed()) {
                ctx.mainWindow.webContents.send('ai-status-event', metrics);
            }
        });
    });

    ipcMain.handle('ai-get-status', async () => {
        return aiEngine.getStatus();
    });

    ipcMain.handle('ai-get-logs', async () => {
        return aiEngine.getLogs();
    });

    ipcMain.handle('ai-pick-model-file', async () => {
        const result = await dialog.showOpenDialog(ctx.mainWindow, {
            title: 'Select GGUF Model File for llama.cpp',
            filters: [{ name: 'GGUF Models', extensions: ['gguf', 'bin'] }],
            properties: ['openFile']
        });
        if (!result.canceled && result.filePaths.length > 0) {
            return result.filePaths[0];
        }
        return null;
    });

    ipcMain.handle('ai-download-model', async (event, { url, filename }) => {
        assertTrustedAppShell(event, 'ai-download-model');
        return aiEngine.downloadModel(url, filename, (progress) => {
            if (ctx.mainWindow && !ctx.mainWindow.isDestroyed()) {
                ctx.mainWindow.webContents.send('ai-download-progress', progress);
            }
        });
    });

    ipcMain.handle('ai-cancel-download', async () => {
        return aiEngine.cancelModelDownload();
    });

    ipcMain.handle('ai-generate-completion', async (event, options) => {
        aiEngine.processPromptStream(
            options,
            (token) => {
                if (ctx.mainWindow && !ctx.mainWindow.isDestroyed()) {
                    ctx.mainWindow.webContents.send('ai-stream-token', token);
                }
            },
            () => {
                if (ctx.mainWindow && !ctx.mainWindow.isDestroyed()) {
                    ctx.mainWindow.webContents.send('ai-stream-done');
                }
            }
        );
        return { success: true };
    });

    ipcMain.handle('ai-parse-file', async (event, filePath) => {
        assertTrustedAppShell(event, 'ai-parse-file');
        if (!fsSync.existsSync(filePath)) throw new Error('File not found');
        const ext = path.extname(filePath).toLowerCase();

        try {
            if (ext === '.pdf') {
                const res = await rustBridge.aiExtractPdfText(filePath, 200);
                return res?.text || '';
            } else if (ext === '.docx') {
                return await rustBridge.aiExtractDocxText(filePath);
            } else if (ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.webp' || ext === '.bmp') {
                const res = await rustBridge.aiOcrImage(filePath, null);
                return res?.text || '';
            } else {
                return fsSync.readFileSync(filePath, 'utf-8');
            }
        } catch (e) {
            console.error('File parse error:', e);
            throw e;
        }
    });

    ipcMain.handle('ai-web-search', async (event, query) => {
        try {
            // Use native fetch in the Node backend to bypass CORS
            const response = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
                headers: {
                    'User-Agent': CHROME_USER_AGENT
                }
            });
            
            if (!response.ok) {
                return `Web search failed: HTTP ${response.status}`;
            }
            
            const html = await response.text();
            const results = [];
            const resultRegex = /<a class="result__url" href="([^"]+)">[^<]*<\/a>[\s\S]*?<a class="result__snippet[^>]*>([\s\S]*?)<\/a>/g;
            let match;
            
            while ((match = resultRegex.exec(html)) !== null && results.length < 5) {
                let url = match[1];
                if (url.startsWith('//duckduckgo.com/l/?uddg=')) {
                    try {
                        url = decodeURIComponent(url.split('uddg=')[1].split('&')[0]);
                    } catch(e) {}
                }
                let snippet = match[2].replace(/<[^>]+>/g, '').trim();
                results.push(`URL: ${url}\nSnippet: ${snippet}`);
            }
            
            if (results.length === 0) {
                return "No results found.";
            }
            return results.join('\n\n');
        } catch (err) {
            return `Web search error: ${err.message}`;
        }
    });

};
