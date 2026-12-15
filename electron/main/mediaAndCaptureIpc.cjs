'use strict';

module.exports = function registerMediaAndCaptureIpc(ctx) {
    const {
        BrowserWindow,
        app,
        assertTrustedAppShell,
        clipboard,
        dialog,
        fileURLToPath,
        fs,
        fsSync,
        ipcMain,
        nativeImage,
        net,
        path,
        webContents
    } = ctx;

    ipcMain.handle('wallpaper-import-file', async () => {
        try {
            const result = await dialog.showOpenDialog(ctx.mainWindow, {
                title: 'Choose Custom Wallpaper',
                properties: ['openFile'],
                filters: [
                    { name: 'All Supported Media (*.jpg, *.png, *.gif, *.mp4, *.webm)', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4', 'webm', 'mov', 'm4v'] },
                    { name: 'Live Videos (*.mp4, *.webm, *.mov)', extensions: ['mp4', 'webm', 'mov', 'm4v'] },
                    { name: 'Images & GIFs (*.jpg, *.png, *.gif, *.webp)', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'] }
                ]
            });

            if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
                return { success: false, cancelled: true };
            }

            const sourceFile = result.filePaths[0];
            const ext = path.extname(sourceFile).toLowerCase() || '.png';
            const backgroundsDir = path.join(app.getPath('userData'), 'backgrounds');
            await fs.mkdir(backgroundsDir, { recursive: true });

            // Clean up previous wallpapers
            try {
                const existingFiles = await fs.readdir(backgroundsDir);
                for (const file of existingFiles) {
                    if (file.startsWith('wallpaper_')) {
                        await fs.unlink(path.join(backgroundsDir, file)).catch(() => {});
                    }
                }
            } catch (_) {}

            const filename = `wallpaper_${Date.now()}${ext}`;
            const destPath = path.join(backgroundsDir, filename);
            await fs.copyFile(sourceFile, destPath);

            return {
                success: true,
                url: `qbrowse-media://app/${filename}`,
                protocolUrl: `qbrowse-media://app/${filename}`,
                filename,
                isLocal: true
            };
        } catch (err) {
            console.error('[Main] Failed to import wallpaper from file:', err);
            return { success: false, error: err.message };
        }
    });

    ipcMain.handle('wallpaper-import-url', async (event, imageUrl) => {
        try {
            if (!imageUrl || typeof imageUrl !== 'string') {
                return { success: false, error: 'Invalid image URL' };
            }

            const parsedUrl = new URL(imageUrl);
            if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
                return { success: false, error: 'URL must start with http:// or https://' };
            }

            const response = await net.fetch(imageUrl);
            if (!response.ok) {
                return { success: false, error: `Failed to download image (HTTP ${response.status})` };
            }

            const buffer = Buffer.from(await response.arrayBuffer());
            if (buffer.length === 0) {
                return { success: false, error: 'Downloaded file is empty' };
            }

            let ext = path.extname(parsedUrl.pathname).toLowerCase();
            const validExtensions = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.mp4', '.webm', '.mov', '.m4v'];
            if (!ext || !validExtensions.includes(ext)) {
                const contentType = response.headers.get('content-type') || '';
                if (contentType.includes('mp4')) ext = '.mp4';
                else if (contentType.includes('webm')) ext = '.webm';
                else if (contentType.includes('quicktime')) ext = '.mov';
                else if (contentType.includes('png')) ext = '.png';
                else if (contentType.includes('webp')) ext = '.webp';
                else if (contentType.includes('gif')) ext = '.gif';
                else ext = '.jpg';
            }

            const backgroundsDir = path.join(app.getPath('userData'), 'backgrounds');
            await fs.mkdir(backgroundsDir, { recursive: true });

            // Clean up previous wallpapers
            try {
                const existingFiles = await fs.readdir(backgroundsDir);
                for (const file of existingFiles) {
                    if (file.startsWith('wallpaper_')) {
                        await fs.unlink(path.join(backgroundsDir, file)).catch(() => {});
                    }
                }
            } catch (_) {}

            const filename = `wallpaper_${Date.now()}${ext}`;
            const destPath = path.join(backgroundsDir, filename);
            await fs.writeFile(destPath, buffer);

            return {
                success: true,
                url: `qbrowse-media://app/${filename}`,
                protocolUrl: `qbrowse-media://app/${filename}`,
                originalUrl: imageUrl,
                filename,
                isLocal: false
            };
        } catch (err) {
            console.error('[Main] Failed to import wallpaper from URL:', err);
            return { success: false, error: err.message };
        }
    });

    ipcMain.handle('wallpaper-get-active', async () => {
        try {
            const backgroundsDir = path.join(app.getPath('userData'), 'backgrounds');
            const files = await fs.readdir(backgroundsDir);
            const wallpaperFiles = files.filter(f => f.startsWith('wallpaper_'));
            if (wallpaperFiles.length === 0) {
                return { exists: false };
            }
            wallpaperFiles.sort().reverse();
            const latestFile = wallpaperFiles[0];
            return {
                exists: true,
                url: `qbrowse-media://app/${latestFile}`,
                protocolUrl: `qbrowse-media://app/${latestFile}`,
                filename: latestFile
            };
        } catch {
            return { exists: false };
        }
    });

    ipcMain.handle('wallpaper-reset', async () => {
        try {
            const backgroundsDir = path.join(app.getPath('userData'), 'backgrounds');
            const files = await fs.readdir(backgroundsDir);
            for (const file of files) {
                if (file.startsWith('wallpaper_')) {
                    await fs.unlink(path.join(backgroundsDir, file)).catch(() => {});
                }
            }
            return { success: true };
        } catch {
            return { success: true };
        }
    });

    function parseGifBufferDuration(bytes) {
        if (!bytes || bytes.length < 13) return null;
        if (bytes[0] !== 0x47 || bytes[1] !== 0x49 || bytes[2] !== 0x46) return null;

        let totalDurationMs = 0;
        let frameCount = 0;
        let i = 13;
        const gctFlag = bytes[10] & 0x80;
        if (gctFlag) {
            const gctSize = 3 * (1 << ((bytes[10] & 0x07) + 1));
            i += gctSize;
        }

        while (i < bytes.length) {
            const blockType = bytes[i++];
            if (blockType === 0x3B) break;
            if (blockType === 0x21) {
                const extType = bytes[i++];
                if (extType === 0xF9) {
                    const blockSize = bytes[i++];
                    if (blockSize >= 4) {
                        const delay = bytes[i + 1] | (bytes[i + 2] << 8);
                        totalDurationMs += (delay <= 1 ? 10 : delay) * 10;
                        frameCount++;
                    }
                    i += blockSize;
                    while (i < bytes.length && bytes[i] !== 0) { i += bytes[i] + 1; }
                    if (i < bytes.length) i++;
                } else {
                    while (i < bytes.length && bytes[i] !== 0) { i += bytes[i] + 1; }
                    if (i < bytes.length) i++;
                }
            } else if (blockType === 0x2C) {
                i += 9;
                if (i < bytes.length && (bytes[i - 1] & 0x80)) {
                    const lctSize = 3 * (1 << ((bytes[i - 1] & 0x07) + 1));
                    i += lctSize;
                }
                i++;
                while (i < bytes.length && bytes[i] !== 0) { i += bytes[i] + 1; }
                if (i < bytes.length) i++;
            }
        }
        return (totalDurationMs > 0 && frameCount > 1) ? totalDurationMs : null;
    }

    async function getWallpaperBuffer(wallpaperUrl) {
        if (!wallpaperUrl || typeof wallpaperUrl !== 'string') return null;
        let fileName = '';
        try {
            const urlObj = new URL(wallpaperUrl);
            const raw = urlObj.pathname.replace(/^\/(?:app\/|local\/)?/, '');
            fileName = path.basename(decodeURIComponent(raw));
        } catch {
            const raw = wallpaperUrl.replace(/^qbrowse-media:\/\/(?:app\/|local\/)?/, '').split('?')[0].split('#')[0];
            fileName = path.basename(decodeURIComponent(raw));
        }
        const backgroundsDir = path.join(app.getPath('userData'), 'backgrounds');
        if (fileName) {
            const fullPath = path.join(backgroundsDir, fileName);
            if (fsSync.existsSync(fullPath)) {
                return await fs.readFile(fullPath);
            }
        }
        // Also check direct local file
        try {
            let localPath = wallpaperUrl;
            if (wallpaperUrl.startsWith('file://')) {
                localPath = fileURLToPath(wallpaperUrl);
            }
            if (fsSync.existsSync(localPath) && fsSync.statSync(localPath).isFile()) {
                return await fs.readFile(localPath);
            }
        } catch (_) {}
        // If http/https URL, fetch buffer
        if (wallpaperUrl.startsWith('http://') || wallpaperUrl.startsWith('https://')) {
            try {
                const resp = await net.fetch(wallpaperUrl);
                if (resp.ok) {
                    return Buffer.from(await resp.arrayBuffer());
                }
            } catch (_) {}
        }
        return null;
    }

    ipcMain.handle('wallpaper-get-gif-duration', async (event, wallpaperUrl) => {
        try {
            const buf = await getWallpaperBuffer(wallpaperUrl);
            return buf ? parseGifBufferDuration(buf) : null;
        } catch {
            return null;
        }
    });

    ipcMain.handle('wallpaper-get-gif-data', async (event, wallpaperUrl) => {
        try {
            const buf = await getWallpaperBuffer(wallpaperUrl);
            if (!buf) return { success: false, error: 'Could not load wallpaper buffer' };
            const duration = parseGifBufferDuration(buf);
            return {
                success: true,
                duration,
                buffer: new Uint8Array(buf)
            };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });

    // Experimental Flags & Relaunch Handlers

    ipcMain.handle('flags-get', () => {
        return ctx.userFlags;
    });

    ipcMain.handle('flags-set', (event, { id, val }) => {
        assertTrustedAppShell(event, 'flags-set');
        try {
            ctx.userFlags[id] = val;
            const flagsPath = path.join(app.getPath('userData'), 'flags.json');
            fsSync.writeFileSync(flagsPath, JSON.stringify(ctx.userFlags, null, 2), 'utf8');
            return { success: true };
        } catch (e) {
            return { success: false, error: e.message };
        }
    });

    ipcMain.handle('flags-reset', (event) => {
        assertTrustedAppShell(event, 'flags-reset');
        try {
            ctx.userFlags = {};
            const flagsPath = path.join(app.getPath('userData'), 'flags.json');
            if (fsSync.existsSync(flagsPath)) {
                fsSync.unlinkSync(flagsPath);
            }
            return { success: true };
        } catch (e) {
            return { success: false, error: e.message };
        }
    });

    ipcMain.handle('app-relaunch', (event) => {
        assertTrustedAppShell(event, 'app-relaunch');
        app.relaunch();
        app.exit(0);
    });

    // PDF Export Dialog & File Saver
    ipcMain.handle('save-pdf-file', async (event, { defaultName, data }) => {
        try {
            const win = ctx.mainWindow || BrowserWindow.getFocusedWindow();
            const { canceled, filePath } = await dialog.showSaveDialog(win, {
                title: 'Save Page as PDF',
                defaultPath: defaultName || 'webpage.pdf',
                filters: [
                    { name: 'PDF Documents', extensions: ['pdf'] }
                ]
            });

            if (canceled || !filePath) {
                return { success: false, canceled: true };
            }

            let buffer;
            if (Buffer.isBuffer(data)) {
                buffer = data;
            } else if (data instanceof Uint8Array || (data && data.buffer)) {
                buffer = Buffer.from(data.buffer || data, data.byteOffset || 0, data.byteLength || data.length);
            } else if (typeof data === 'string') {
                buffer = Buffer.from(data, 'base64');
            } else {
                buffer = Buffer.from(data);
            }

            await fs.writeFile(filePath, buffer);
            return { success: true, filePath };
        } catch (e) {
            console.error('Failed to save PDF file:', e);
            return { success: false, error: e.message };
        }
    });

    // Full Page, Rect Snipping & Screenshot IPC Handlers
    ipcMain.handle('capture-and-save', async (event, { webContentsId, rect, title = 'Screenshot' } = {}) => {
        try {
            let targetWc = null;
            if (webContentsId) {
                try {
                    targetWc = webContents.fromId(webContentsId);
                } catch (_) {}
            }
            if (!targetWc || targetWc.isDestroyed()) {
                targetWc = ctx.mainWindow ? ctx.mainWindow.webContents : null;
            }
            if (!targetWc || targetWc.isDestroyed()) throw new Error('No target page available to capture');

            let img;
            if (rect && typeof rect.width === 'number' && typeof rect.height === 'number' && rect.width > 0 && rect.height > 0) {
                img = await targetWc.capturePage({
                    x: Math.max(0, Math.round(rect.x)),
                    y: Math.max(0, Math.round(rect.y)),
                    width: Math.max(1, Math.round(rect.width)),
                    height: Math.max(1, Math.round(rect.height))
                });
            } else {
                img = await targetWc.capturePage();
            }

            if (!img || img.isEmpty()) {
                throw new Error('Captured image is empty');
            }

            // Copy directly to system clipboard in main process
            try {
                clipboard.writeImage(img);
            } catch (clipErr) {
                console.warn('[CaptureAndSave] Clipboard write error:', clipErr);
            }

            // Save directly to Downloads folder
            const downloadsPath = app.getPath('downloads');
            const cleanTitle = (title || 'Webpage').replace(/[/\\?%*:|"<>]/g, '_').trim().slice(0, 40) || 'Webpage';
            const now = new Date();
            const timestamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}-${String(now.getSeconds()).padStart(2, '0')}`;
            const fileName = `Screenshot_${cleanTitle}_${timestamp}.png`;
            const filePath = path.join(downloadsPath, fileName);

            const pngBuffer = img.toPNG();
            await fs.writeFile(filePath, pngBuffer);
            return { success: true, filePath, fileName, fileSize: pngBuffer.length };
        } catch (e) {
            console.error('[CaptureAndSave] Error:', e);
            return { success: false, error: e.message };
        }
    });

    ipcMain.handle('capture-slice-dataurl', async (event, opts = {}) => {
        try {
            let webContentsId = opts?.webContentsId;
            let rect = opts?.rect || (opts && typeof opts.width === 'number' && typeof opts.height === 'number' ? opts : null);
            let targetWc = null;
            if (webContentsId) {
                try {
                    targetWc = webContents.fromId(webContentsId);
                } catch (_) {}
            }
            if (!targetWc || targetWc.isDestroyed()) {
                targetWc = ctx.mainWindow ? ctx.mainWindow.webContents : null;
            }
            if (!targetWc || targetWc.isDestroyed()) return null;

            let img;
            if (rect && typeof rect.width === 'number' && typeof rect.height === 'number' && rect.width > 0 && rect.height > 0) {
                img = await targetWc.capturePage({
                    x: Math.round(rect.x),
                    y: Math.round(rect.y),
                    width: Math.round(rect.width),
                    height: Math.round(rect.height)
                });
            } else {
                img = await targetWc.capturePage();
            }
            return img && !img.isEmpty() ? img.toDataURL() : null;
        } catch (e) {
            console.warn('[CaptureSliceDataUrl] Error:', e);
            return null;
        }
    });

    ipcMain.handle('save-screenshot-dataurl', async (event, { dataUrl, title, copyToClipboard = true } = {}) => {
        try {
            if (!dataUrl) throw new Error('No dataUrl provided');
            const base64Data = dataUrl.replace(/^data:image\/\w+;base64,/, '');
            const buffer = Buffer.from(base64Data, 'base64');

            if (copyToClipboard) {
                try {
                    const img = nativeImage.createFromBuffer(buffer);
                    clipboard.writeImage(img);
                } catch (clipErr) {
                    console.warn('[SaveScreenshotDataUrl] Clipboard write error:', clipErr);
                }
            }

            const downloadsPath = app.getPath('downloads');
            const cleanTitle = (title || 'Webpage').replace(/[/\\?%*:|"<>]/g, '_').trim().slice(0, 40) || 'Webpage';
            const now = new Date();
            const timestamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}-${String(now.getSeconds()).padStart(2, '0')}`;
            const fileName = `Screenshot_${cleanTitle}_${timestamp}.png`;
            const filePath = path.join(downloadsPath, fileName);

            await fs.writeFile(filePath, buffer);
            return { success: true, filePath, fileName, fileSize: buffer.length };
        } catch (e) {
            console.error('[SaveScreenshotDataUrl] Error:', e);
            return { success: false, error: e.message };
        }
    });

};
