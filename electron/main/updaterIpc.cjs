'use strict';

const { pruneOldUpdatesInDir } = require('./storageHygiene.cjs');

module.exports = function registerUpdaterIpc(ctx) {
    const {
        APP_EDITION,
        BrowserWindow,
        app,
        browserWindows,
        buildLinuxInstallCommand,
        compareSemver,
        crypto,
        debugLog,
        detectLinuxInstallType,
        fs,
        fsSync,
        getLinuxMetadataFileName,
        http,
        ipcMain,
        normalizeLinuxArch,
        normalizeSemver,
        path,
        replaceAppImageAtomically,
        sanitizeUpdateFileName,
        selectLinuxReleaseAsset,
        selectWindowsReleaseAsset,
        shell,
        spawn
    } = ctx;

    const https = require('https');
    const updaterHttpsAgent = new https.Agent({
        keepAlive: true
    });

    const GITHUB_OWNER = 'Qu-Bi';
    const GITHUB_REPO = 'QBrowse';
    const GITHUB_RELEASES_API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;
    const GITHUB_LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
    const GITHUB_RELEASES_WEB_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;

    function getPlatformInstallInfo() {
        if (process.platform === 'linux') {
            const info = detectLinuxInstallType({
                env: process.env,
                execPath: process.execPath,
                arch: process.arch
            });
            return {
                ...info,
                installCommand: info.managedExternally
                    ? buildLinuxInstallCommand(info.installType, '', info)
                    : null
            };
        }
        if (process.platform === 'win32') {
            return {
                installType: 'nsis',
                arch: process.arch,
                canAutoInstall: true,
                managedExternally: false,
                label: 'Windows Installer (.exe)',
                shortLabel: '.exe',
                packageExt: '.exe',
                appImagePath: null,
                installCommand: null
            };
        }
        return {
            installType: process.platform,
            arch: process.arch,
            canAutoInstall: false,
            managedExternally: false,
            label: process.platform === 'darwin' ? 'macOS' : process.platform,
            shortLabel: process.platform === 'darwin' ? '.dmg' : process.platform,
            packageExt: process.platform === 'darwin' ? '.dmg' : null,
            appImagePath: null,
            installCommand: null
        };
    }

    const initialInstallInfo = getPlatformInstallInfo();

    const updaterState = {
        status: 'idle', // 'idle' | 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error'
        currentVersion: app.getVersion(),
        latestVersion: null,
        version: app.getVersion(),
        releaseName: null,
        releaseDate: null,
        releaseNotes: null,
        releaseUrl: GITHUB_RELEASES_WEB_URL,
        assetName: null,
        assetUrl: null,
        assetSize: 0,
        expectedSha512: null,
        percent: 0,
        bytesPerSecond: 0,
        transferred: 0,
        total: 0,
        downloadedFilePath: null,
        downloadMethod: null, // 'github-direct' | 'electron-updater'
        lastCheckedAt: null,
        syncedWithGitHub: false,
        message: null,
        silent: false,
        isPackaged: app.isPackaged,
        edition: APP_EDITION,
        platform: process.platform,
        arch: process.arch,
        installType: initialInstallInfo.installType,
        installLabel: initialInstallInfo.label,
        installShortLabel: initialInstallInfo.shortLabel,
        packageExt: initialInstallInfo.packageExt,
        canAutoInstall: initialInstallInfo.canAutoInstall,
        managedExternally: initialInstallInfo.managedExternally,
        installCommand: initialInstallInfo.installCommand,
        runtimeVersions: {
            app: app.getVersion(),
            electron: process.versions.electron || '',
            chrome: process.versions.chrome || '',
            node: process.versions.node || '',
            v8: process.versions.v8 || ''
        }
    };

    let activeCheckPromise = null;
    let activeDownloadPromise = null;
    let isInstallingUpdate = false;

    function updateAndBroadcastState(eventName, patch = {}) {
        const installInfo = getPlatformInstallInfo();
        Object.assign(updaterState, patch, {
            currentVersion: app.getVersion(),
            platform: process.platform,
            arch: process.arch,
            installType: installInfo.installType,
            installLabel: installInfo.label,
            installShortLabel: installInfo.shortLabel,
            packageExt: installInfo.packageExt,
            canAutoInstall: installInfo.canAutoInstall,
            managedExternally: installInfo.managedExternally,
            runtimeVersions: {
                app: app.getVersion(),
                electron: process.versions.electron || '',
                chrome: process.versions.chrome || '',
                node: process.versions.node || '',
                v8: process.versions.v8 || ''
            }
        });
        if (patch.installCommand === undefined && installInfo.managedExternally) {
            updaterState.installCommand = installInfo.installCommand;
        }
        const payload = { event: eventName, ...updaterState };
        for (const win of browserWindows) {
            if (win && !win.isDestroyed()) {
                try {
                    win.webContents.send('updater-event', payload);
                } catch (_) {}
            }
        }
        return payload;
    }

    function httpGetBuffer(targetUrl, { timeoutMs = 15000, maxRedirects = 5, headers = {} } = {}) {
        return new Promise((resolve, reject) => {
            const requestUrl = (urlStr, redirectsLeft) => {
                let parsed;
                try {
                    parsed = new URL(urlStr);
                } catch (err) {
                    return reject(new Error(`Invalid URL: ${urlStr}`));
                }
                const client = parsed.protocol === 'http:' ? http : https;
                const req = client.get(urlStr, {
                    headers: {
                        'User-Agent': `QBrowse-Updater/${app.getVersion()} (${process.platform}; ${process.arch})`,
                        'Accept': 'application/vnd.github+json, application/octet-stream, text/plain, */*',
                        ...headers
                    },
                    agent: parsed.protocol === 'https:' ? updaterHttpsAgent : undefined,
                    timeout: timeoutMs
                }, (res) => {
                    if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
                        res.resume();
                        if (redirectsLeft <= 0) {
                            return reject(new Error('Too many redirects while contacting GitHub Releases'));
                        }
                        const nextUrl = new URL(res.headers.location, urlStr).toString();
                        return requestUrl(nextUrl, redirectsLeft - 1);
                    }
                    if (res.statusCode < 200 || res.statusCode >= 300) {
                        const chunks = [];
                        res.on('data', c => chunks.push(c));
                        res.on('end', () => {
                            const bodyText = Buffer.concat(chunks).toString('utf8').slice(0, 300);
                            const err = new Error(`HTTP ${res.statusCode} from ${parsed.hostname}${bodyText ? `: ${bodyText}` : ''}`);
                            err.statusCode = res.statusCode;
                            reject(err);
                        });
                        return;
                    }
                    const chunks = [];
                    res.on('data', chunk => chunks.push(chunk));
                    res.on('end', () => resolve({
                        buffer: Buffer.concat(chunks),
                        finalUrl: urlStr,
                        headers: res.headers
                    }));
                    res.on('error', reject);
                });
                req.on('timeout', () => {
                    req.destroy(new Error(`Request timed out (${timeoutMs}ms)`));
                });
                req.on('error', reject);
            };
            requestUrl(targetUrl, maxRedirects);
        });
    }

    function parseReleaseYaml(yamlText) {
        if (!yamlText || typeof yamlText !== 'string') return null;
        const result = {
            version: null,
            path: null,
            sha512: null,
            releaseDate: null,
            files: []
        };
        const lines = yamlText.split(/\r?\n/);
        let currentFile = null;

        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line || line.startsWith('#')) continue;

            if (line.startsWith('- url:')) {
                if (currentFile) result.files.push(currentFile);
                currentFile = {
                    url: line.replace(/^- url:\s*/, '').replace(/^['"]|['"]$/g, '').trim(),
                    sha512: null,
                    size: 0
                };
                continue;
            }
            if (currentFile && (rawLine.startsWith('  ') || rawLine.startsWith('\t'))) {
                const shaMatch = line.match(/^sha512:\s*(.+)$/);
                if (shaMatch) {
                    currentFile.sha512 = shaMatch[1].replace(/^['"]|['"]$/g, '').trim();
                    continue;
                }
                const sizeMatch = line.match(/^size:\s*(\d+)/);
                if (sizeMatch) {
                    currentFile.size = parseInt(sizeMatch[1], 10) || 0;
                    continue;
                }
            } else if (currentFile) {
                result.files.push(currentFile);
                currentFile = null;
            }

            const verMatch = line.match(/^version:\s*(.+)$/);
            if (verMatch) {
                result.version = normalizeSemver(verMatch[1].replace(/^['"]|['"]$/g, ''));
                continue;
            }
            const pathMatch = line.match(/^path:\s*(.+)$/);
            if (pathMatch) {
                result.path = pathMatch[1].replace(/^['"]|['"]$/g, '').trim();
                continue;
            }
            const rootShaMatch = line.match(/^sha512:\s*(.+)$/);
            if (rootShaMatch) {
                result.sha512 = rootShaMatch[1].replace(/^['"]|['"]$/g, '').trim();
                continue;
            }
            const dateMatch = line.match(/^releaseDate:\s*(.+)$/);
            if (dateMatch) {
                result.releaseDate = dateMatch[1].replace(/^['"]|['"]$/g, '').trim();
            }
        }
        if (currentFile) result.files.push(currentFile);
        return result.version ? result : null;
    }

    function selectBestPlatformAsset(assets = [], version = '', ymlData = null) {
        const validAssets = Array.isArray(assets)
            ? assets.filter(a => a && a.name && a.browser_download_url)
            : [];

        if (process.platform === 'win32') {
            return selectWindowsReleaseAsset(validAssets, ymlData);
        }

        if (process.platform === 'linux') {
            const installInfo = getPlatformInstallInfo();
            return selectLinuxReleaseAsset(validAssets, installInfo.installType, process.arch, ymlData);
        }

        // macOS / other platforms: prefer arch-matching .dmg (best for unsigned ad-hoc installs)
        if (process.platform === 'darwin') {
            const archToken = process.arch === 'arm64' ? 'arm64' : 'x64';
            const pick =
                validAssets.find(a => new RegExp(`${archToken}.*\\.dmg$`, 'i').test(a.name)) ||
                validAssets.find(a => /\.dmg$/i.test(a.name)) ||
                validAssets.find(a => new RegExp(`${archToken}.*\\.zip$`, 'i').test(a.name)) ||
                validAssets.find(a => /\.(dmg|zip|pkg)$/i.test(a.name));
            if (pick) {
                return {
                    name: pick.name,
                    url: pick.browser_download_url,
                    size: pick.size || 0,
                    sha512: ymlData?.sha512 || null
                };
            }
            return null;
        }
        const dmgOrZip = validAssets.find(a => /\.(dmg|zip|pkg)$/i.test(a.name));
        if (dmgOrZip) {
            return {
                name: dmgOrZip.name,
                url: dmgOrZip.browser_download_url,
                size: dmgOrZip.size || 0,
                sha512: ymlData?.sha512 || null
            };
        }
        return null;
    }

    async function fetchGitHubReleaseSyncData() {
        const defaultLinuxYml = 'latest-linux.yml';
        const ymlFileName = process.platform === 'linux'
            ? getLinuxMetadataFileName(process.arch)
            : (process.platform === 'darwin' ? 'latest-mac.yml' : 'latest.yml');
        let releaseObj = null;

        // 1. Primary: Query GitHub Releases REST API
        try {
            const { buffer } = await httpGetBuffer(`${GITHUB_RELEASES_API}?per_page=10`, { timeoutMs: 12000 });
            const releases = JSON.parse(buffer.toString('utf8'));
            if (Array.isArray(releases) && releases.length > 0) {
                const published = releases.filter(r => r && !r.draft && !r.prerelease && r.tag_name);
                published.sort((a, b) => compareSemver(b.tag_name, a.tag_name));
                releaseObj = published[0] || releases.find(r => r && !r.draft && r.tag_name) || null;
            }
        } catch (apiErr) {
            console.warn('[AutoUpdater] GitHub /releases API query warning:', apiErr.message);
            try {
                const { buffer } = await httpGetBuffer(GITHUB_LATEST_RELEASE_API, { timeoutMs: 10000 });
                const latest = JSON.parse(buffer.toString('utf8'));
                if (latest && latest.tag_name) releaseObj = latest;
            } catch (latestErr) {
                console.warn('[AutoUpdater] GitHub /releases/latest fallback warning:', latestErr.message);
            }
        }

        // 2. If GitHub REST API succeeded, also fetch edition-specific YML metadata for SHA-512 verification
        if (releaseObj && releaseObj.tag_name) {
            const latestVersion = normalizeSemver(releaseObj.tag_name);
            const assets = Array.isArray(releaseObj.assets) ? releaseObj.assets : [];
            let ymlData = null;

            const ymlAsset = assets.find(a => a && a.name === ymlFileName)
                || (process.platform === 'linux' ? assets.find(a => a && a.name === defaultLinuxYml) : null);
            if (ymlAsset && ymlAsset.browser_download_url) {
                try {
                    const { buffer } = await httpGetBuffer(ymlAsset.browser_download_url, { timeoutMs: 10000 });
                    ymlData = parseReleaseYaml(buffer.toString('utf8'));
                } catch (e) {
                    console.warn(`[AutoUpdater] Could not fetch ${ymlAsset.name}:`, e.message);
                }
            }

            const bestAsset = selectBestPlatformAsset(assets, latestVersion, ymlData);

            return {
                latestVersion,
                tagName: releaseObj.tag_name,
                releaseName: releaseObj.name || `QBrowse v${latestVersion}`,
                releaseDate: releaseObj.published_at || releaseObj.created_at || ymlData?.releaseDate || null,
                releaseNotes: releaseObj.body || '',
                releaseUrl: releaseObj.html_url || `${GITHUB_RELEASES_WEB_URL}/tag/${releaseObj.tag_name}`,
                asset: bestAsset,
                allAssets: assets.map(a => ({
                    name: a.name,
                    url: a.browser_download_url,
                    size: a.size || 0
                }))
            };
        }

        // 3. Rate-limit resilient fallback: Fetch edition YML directly via github.com release redirect
        let ymlResp = null;
        const directCandidates = process.platform === 'linux' && ymlFileName !== defaultLinuxYml
            ? [ymlFileName, defaultLinuxYml]
            : [ymlFileName];
        let lastYmlErr = null;
        for (const candidateYml of directCandidates) {
            try {
                const directYmlUrl = `${GITHUB_RELEASES_WEB_URL}/latest/download/${candidateYml}`;
                ymlResp = await httpGetBuffer(directYmlUrl, { timeoutMs: 12000 });
                break;
            } catch (err) {
                lastYmlErr = err;
            }
        }
        if (!ymlResp) {
            throw lastYmlErr || new Error('Unable to contact GitHub Releases metadata');
        }
        const { buffer, finalUrl } = ymlResp;
        const ymlData = parseReleaseYaml(buffer.toString('utf8'));
        if (!ymlData || !ymlData.version) {
            throw new Error('Unable to parse release metadata from GitHub Releases');
        }

        const latestVersion = normalizeSemver(ymlData.version);
        const tagMatch = finalUrl.match(/\/releases\/download\/([^/]+)\//);
        const tagName = tagMatch ? tagMatch[1] : `v${latestVersion}`;

        const installInfo = getPlatformInstallInfo();
        if (process.platform === 'linux' && installInfo.managedExternally) {
            return {
                latestVersion,
                tagName,
                releaseName: `QBrowse v${latestVersion}`,
                releaseDate: ymlData.releaseDate || null,
                releaseNotes: '',
                releaseUrl: `${GITHUB_RELEASES_WEB_URL}/tag/${tagName}`,
                asset: null,
                allAssets: []
            };
        }

        // Build candidate asset names (supports hyphenated/dotted Windows names & Linux install formats)
        const candidateNames = [];
        if (process.platform === 'linux') {
            const normArch = normalizeLinuxArch(process.arch);
            const debArch = normArch === 'arm64' ? 'arm64' : 'amd64';
            const rpmArch = normArch === 'arm64' ? 'aarch64' : 'x86_64';
            const appImageArch = normArch === 'arm64' ? 'arm64' : 'x86_64';

            if (installInfo.installType === 'deb') {
                candidateNames.push(`qbrowse_${latestVersion}_${debArch}.deb`);
            } else if (installInfo.installType === 'rpm') {
                candidateNames.push(`qbrowse-${latestVersion}.${rpmArch}.rpm`);
            } else if (installInfo.installType === 'pacman') {
                candidateNames.push(
                    `qbrowse-${latestVersion}-${normArch}.pacman`,
                    `qbrowse-${latestVersion}.pacman`
                );
            } else if (installInfo.installType === 'tarball') {
                candidateNames.push(
                    `QBrowse-${latestVersion}-${normArch}.tar.gz`,
                    `qbrowse-${latestVersion}.tar.gz`
                );
            } else {
                if (ymlData.path) candidateNames.push(ymlData.path);
                candidateNames.push(
                    `QBrowse-${latestVersion}-${appImageArch}.AppImage`,
                    `QBrowse-${latestVersion}.AppImage`
                );
            }
        } else if (process.platform === 'darwin') {
            candidateNames.push(
                `QBrowse-${latestVersion}-${process.arch}.dmg`,
                `QBrowse-${latestVersion}-arm64.dmg`
            );
            if (ymlData.path && !candidateNames.includes(ymlData.path)) candidateNames.push(ymlData.path);
        } else if (ymlData.path) {
            candidateNames.push(ymlData.path);
            const dotted = ymlData.path.replace(/-Setup-/g, '.Setup.').replace(/\s+/g, '.');
            if (dotted !== ymlData.path) candidateNames.push(dotted);
            const hyphenated = ymlData.path.replace(/\.Setup\./g, '-Setup-').replace(/\s+/g, '-');
            if (hyphenated !== ymlData.path && !candidateNames.includes(hyphenated)) candidateNames.push(hyphenated);
        } else if (process.platform === 'win32') {
            candidateNames.push(
                `QBrowse-Setup-${latestVersion}-x64.exe`,
                `QBrowse-Setup-${latestVersion}.exe`,
                `QBrowse.Setup.${latestVersion}.exe`
            );
        }

        const chosenName = candidateNames[0] || `QBrowse-${latestVersion}`;
        const chosenUrl = `${GITHUB_RELEASES_WEB_URL}/download/${tagName}/${chosenName}`;

        return {
            latestVersion,
            tagName,
            releaseName: `QBrowse v${latestVersion}`,
            releaseDate: ymlData.releaseDate || null,
            releaseNotes: '',
            releaseUrl: `${GITHUB_RELEASES_WEB_URL}/tag/${tagName}`,
            asset: {
                name: chosenName,
                url: chosenUrl,
                size: (process.platform === 'linux' && installInfo.installType !== 'appimage') ? 0 : (ymlData.files?.[0]?.size || 0),
                sha512: (process.platform === 'linux' && installInfo.installType !== 'appimage') ? null : (ymlData.sha512 || null),
                alternateUrls: candidateNames.slice(1).map(n => `${GITHUB_RELEASES_WEB_URL}/download/${tagName}/${n}`)
            },
            allAssets: []
        };
    }

    async function computeFileSha512Base64(filePath) {
        return new Promise((resolve, reject) => {
            const hash = crypto.createHash('sha512');
            const stream = fsSync.createReadStream(filePath);
            stream.on('data', chunk => hash.update(chunk));
            stream.on('end', () => resolve(hash.digest('base64')));
            stream.on('error', reject);
        });
    }

    async function tryNativeElectronUpdaterDownload({ silent = false } = {}) {
        const isWin = process.platform === 'win32';
        const isLinuxAppImage = process.platform === 'linux' && Boolean(process.env.APPIMAGE);
        if ((!isWin && !isLinuxAppImage) || !app.isPackaged || !ctx.autoUpdater) {
            return null;
        }
        const onProgress = (progressObj) => {
            updateAndBroadcastState('download-progress', {
                status: 'downloading',
                version: updaterState.latestVersion || updaterState.version,
                percent: Math.min(99, Math.round(progressObj?.percent || 0)),
                bytesPerSecond: Math.round(progressObj?.bytesPerSecond || 0),
                transferred: progressObj?.transferred || 0,
                total: progressObj?.total || updaterState.assetSize || 0,
                silent
            });
        };
        try {
            ctx.autoUpdater.on('download-progress', onProgress);
            const checkResult = await ctx.autoUpdater.checkForUpdates();
            if (!checkResult || !checkResult.updateInfo || compareSemver(checkResult.updateInfo.version, app.getVersion()) <= 0) {
                return null;
            }
            const downloadedFiles = await ctx.autoUpdater.downloadUpdate();
            const downloadedPath = Array.isArray(downloadedFiles) ? downloadedFiles[0] : (typeof downloadedFiles === 'string' ? downloadedFiles : null);
            if (downloadedPath && fsSync.existsSync(downloadedPath)) {
                const stat = await fs.stat(downloadedPath);
                updateAndBroadcastState('update-downloaded', {
                    status: 'downloaded',
                    version: normalizeSemver(checkResult.updateInfo.version) || updaterState.latestVersion || updaterState.version,
                    percent: 100,
                    bytesPerSecond: 0,
                    transferred: stat.size,
                    total: stat.size,
                    downloadedFilePath: downloadedPath,
                    downloadMethod: 'electron-updater',
                    installCommand: isLinuxAppImage ? buildLinuxInstallCommand('appimage', downloadedPath) : null,
                    message: null,
                    silent
                });
                return { status: 'downloaded', filePath: downloadedPath, version: updaterState.latestVersion, downloadMethod: 'electron-updater' };
            }
            return null;
        } catch (err) {
            console.warn('[AutoUpdater] Native electron-updater delta download failed, falling back to GitHub Releases direct download:', err?.message || err);
            return null;
        } finally {
            try { ctx.autoUpdater.removeListener('download-progress', onProgress); } catch (_) {}
        }
    }

    async function downloadGitHubUpdateAsset({ silent = false } = {}) {
        if (activeDownloadPromise) return activeDownloadPromise;

        activeDownloadPromise = (async () => {
            try {
                const installInfo = getPlatformInstallInfo();
                if (process.platform === 'linux' && installInfo.managedExternally) {
                    return {
                        status: 'managed-externally',
                        installType: installInfo.installType,
                        installCommand: installInfo.installCommand,
                        releaseUrl: updaterState.releaseUrl
                    };
                }

                if (!updaterState.assetUrl || !updaterState.assetName) {
                    await performGitHubUpdateCheck({ silent: true, autoDownload: false });
                }
                if (!updaterState.assetUrl || !updaterState.assetName) {
                    throw new Error(`No compatible ${installInfo.shortLabel || ''} package found for ${process.platform}/${process.arch} on GitHub Releases`.trim());
                }

                // On Windows (NSIS .blockmap) and Linux AppImage, try electron-updater's native differential updater first;
                // if latest.yml/latest-linux.yml or .blockmap is missing/404 or fails, fall back cleanly to direct GitHub download + SHA-512 verification.
                const supportsNativeDelta = process.platform === 'win32'
                    || (process.platform === 'linux' && installInfo.installType === 'appimage' && installInfo.canAutoInstall);
                if (supportsNativeDelta && app.isPackaged && ctx.autoUpdater) {
                    updateAndBroadcastState('download-progress', {
                        status: 'downloading',
                        version: updaterState.latestVersion || updaterState.version,
                        percent: 0,
                        bytesPerSecond: 0,
                        transferred: 0,
                        total: updaterState.assetSize || 0,
                        silent
                    });
                    const nativeResult = await tryNativeElectronUpdaterDownload({ silent });
                    if (nativeResult) {
                        return nativeResult;
                    }
                }

                // Save non-AppImage Linux packages (.deb/.rpm/.pacman/.tar.gz) to the user's Downloads folder
                // so users can easily inspect, double-click, or install them via package manager.
                let targetDir = path.join(app.getPath('userData'), 'updates');
                if (process.platform === 'linux' && !installInfo.canAutoInstall) {
                    try {
                        const dlDir = app.getPath('downloads');
                        if (dlDir) targetDir = dlDir;
                    } catch (_) {}
                }
                await fs.mkdir(targetDir, { recursive: true });

                const safeFileName = sanitizeUpdateFileName(updaterState.assetName, `QBrowse-${updaterState.latestVersion || 'update'}.bin`);
                const finalFilePath = path.join(targetDir, safeFileName);
                const partFilePath = `${finalFilePath}.part`;
                const resolvedInstallCommand = process.platform === 'linux'
                    ? buildLinuxInstallCommand(installInfo.installType, finalFilePath, installInfo)
                    : null;

                // Check if already downloaded and verified on disk
                if (fsSync.existsSync(finalFilePath)) {
                    try {
                        const stat = await fs.stat(finalFilePath);
                        const sizeMatches = !updaterState.assetSize || stat.size === updaterState.assetSize;
                        let hashMatches = true;
                        if (sizeMatches && updaterState.expectedSha512) {
                            const actualSha = await computeFileSha512Base64(finalFilePath);
                            hashMatches = (actualSha === updaterState.expectedSha512);
                        }
                        if (stat.size > 1024 * 1024 && sizeMatches && hashMatches) {
                            if (process.platform === 'linux' && finalFilePath.toLowerCase().endsWith('.appimage')) {
                                try { await fs.chmod(finalFilePath, 0o755); } catch (_) {}
                            }
                            updateAndBroadcastState('update-downloaded', {
                                status: 'downloaded',
                                version: updaterState.latestVersion || updaterState.version,
                                percent: 100,
                                transferred: stat.size,
                                total: stat.size,
                                downloadedFilePath: finalFilePath,
                                downloadMethod: 'github-direct',
                                installCommand: resolvedInstallCommand,
                                silent
                            });
                            return { status: 'downloaded', filePath: finalFilePath, installCommand: resolvedInstallCommand };
                        }
                    } catch (_) {}
                }

                updateAndBroadcastState('download-progress', {
                    status: 'downloading',
                    version: updaterState.latestVersion || updaterState.version,
                    percent: 0,
                    bytesPerSecond: 0,
                    transferred: 0,
                    total: updaterState.assetSize || 0,
                    silent
                });

                const urlsToTry = [updaterState.assetUrl];
                if (Array.isArray(updaterState.alternateAssetUrls)) {
                    for (const alt of updaterState.alternateAssetUrls) {
                        if (alt && !urlsToTry.includes(alt)) urlsToTry.push(alt);
                    }
                }
                // Also add hyphen/dot fallback URL in case asset name differs
                if (updaterState.assetUrl.includes('-Setup-')) {
                    urlsToTry.push(updaterState.assetUrl.replace(/-Setup-/g, '.Setup.'));
                } else if (updaterState.assetUrl.includes('.Setup.')) {
                    urlsToTry.push(updaterState.assetUrl.replace(/\.Setup\./g, '-Setup-'));
                }

                let downloadedOk = false;
                let lastErr = null;

                for (const candidateUrl of urlsToTry) {
                    try {
                        await streamDownloadToFile(candidateUrl, partFilePath, updaterState.expectedSha512, silent);
                        downloadedOk = true;
                        break;
                    } catch (err) {
                        lastErr = err;
                        console.warn('[AutoUpdater] Download attempt failed for', candidateUrl, ':', err.message);
                    }
                }

                if (!downloadedOk) {
                    throw lastErr || new Error('Failed to download update installer from GitHub Releases');
                }

                try {
                    if (fsSync.existsSync(finalFilePath)) {
                        await fs.unlink(finalFilePath);
                    }
                } catch (_) {}
                await fs.rename(partFilePath, finalFilePath);

                // Prune any older installers left in <userData>/updates (never touch user's Downloads folder)
                const defaultUpdatesDir = path.join(app.getPath('userData'), 'updates');
                if (path.resolve(targetDir) === path.resolve(defaultUpdatesDir)) {
                    pruneOldUpdatesInDir(targetDir, path.basename(finalFilePath), app.getVersion()).catch(() => {});
                }

                if (process.platform === 'linux' && finalFilePath.toLowerCase().endsWith('.appimage')) {
                    try { await fs.chmod(finalFilePath, 0o755); } catch (_) {}
                }

                const finalStat = await fs.stat(finalFilePath);
                updateAndBroadcastState('update-downloaded', {
                    status: 'downloaded',
                    version: updaterState.latestVersion || updaterState.version,
                    percent: 100,
                    bytesPerSecond: 0,
                    transferred: finalStat.size,
                    total: finalStat.size,
                    downloadedFilePath: finalFilePath,
                    downloadMethod: 'github-direct',
                    installCommand: resolvedInstallCommand,
                    message: null,
                    silent
                });

                debugLog('[AutoUpdater] Update downloaded and verified at:', finalFilePath);
                return { status: 'downloaded', filePath: finalFilePath, version: updaterState.latestVersion, installCommand: resolvedInstallCommand };
            } catch (err) {
                console.error('[AutoUpdater] Download error:', err);
                updateAndBroadcastState('error', {
                    status: 'error',
                    message: err?.message || String(err),
                    silent
                });
                return { status: 'error', message: err?.message || String(err) };
            } finally {
                activeDownloadPromise = null;
            }
        })();

        return activeDownloadPromise;
    }

    function streamDownloadToFile(targetUrl, destinationPath, expectedSha512, silent = false) {
        return new Promise((resolve, reject) => {
            const downloadWithRedirects = (urlStr, redirectsLeft) => {
                let parsed;
                try {
                    parsed = new URL(urlStr);
                } catch (e) {
                    return reject(new Error(`Invalid asset URL: ${urlStr}`));
                }
                const client = parsed.protocol === 'http:' ? http : https;
                const req = client.get(urlStr, {
                    headers: {
                        'User-Agent': `QBrowse-Updater/${app.getVersion()} (${process.platform}; ${process.arch})`,
                        'Accept': 'application/octet-stream, */*'
                    },
                    agent: parsed.protocol === 'https:' ? updaterHttpsAgent : undefined,
                    timeout: 30000
                }, (res) => {
                    if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
                        res.resume();
                        if (redirectsLeft <= 0) {
                            return reject(new Error('Too many redirects while downloading update'));
                        }
                        const nextUrl = new URL(res.headers.location, urlStr).toString();
                        return downloadWithRedirects(nextUrl, redirectsLeft - 1);
                    }

                    if (res.statusCode < 200 || res.statusCode >= 300) {
                        res.resume();
                        const err = new Error(`GitHub asset download returned HTTP ${res.statusCode}`);
                        err.statusCode = res.statusCode;
                        return reject(err);
                    }

                    const totalBytes = parseInt(res.headers['content-length'] || '0', 10) || updaterState.assetSize || 0;
                    let transferredBytes = 0;
                    const startTime = Date.now();
                    let lastBroadcastTime = 0;
                    const hash = crypto.createHash('sha512');
                    const fileStream = fsSync.createWriteStream(destinationPath);

                    res.on('data', (chunk) => {
                        transferredBytes += chunk.length;
                        hash.update(chunk);
                        const now = Date.now();
                        if (now - lastBroadcastTime >= 150 || (totalBytes > 0 && transferredBytes >= totalBytes)) {
                            lastBroadcastTime = now;
                            const elapsedSec = Math.max((now - startTime) / 1000, 0.1);
                            const speed = Math.round(transferredBytes / elapsedSec);
                            const pct = totalBytes > 0 ? Math.min(99, Math.round((transferredBytes / totalBytes) * 100)) : 0;
                            updateAndBroadcastState('download-progress', {
                                status: 'downloading',
                                version: updaterState.latestVersion || updaterState.version,
                                percent: pct,
                                bytesPerSecond: speed,
                                transferred: transferredBytes,
                                total: totalBytes,
                                silent
                            });
                        }
                    });

                    res.pipe(fileStream);

                    fileStream.on('finish', () => {
                        fileStream.close(() => {
                            const actualSha512 = hash.digest('base64');
                            if (expectedSha512 && actualSha512 !== expectedSha512) {
                                try { fsSync.unlinkSync(destinationPath); } catch (_) {}
                                return reject(new Error('Downloaded update failed SHA-512 integrity check'));
                            }
                            resolve({ transferredBytes, actualSha512 });
                        });
                    });

                    fileStream.on('error', (err) => {
                        res.destroy();
                        try { fsSync.unlinkSync(destinationPath); } catch (_) {}
                        reject(err);
                    });

                    res.on('error', (err) => {
                        fileStream.destroy();
                        try { fsSync.unlinkSync(destinationPath); } catch (_) {}
                        reject(err);
                    });
                });

                req.on('timeout', () => {
                    req.destroy(new Error('Update download connection timed out'));
                });
                req.on('error', reject);
            };

            downloadWithRedirects(targetUrl, 6);
        });
    }

    async function performGitHubUpdateCheck({ silent = false, autoDownload = true } = {}) {
        if (silent && (ctx.settingsStore?.strictOfflineMode === true || ctx.settingsStore?.bgAllowAutoUpdates === false)) {
            return { ...updaterState };
        }
        if (activeCheckPromise) return activeCheckPromise;
        if (updaterState.status === 'downloading') {
            return updaterState;
        }

        activeCheckPromise = (async () => {
            try {
                updateAndBroadcastState('checking-for-update', {
                    status: 'checking',
                    message: null,
                    silent
                });

                const syncData = await fetchGitHubReleaseSyncData();
                const currentVer = app.getVersion();
                const latestVer = syncData.latestVersion;
                const isNewer = compareSemver(latestVer, currentVer) > 0;

                const installInfo = getPlatformInstallInfo();
                const suggestedInstallCmd = process.platform === 'linux'
                    ? buildLinuxInstallCommand(
                        installInfo.installType,
                        installInfo.managedExternally ? '' : (syncData.asset?.name || ''),
                        installInfo
                    )
                    : null;

                const commonMeta = {
                    currentVersion: currentVer,
                    latestVersion: latestVer,
                    version: latestVer,
                    releaseName: syncData.releaseName,
                    releaseDate: syncData.releaseDate,
                    releaseNotes: syncData.releaseNotes,
                    releaseUrl: syncData.releaseUrl,
                    assetName: syncData.asset?.name || null,
                    assetUrl: syncData.asset?.url || null,
                    alternateAssetUrls: syncData.asset?.alternateUrls || [],
                    assetSize: syncData.asset?.size || 0,
                    expectedSha512: syncData.asset?.sha512 || null,
                    installCommand: suggestedInstallCmd,
                    lastCheckedAt: Date.now(),
                    syncedWithGitHub: true,
                    message: null,
                    silent
                };

                if (isNewer) {
                    // Check if already downloaded on disk
                    if (updaterState.downloadedFilePath && fsSync.existsSync(updaterState.downloadedFilePath) && updaterState.version === latestVer) {
                        const existingCmd = process.platform === 'linux'
                            ? buildLinuxInstallCommand(installInfo.installType, updaterState.downloadedFilePath, installInfo)
                            : null;
                        return updateAndBroadcastState('update-downloaded', {
                            ...commonMeta,
                            installCommand: existingCmd || suggestedInstallCmd,
                            status: 'downloaded',
                            percent: 100
                        });
                    }

                    updateAndBroadcastState('update-available', {
                        ...commonMeta,
                        status: 'available',
                        percent: 0
                    });

                    const canAutoDownloadNow = autoDownload && syncData.asset?.url && (process.platform !== 'linux' || installInfo.canAutoInstall);
                    if (canAutoDownloadNow) {
                        downloadGitHubUpdateAsset({ silent }).catch((err) => {
                            console.warn('[AutoUpdater] Auto-download failed:', err?.message || err);
                        });
                    }

                    return { ...updaterState };
                } else {
                    updateAndBroadcastState('update-not-available', {
                        ...commonMeta,
                        status: 'not-available',
                        version: currentVer
                    });
                    return { ...updaterState };
                }
            } catch (err) {
                console.warn('[AutoUpdater] GitHub Release check error:', err?.message || err);
                updateAndBroadcastState('error', {
                    status: 'error',
                    message: err?.message || 'Unable to sync with GitHub Releases',
                    silent
                });
                return { ...updaterState };
            } finally {
                activeCheckPromise = null;
            }
        })();

        return activeCheckPromise;
    }

    async function installDownloadedUpdate() {
        if (isInstallingUpdate) return { status: 'installing' };

        const filePath = updaterState.downloadedFilePath;
        if (filePath && fsSync.existsSync(filePath)) {
            isInstallingUpdate = true;
            try {
                if (process.platform === 'win32') {
                    if (updaterState.downloadMethod === 'electron-updater' && ctx.autoUpdater && app.isPackaged) {
                        try {
                            ctx.autoUpdater.quitAndInstall(true, true);
                            return { status: 'installing' };
                        } catch (nativeErr) {
                            console.warn('[AutoUpdater] Native Windows quitAndInstall failed, falling back to NSIS spawn:', nativeErr.message);
                        }
                    }

                    const args = ['/S', '--updated', '--force-run'];
                    const launchInstaller = () => new Promise((resolve, reject) => {
                        const child = spawn(filePath, args, {
                            detached: true,
                            stdio: 'ignore',
                            windowsHide: false
                        });
                        child.once('error', reject);
                        child.once('spawn', () => {
                            child.unref();
                            resolve(true);
                        });
                    });

                    try {
                        await launchInstaller();
                    } catch (spawnErr) {
                        console.warn('[AutoUpdater] Direct NSIS spawn failed, trying elevate/shell:', spawnErr.message);
                        const elevatePath = path.join(process.resourcesPath || '', 'elevate.exe');
                        if (fsSync.existsSync(elevatePath)) {
                            const elevated = spawn(elevatePath, [filePath, ...args], {
                                detached: true,
                                stdio: 'ignore'
                            });
                            elevated.unref();
                        } else {
                            await shell.openPath(filePath);
                        }
                    }

                    setTimeout(() => {
                        try {
                            app.removeAllListeners('window-all-closed');
                            for (const win of BrowserWindow.getAllWindows()) {
                                if (win && !win.isDestroyed()) win.destroy();
                            }
                        } catch (_) {}
                        app.quit();
                    }, 250);
                    return { status: 'installing' };
                }

                if (process.platform === 'linux') {
                    const installInfo = getPlatformInstallInfo();
                    const installCmd = buildLinuxInstallCommand(installInfo.installType, filePath, installInfo);

                    // If downloaded by electron-updater on an AppImage, let native AppImageUpdater apply & relaunch
                    if (updaterState.downloadMethod === 'electron-updater' && ctx.autoUpdater && app.isPackaged && process.env.APPIMAGE) {
                        try {
                            ctx.autoUpdater.quitAndInstall(false, true);
                            return { status: 'installing' };
                        } catch (nativeErr) {
                            console.warn('[AutoUpdater] Native AppImage quitAndInstall failed, falling back to atomic replace:', nativeErr.message);
                        }
                    }

                    const targetAppImage = process.env.APPIMAGE;
                    if (targetAppImage && filePath.toLowerCase().endsWith('.appimage')) {
                        try {
                            // POSIX-safe atomic staging & rename prevents ETXTBSY on the running AppImage
                            await replaceAppImageAtomically(filePath, targetAppImage, fs);
                            const child = spawn(targetAppImage, [], {
                                detached: true,
                                stdio: 'ignore'
                            });
                            child.unref();
                            setTimeout(() => app.quit(), 200);
                            return { status: 'installing' };
                        } catch (linuxErr) {
                            isInstallingUpdate = false;
                            console.warn('[AutoUpdater] AppImage atomic self-replace failed, opening folder:', linuxErr.message);
                            shell.showItemInFolder(filePath);
                            return {
                                status: 'opened-folder',
                                filePath,
                                installCommand: installCmd,
                                message: linuxErr.message
                            };
                        }
                    } else {
                        isInstallingUpdate = false;
                        // For .deb/.rpm, try system software installer first; for .pacman/.tar.gz (or if no GUI handler), reveal in file manager.
                        const lowerFile = filePath.toLowerCase();
                        if (lowerFile.endsWith('.deb') || lowerFile.endsWith('.rpm')) {
                            const openErr = await shell.openPath(filePath);
                            if (!openErr) {
                                return { status: 'opened-installer', filePath, installCommand: installCmd };
                            }
                        }
                        shell.showItemInFolder(filePath);
                        return { status: 'opened-folder', filePath, installCommand: installCmd };
                    }
                }

                isInstallingUpdate = false;
                await shell.openPath(filePath);
                return { status: 'opened-installer', filePath };
            } catch (err) {
                isInstallingUpdate = false;
                console.error('[AutoUpdater] Failed to launch installer:', err);
                return { status: 'error', message: err.message };
            }
        }

        // Only invoke electron-updater.quitAndInstall on Linux when actually running as an AppImage,
        // and never on unsigned macOS builds (Squirrel.Mac refuses unsigned apps).
        const canFallbackToElectronUpdater = ctx.autoUpdater && app.isPackaged
            && (process.platform !== 'linux' || Boolean(process.env.APPIMAGE))
            && (process.platform !== 'darwin' || Boolean(getPlatformInstallInfo().canAutoInstall));
        if (canFallbackToElectronUpdater) {
            try {
                ctx.autoUpdater.quitAndInstall(false, true);
                return { status: 'installing' };
            } catch (err) {
                return { status: 'error', message: err.message };
            }
        }

        return { status: 'error', message: 'No downloaded update file available to install' };
    }

    if (ctx.autoUpdater) {
        try {
            // Disable electron-updater's uncoordinated autoDownload so our GitHub Releases sync engine
            // resolves exact asset names (both hyphenated and dotted) without 404 or unsigned rejection.
            ctx.autoUpdater.autoDownload = false;
            ctx.autoUpdater.autoInstallOnAppQuit = false;
            ctx.autoUpdater.allowPrerelease = false;
            ctx.autoUpdater.verifyUpdateCodeSignature = () => Promise.resolve(null);
            try {
                ctx.autoUpdater.setFeedURL({
                    provider: 'github',
                    owner: GITHUB_OWNER,
                    repo: GITHUB_REPO,
                    releaseType: 'release'
                });
            } catch (_) {}
        } catch (e) {
            console.warn('[AutoUpdater] Initialization warning:', e.message);
        }
    }

    ipcMain.handle('updater-get-state', () => {
        const installInfo = getPlatformInstallInfo();
        return {
            ...updaterState,
            currentVersion: app.getVersion(),
            platform: process.platform,
            arch: process.arch,
            installType: installInfo.installType,
            installLabel: installInfo.label,
            installShortLabel: installInfo.shortLabel,
            packageExt: installInfo.packageExt,
            canAutoInstall: installInfo.canAutoInstall,
            managedExternally: installInfo.managedExternally,
            installCommand: updaterState.installCommand || installInfo.installCommand,
            runtimeVersions: {
                app: app.getVersion(),
                electron: process.versions.electron || '',
                chrome: process.versions.chrome || '',
                node: process.versions.node || '',
                v8: process.versions.v8 || ''
            }
        };
    });

    ipcMain.handle('updater-check', async () => {
        const installInfo = getPlatformInstallInfo();
        const shouldAutoDownload = process.platform !== 'linux' || Boolean(installInfo.canAutoInstall);
        return await performGitHubUpdateCheck({ silent: false, autoDownload: shouldAutoDownload });
    });

    ipcMain.handle('updater-download', async () => {
        return await downloadGitHubUpdateAsset({ silent: false });
    });

    ipcMain.handle('updater-quit-and-install', async () => {
        return await installDownloadedUpdate();
    });

    // Navigation History Lookup for middle-click Back/Forward

    return {
        getPlatformInstallInfo,
        performGitHubUpdateCheck,
        isUpdateDownloading: () => updaterState.status === 'downloading'
    };
};
