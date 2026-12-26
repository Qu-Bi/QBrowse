import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
    Puzzle, X, PenTool, ClipboardList, MessageSquare, 
    Copy, Cpu, Download, Zap, Globe, Send, FolderOpen, ExternalLink,
    Trash2, RefreshCw, Paperclip, FileText, Image as ImageIcon, Play, Pause, Square, Sliders,
    Mic, Volume2, Loader2, Search, Camera, Crop, Maximize2,
    Highlighter, StickyNote, ChevronDown, ChevronUp, ChevronRight, FileDown, ArrowUpRight, Check,
    ShieldCheck, AlertTriangle, XCircle, Magnet, FilePlus, ArrowUp, ArrowDown, Users, Plus, AppWindow
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import useUIStore from '../../store/useUIStore';
import useAIStore, { MODEL_PRESETS } from '../../store/useAIStore';
import useTabStore from '../../store/useTabStore';
import useTorrentStore from '../../store/useTorrentStore';
import usePwaStore from '../../store/usePwaStore';
import { WebsiteFavicon } from '../common/OmniboxLeadingIcon';
import SlidingPillSwitcher from '../common/SlidingPillSwitcher';
import DownloadSpeedGraph from '../common/DownloadSpeedGraph';
import { useAnnotationStore, normalizeAnnotationUrl, deduplicateAnnotationList, HIGHLIGHT_COLORS } from '../../store/useAnnotationStore';
import { useTranslation } from '../../i18n/index';

function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

export default function ToolHub() {
    const { t, intlLocale } = useTranslation();
    const installedPwas = usePwaStore(state => state.installedPwas);
    const launchPwa = usePwaStore(state => state.launchPwa);
    const uninstallPwa = usePwaStore(state => state.uninstallPwa);
    const isRightPanelOpen = useUIStore(state => state.isRightPanelOpen);
    const setIsRightPanelOpen = useUIStore(state => state.setIsRightPanelOpen);
    const toolHubPosition = useUIStore(state => state.settings?.toolHubPosition || 'right');
    const rightPanelTab = useUIStore(state => state.rightPanelTab);
    const setRightPanelTab = useUIStore(state => state.setRightPanelTab);
    const openModal = useUIStore(state => state.openModal);
    const activeModal = useUIStore(state => state.activeModal);
    const isModalClosing = useUIStore(state => state.isModalClosing);
    const setSettingsTab = useUIStore(state => state.setSettingsTab);
    const currentUrl = useUIStore(state => state.currentUrl);
    const downloads = useUIStore(state => state.downloads) || [];
    const torrents = useTorrentStore(state => state.torrents) || [];
    const sessionStats = useTorrentStore(state => state.sessionStats);
    const peerStatsById = useTorrentStore(state => state.peerStatsById) || {};
    const pendingTorrentPrompt = useTorrentStore(state => state.pendingPrompt);
    const speedHistoryById = useTorrentStore(state => state.speedHistoryById) || {};
    const downloadsSubTab = useTorrentStore(state => state.downloadsSubTab);
    const setDownloadsSubTab = useTorrentStore(state => state.setDownloadsSubTab);
    const isAddingTorrent = useTorrentStore(state => state.isAdding);
    const [magnetInput, setMagnetInput] = useState('');
    const [expandedTorrentIds, setExpandedTorrentIds] = useState({});
    const [torrentDetailTabById, setTorrentDetailTabById] = useState({});
    const [torrentFilter, setTorrentFilter] = useState('all'); // 'all' | 'active' | 'seeding' | 'paused'
    const [confirmDeleteTorrentId, setConfirmDeleteTorrentId] = useState(null);
    const [addOptionsOpen, setAddOptionsOpen] = useState(false);
    const [addOptionsDraft, setAddOptionsDraft] = useState({
        type: 'magnet',
        uri: '',
        filePath: '',
        outputDir: '',
        paused: false,
        dlLimitKbps: 0,
        ulLimitKbps: 0,
        peerLimit: 0,
        trackersText: '',
        disableTrackers: false,
        inspecting: false,
        preview: null,
        selectedFiles: null
    });
    const [isMountedEntered, setIsMountedEntered] = useState(false);

    useEffect(() => {
        if (!pendingTorrentPrompt) return;
        let cancelled = false;
        const nextBase = {
            type: pendingTorrentPrompt.type || 'magnet',
            uri: pendingTorrentPrompt.uri || '',
            filePath: pendingTorrentPrompt.filePath || '',
            outputDir: pendingTorrentPrompt.defaultOutputDir || '',
            paused: Boolean(useUIStore.getState().settings?.torrentStartPaused),
            dlLimitKbps: 0,
            ulLimitKbps: 0,
            peerLimit: 0,
            trackersText: '',
            disableTrackers: false,
            inspecting: true,
            preview: null,
            selectedFiles: null
        };
        setAddOptionsDraft(nextBase);
        setAddOptionsOpen(true);

        const runInspect = async () => {
            try {
                const store = useTorrentStore.getState();
                const preview = pendingTorrentPrompt.type === 'file'
                    ? await store.inspectTorrentFile(pendingTorrentPrompt.filePath)
                    : await store.inspectMagnet(pendingTorrentPrompt.uri);
                if (!cancelled && preview) {
                    const allIdx = Array.isArray(preview.files) ? preview.files.map((f) => f.index) : null;
                    setAddOptionsDraft((prev) => ({
                        ...prev,
                        inspecting: false,
                        preview,
                        outputDir: prev.outputDir || preview.output_folder || '',
                        selectedFiles: allIdx
                    }));
                    return;
                }
            } catch (_) {}
            if (!cancelled) {
                setAddOptionsDraft((prev) => ({ ...prev, inspecting: false }));
            }
        };
        runInspect();
        return () => { cancelled = true; };
    }, [pendingTorrentPrompt]);

    useEffect(() => {
        let raf1 = 0;
        let raf2 = 0;
        raf1 = requestAnimationFrame(() => {
            raf2 = requestAnimationFrame(() => {
                setIsMountedEntered(true);
            });
        });
        return () => {
            cancelAnimationFrame(raf1);
            cancelAnimationFrame(raf2);
        };
    }, []);

    const isPanelVisible = isRightPanelOpen && isMountedEntered;

    // AI Store Hooks
    const { 
        chatHistory, chatInput, setChatInput, attachedFiles, addAttachment, 
        removeAttachment, clearAttachments, aiContextEnabled, setAiContextEnabled, 
        ttsEnabled, setTtsEnabled, webSearchEnabled, setWebSearchEnabled, parsePdfAsImage,
        isGenerating, isRunning, status, toggleEngine, sendChatMessage, stopChatMessage, activeModelId,
        downloadedModels, downloadProgress, downloadDetail, downloadModel, cancelDownload
    } = useAIStore();

    const [isRecording, setIsRecording] = useState(false);
    const [isTranscribing, setIsTranscribing] = useState(false);

    const [notesContent, setNotesContent] = useState(() => {
        try {
            return localStorage.getItem('qbrowse_notes_content') || '';
        } catch {
            return '';
        }
    });
    const [spaceNotesMap, setSpaceNotesMap] = useState(() => {
        try {
            const raw = localStorage.getItem('qbrowse_notes_spaces');
            return raw ? JSON.parse(raw) : {};
        } catch {
            return {};
        }
    });
    const [scratchpadScope, setScratchpadScope] = useState('global'); // 'global' or spaceId
    const [hoveredScratchpadScope, setHoveredScratchpadScope] = useState(null);

    const [hubToast, setHubToast] = useState(null);
    const fileInputRef = useRef(null);
    const chatEndRef = useRef(null);

    const [clipboardHistory, setClipboardHistory] = useState(() => {
        try {
            const stored = localStorage.getItem('qbrowse_clipboard_history');
            return stored ? JSON.parse(stored) : [];
        } catch {
            return [];
        }
    });

    const showHubToast = (msg) => {
        setHubToast(msg);
        setTimeout(() => setHubToast(null), 2500);
    };

    // Web Notes State
    const [hoveredRightPanelTab, setHoveredRightPanelTab] = useState(null);
    const [notesSubTab, setNotesSubTab] = useState('web'); // 'web' | 'scratchpad'
    const [hoveredNotesSubTab, setHoveredNotesSubTab] = useState(null);
    const [webNotesQuery, setWebNotesQuery] = useState('');
    const [webNotesSpaceFilter, setWebNotesSpaceFilter] = useState('all'); // 'all' | 'current'
    const [hoveredWebNotesSpaceFilter, setHoveredWebNotesSpaceFilter] = useState(null);
    const [collapsedDomains, setCollapsedDomains] = useState({});
    const [editingNoteId, setEditingNoteId] = useState(null);
    const [editingNoteText, setEditingNoteText] = useState('');

    useEffect(() => {
        useAIStore.getState().fetchEngineStatus();
    }, []);

    const rawAnnotations = useAnnotationStore(state => state.annotations);
    const annotations = useMemo(() => deduplicateAnnotationList(rawAnnotations), [rawAnnotations]);
    const removeAnnotation = useAnnotationStore(state => state.removeAnnotation);
    const updateAnnotation = useAnnotationStore(state => state.updateAnnotation);
    const exportToMarkdown = useAnnotationStore(state => state.exportToMarkdown);
    const activeSpace = useTabStore(state => state.activeSpace);
    const customSpaces = useUIStore(state => state.settings?.customSpaces) || [
        { id: 'personal', name: 'Personal', icon: 'User' },
        { id: 'work', name: 'Work', icon: 'Briefcase' }
    ];
    const theme = useUIStore(state => state.theme);
    const isBright = theme === 'light' && activeSpace !== 'ghost' && activeSpace !== 'tor';

    const localizeSpaceName = (sp) => {
        if (!sp) return '';
        if (sp.id === 'personal' && (!sp.name || sp.name === 'Personal')) return t('nav.personal', null, 'Personal');
        if (sp.id === 'work' && (!sp.name || sp.name === 'Work')) return t('nav.work', null, 'Work');
        return sp.name || sp.id;
    };

    const getSpaceDisplayName = (spaceId) => {
        if (!spaceId) return t('nav.personal', null, 'Personal');
        const found = (customSpaces || []).find(s => s.id === spaceId);
        if (found) return localizeSpaceName(found);
        if (spaceId === 'personal') return t('nav.personal', null, 'Personal');
        if (spaceId === 'work') return t('nav.work', null, 'Work');
        if (spaceId === 'ghost') return t('tools.common.incognito', null, 'Incognito');
        if (spaceId === 'tor') return 'Tor';
        return spaceId;
    };

    const formatModelSize = (rawSize) => {
        if (!rawSize) return '';
        return rawSize
            .replace(/\(Model\)/g, `(${t('tools.aiSettings.modelWord', null, 'Model')})`)
            .replace(/\(Vision\)/g, `(${t('tools.aiSettings.visionWord', null, 'Vision')})`);
    };

    const toggleDomainCollapse = (domain) => {
        setCollapsedDomains(prev => ({ ...prev, [domain]: !prev[domain] }));
    };

    const handleJumpToAnnotation = (ann) => {
        if (!ann || !ann.url) return;
        const tabStore = useTabStore.getState();
        const currentSpace = ann.space || tabStore.activeSpace || 'personal';

        if (tabStore.activeSpace !== currentSpace) {
            tabStore.setActiveSpace(currentSpace);
        }

        const spaceTabs = tabStore.getTabsForSpace
            ? (tabStore.getTabsForSpace(currentSpace) || [])
            : (currentSpace === 'personal' 
                ? tabStore.privateTabs 
                : (currentSpace === 'work' 
                    ? tabStore.workTabs 
                    : (currentSpace === 'tor' ? (tabStore.torTabs || []) : tabStore.ghostTabs)));

        const targetCleanUrl = normalizeAnnotationUrl(ann.url);
        let existingTab = spaceTabs.find(t => normalizeAnnotationUrl(t.url) === targetCleanUrl);

        // Fallback: match by origin and pathname
        if (!existingTab && ann.url) {
            try {
                const parsedAnn = new URL(ann.url);
                existingTab = spaceTabs.find(t => {
                    if (!t.url) return false;
                    try {
                        const parsedTab = new URL(t.url);
                        return parsedTab.origin === parsedAnn.origin && parsedTab.pathname === parsedAnn.pathname;
                    } catch (_) { return false; }
                });
            } catch (_) {}
        }

        let targetTabId;
        if (existingTab) {
            targetTabId = existingTab.id;
            tabStore.handleSwitchToTab(existingTab.id, currentSpace);
        } else {
            const newTab = tabStore.addTab({
                id: `t-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                title: ann.title || ann.domain || t('common.loading', null, 'Loading...'),
                url: ann.url,
                active: true,
                folderId: null
            });
            targetTabId = newTab.id;
        }

        const dispatchJump = () => {
            window.dispatchEvent(new CustomEvent('qbrowse-jump-to-annotation', {
                detail: { id: ann.id, tabId: targetTabId, url: ann.url, annotation: ann }
            }));
            const wv = window.qbrowseWebviews?.[targetTabId];
            if (wv && typeof wv.send === 'function') {
                try {
                    wv.send('qbrowse-scroll-to-annotation', { id: ann.id, annotation: ann });
                } catch (_) {}
            }
        };

        // Dispatch immediately and across staggered intervals to ensure webview receives it
        dispatchJump();
        setTimeout(dispatchJump, 100);
        setTimeout(dispatchJump, 300);
        setTimeout(dispatchJump, 700);
        setTimeout(dispatchJump, 1400);

        setIsRightPanelOpen(false);
        showHubToast(t('tools.toolhub.toasts.jumpingToNote', null, 'Jumping to note on page...'));
    };

    const handleExportMarkdown = () => {
        const exportSpace = webNotesSpaceFilter === 'all' ? null : (webNotesSpaceFilter === 'current' ? activeSpace : webNotesSpaceFilter);
        const md = exportToMarkdown(exportSpace);
        try {
            const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `qbrowse-notes-${new Date().toISOString().slice(0, 10)}.md`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            showHubToast(t('tools.toolhub.toasts.exportedMarkdown', null, 'Exported Markdown file!'));
        } catch (_) {
            navigator.clipboard.writeText(md);
            showHubToast(t('tools.toolhub.toasts.copiedNotesMarkdown', null, 'Copied notes to clipboard as Markdown!'));
        }
    };

    // Auto-scroll chat to bottom
    useEffect(() => {
        if (rightPanelTab === 'ai' && chatEndRef.current) {
            chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
        }
    }, [chatHistory, isGenerating, rightPanelTab]);

    // Save notes persistently
    useEffect(() => {
        try {
            localStorage.setItem('qbrowse_notes_content', notesContent);
        } catch(e) {}
    }, [notesContent]);

    useEffect(() => {
        try {
            localStorage.setItem('qbrowse_notes_spaces', JSON.stringify(spaceNotesMap));
        } catch(e) {}
    }, [spaceNotesMap]);

    // Real System Clipboard Reader
    const syncSystemClipboard = async () => {
        try {
            const currentSpace = useTabStore.getState().activeSpace;
            if (currentSpace === 'ghost' || currentSpace === 'tor') return;

            let text = '';
            if (window.electronAPI && typeof window.electronAPI.readClipboardText === 'function') {
                text = await window.electronAPI.readClipboardText();
            } else if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
                text = await navigator.clipboard.readText();
            }

            if (!text || !text.trim()) return;
            const cleanText = text.trim();
            if (cleanText.includes('.onion')) return;

            setClipboardHistory(prev => {
                if (prev.length > 0 && prev[0].content === cleanText) {
                    return prev;
                }

                let type = 'text';
                if (/^#(?:[0-9a-fA-F]{3}){1,2}$|^rgb/i.test(cleanText)) {
                    type = 'color';
                } else if (/^https?:\/\//i.test(cleanText)) {
                    type = 'url';
                }

                const filtered = prev.filter(item => item.content !== cleanText);
                const newItem = {
                    id: Date.now().toString(),
                    type,
                    content: cleanText,
                    time: new Date().toLocaleTimeString(intlLocale || undefined, { hour: '2-digit', minute: '2-digit' })
                };

                const updated = [newItem, ...filtered].slice(0, 100);
                try {
                    localStorage.setItem('qbrowse_clipboard_history', JSON.stringify(updated));
                } catch (e) {}
                return updated;
            });
        } catch (e) {
            console.warn('Sync clipboard failed:', e);
        }
    };

    useEffect(() => {
        if (isRightPanelOpen || rightPanelTab === 'clipboard') {
            syncSystemClipboard();
        }
    }, [isRightPanelOpen, rightPanelTab]);

    const handleCopyClip = async (text) => {
        if (!text) return;
        try {
            if (window.electronAPI && typeof window.electronAPI.writeClipboardText === 'function') {
                await window.electronAPI.writeClipboardText(text);
            } else if (navigator.clipboard) {
                await navigator.clipboard.writeText(text);
            }
            showHubToast(t('tools.toolhub.toasts.copiedToClipboard', null, 'Copied to clipboard!'));
        } catch {
            showHubToast(t('tools.toolhub.toasts.copiedToClipboard', null, 'Copied!'));
        }
    };

    const handleDeleteClip = (id, e) => {
        e.stopPropagation();
        setClipboardHistory(prev => {
            const updated = prev.filter(item => item.id !== id);
            try {
                localStorage.setItem('qbrowse_clipboard_history', JSON.stringify(updated));
            } catch (e) {}
            return updated;
        });
        showHubToast(t('tools.toolhub.toasts.clipDeleted', null, 'Clip deleted'));
    };

    const handleClearAllClips = () => {
        setClipboardHistory([]);
        try {
            localStorage.removeItem('qbrowse_clipboard_history');
        } catch (e) {}
        showHubToast(t('tools.toolhub.toasts.clipboardCleared', null, 'Clipboard history cleared'));
    };

    const attachFiles = async (fileList) => {
        const files = Array.from(fileList || []);
        for (const file of files) {
            const isImage = Boolean(file.type && file.type.startsWith('image/'));
            const isPdf = file.type === 'application/pdf' || (file.name && file.name.endsWith('.pdf'));

            // PDF to Image Processing
            if (isPdf && parsePdfAsImage) {
                showHubToast(t('tools.toolhub.toasts.parsingPdf', { name: file.name }, `Parsing PDF visually: ${file.name}`));
                try {
                    const pdfjsLib = await import('pdfjs-dist');
                    pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;
                    const arrayBuffer = await file.arrayBuffer();
                    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

                    // Limit to first 10 pages to save VRAM
                    const totalPagesToParse = Math.min(pdf.numPages, 10);

                    for (let pageNum = 1; pageNum <= totalPagesToParse; pageNum++) {
                        const page = await pdf.getPage(pageNum);
                        const viewport = page.getViewport({ scale: 1.5 });

                        const canvas = document.createElement('canvas');
                        const context = canvas.getContext('2d');
                        canvas.height = viewport.height;
                        canvas.width = viewport.width;

                        await page.render({ canvasContext: context, viewport }).promise;
                        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);

                        addAttachment({
                            name: t('tools.toolhub.pdfPageName', { name: file.name, page: pageNum }, `${file.name} (Pg ${pageNum})`),
                            size: t('tools.toolhub.pdfImageSize', null, 'PDF Image'),
                            type: 'image',
                            isImage: true,
                            dataUrl: dataUrl,
                            content: undefined
                        });
                    }

                    if (pdf.numPages > 10) {
                        showHubToast(t('tools.toolhub.toasts.pdfVramLimit', { name: file.name }, `Parsed first 10 pages of ${file.name} as images (VRAM limit).`));
                    }
                } catch (err) {
                    console.error('Failed to parse PDF as image:', err);
                    showHubToast(t('tools.toolhub.toasts.pdfVisualFailed', null, 'Failed to parse PDF visually. Falling back to text extraction.'));
                }
                continue;
            }

            let contentText = undefined;
            let previewDataUrl = undefined;

            if (isImage) {
                const reader = new FileReader();
                previewDataUrl = await new Promise(r => { reader.onload = e => r(e.target.result); reader.readAsDataURL(file); });
            }

            if (isPdf && file.path && window.electronAPI && typeof window.electronAPI.rustExtractPdfText === 'function') {
                try {
                    contentText = await window.electronAPI.rustExtractPdfText(file.path);
                } catch (_) {
                    contentText = undefined;
                }
            }
            if (contentText === undefined && window.electronAPI && typeof window.electronAPI.parseFile === 'function' && file.path) {
                try {
                    // This extracts text from PDF, DOCX, Images via OCR, and regular files
                    contentText = await window.electronAPI.parseFile(file.path);
                } catch(err) {
                    console.error('Failed to parse file via IPC:', err);
                    if (!isImage && !file.name.endsWith('.pdf') && !file.name.endsWith('.docx')) {
                        const reader = new FileReader();
                        contentText = await new Promise(r => { reader.onload = e => r(e.target.result); reader.readAsText(file); });
                    }
                }
            } else if (!isImage) {
                const reader = new FileReader();
                contentText = await new Promise(r => { reader.onload = e => r(e.target.result); reader.readAsText(file); });
            }

            addAttachment({
                name: file.name || `image-${Date.now()}.png`,
                size: (file.size / 1024).toFixed(1) + ' KB',
                type: isImage ? 'image' : 'text',
                isImage,
                dataUrl: previewDataUrl,
                content: contentText
            });
        }
    };

    const handleFileUpload = async (e) => {
        await attachFiles(e.target.files);
        e.target.value = null; // Reset input
    };

    const handlePaste = async (e) => {
        const clipboardData = e.clipboardData;
        if (!clipboardData) return;

        const imageFiles = [];
        if (clipboardData.items && clipboardData.items.length > 0) {
            for (const item of Array.from(clipboardData.items)) {
                if (item.type && item.type.startsWith('image/')) {
                    const blob = item.getAsFile();
                    if (blob) {
                        const ext = (item.type.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '') || 'png';
                        const namedFile = new File([blob], `pasted-image-${Date.now()}.${ext}`, { type: item.type });
                        imageFiles.push(namedFile);
                    }
                }
            }
        }
        if (imageFiles.length === 0 && clipboardData.files && clipboardData.files.length > 0) {
            for (const f of Array.from(clipboardData.files)) {
                if (f.type && f.type.startsWith('image/')) {
                    const ext = (f.type.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '') || 'png';
                    const namedFile = f.name ? f : new File([f], `pasted-image-${Date.now()}.${ext}`, { type: f.type });
                    imageFiles.push(namedFile);
                }
            }
        }

        if (imageFiles.length > 0) {
            e.preventDefault();
            await attachFiles(imageFiles);
        }
    };

    const handleComposerDrop = async (e) => {
        const dt = e.dataTransfer;
        if (!dt?.files || dt.files.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        await attachFiles(dt.files);
    };

    const extractActivePageContext = async (forceExtract = false) => {
        if (!aiContextEnabled && !forceExtract) return '';
        if (typeof useAIStore.getState().extractActivePageContext === 'function') {
            return await useAIStore.getState().extractActivePageContext(forceExtract, currentUrl);
        }
        return currentUrl || '';
    };

    const handleSend = async () => {
        if (!chatInput.trim() && attachedFiles.length === 0) return;
        const fullPageContext = await extractActivePageContext(false);
        sendChatMessage(chatInput, fullPageContext);
    };

    const handleSummarizePage = async () => {
        if (isGenerating) return;
        const fullPageContext = await extractActivePageContext(true);
        if (!fullPageContext || (!fullPageContext.includes('PAGE CONTENT:') && !currentUrl)) {
            showHubToast(t('tools.toolhub.toasts.openPageFirst', null, 'Open a web page first to summarize it'));
            return;
        }
        sendChatMessage(
            t('tools.toolhub.summarizePrompt', null, "Summarize this web page clearly with key takeaways and main points based on its content."),
            fullPageContext,
            { forceContext: true }
        );
    };

    const handleMicToggle = async () => {
        const { startRecording, stopRecordingAndTranscribe } = await import('../../utils/whisperSTT');
        if (isRecording) {
            setIsTranscribing(true);
            setIsRecording(false);
            try {
                const text = await stopRecordingAndTranscribe();
                if (text) {
                    setChatInput(prev => prev + (prev ? ' ' : '') + text);
                }
            } catch (err) {
                showHubToast(t('tools.toolhub.toasts.transcriptionFailed', null, 'Transcription failed'));
            } finally {
                setIsTranscribing(false);
            }
        } else {
            try {
                await startRecording();
                setIsRecording(true);
            } catch (err) {
                showHubToast(t('tools.toolhub.toasts.micDenied', null, 'Microphone access denied'));
            }
        }
    };

    const activePresetName = MODEL_PRESETS.find(m => m.id === activeModelId)?.name || 'Gemma 4 E2B Instruct (Q4_K_M)';

    return (
        <>
            {/* Click-outside backdrop — only mount/blur when panel is open to free GPU RAM when idle */}
            {isRightPanelOpen && (
                <div 
                    className={`fixed inset-0 z-[44999] bg-black/35 backdrop-blur-[3px] transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isPanelVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
                    }`}
                    onClick={() => setIsRightPanelOpen(false)}
                    onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsRightPanelOpen(false);
                    }}
                />
            )}

            <div 
                id="toolhub-container"
                style={{
                    transform: isPanelVisible
                        ? 'translate3d(0, 0, 0) scale(1)'
                        : (toolHubPosition === 'left'
                            ? 'translate3d(-108%, 0, 0) scale(0.97)'
                            : 'translate3d(108%, 0, 0) scale(0.97)'),
                    willChange: isPanelVisible ? 'transform, opacity' : 'auto'
                }}
                className={`fixed top-2 bottom-2 md:top-2 md:bottom-2 ${
                    toolHubPosition === 'left' ? 'left-2 md:left-3' : 'right-2 md:right-3'
                } w-96 md:w-[460px] ${
                isBright 
                    ? `bg-white/92 ${isPanelVisible ? 'backdrop-blur-3xl' : ''} border border-black/[0.08] text-zinc-900 shadow-[0_20px_60px_-10px_rgba(0,0,0,0.12),0_8px_25px_-5px_rgba(0,0,0,0.06)]` 
                    : `bg-[#0c0d14]/94 ${isPanelVisible ? 'backdrop-blur-3xl' : ''} border border-white/[0.08] text-white shadow-[0_25px_70px_-15px_rgba(0,0,0,0.85),0_10px_35px_-5px_rgba(0,0,0,0.6)]`
            } rounded-3xl flex flex-col overflow-hidden z-[45000] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isPanelVisible 
                    ? 'opacity-100 pointer-events-auto' 
                    : 'opacity-0 pointer-events-none select-none'
            }`} 
                onClick={e => e.stopPropagation()}
                onContextMenu={e => { e.preventDefault(); e.stopPropagation(); }}
            >

                {hubToast && (
                    <div className={`absolute ${toolHubPosition === 'left' ? '-right-32' : '-left-32'} top-1/2 -translate-y-1/2 bg-accent text-black px-3 py-1.5 rounded-lg text-xs font-bold animate-pop-in shadow-lg`}>
                        {hubToast}
                    </div>
                )}

                {Array.isArray(installedPwas) && installedPwas.length > 0 && (
                    <div className={`px-3 py-2 border-b ${
                        isBright ? 'border-black/[0.06] bg-black/[0.015]' : 'border-white/[0.05] bg-white/[0.015]'
                    }`}>
                        <div className={`flex items-center justify-between mb-1.5 px-1 text-[10px] font-bold uppercase tracking-wider ${
                            isBright ? 'text-zinc-500' : 'text-white/45'
                        }`}>
                            <span className="flex items-center gap-1.5">
                                <AppWindow size={11} className="text-accent" />
                                {t('pwa.installedAppsTitle', null, 'Installed Apps (PWAs)')}
                            </span>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setIsRightPanelOpen(false);
                                        useUIStore.getState().openSettingsTab?.('apps');
                                    }}
                                    className="text-[10px] font-semibold text-accent hover:underline cursor-pointer normal-case tracking-normal"
                                >
                                    {t('pwa.manageBtn', null, 'Manage')}
                                </button>
                                <span className="font-mono">{installedPwas.length}</span>
                            </div>
                        </div>
                        <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pb-0.5">
                            {installedPwas.map((pwa, idx) => (
                                <div
                                    key={pwa.id}
                                    style={{ animationDelay: `${Math.min(idx, 8) * 35}ms` }}
                                    className={`group flex items-center gap-1.5 pl-2 pr-1 py-1 rounded-full border shrink-0 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md animate-tile-in ${
                                        isBright
                                            ? 'bg-black/[0.03] hover:bg-black/[0.06] border-black/[0.08] text-zinc-900'
                                            : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-white/90'
                                    }`}
                                >
                                    <button
                                        type="button"
                                        onClick={() => launchPwa(pwa.id)}
                                        className="flex items-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
                                        title={t('pwa.openInAppTooltip', { name: pwa.name }, `Open ${pwa.name}`)}
                                    >
                                        <WebsiteFavicon
                                            url={pwa.startUrl}
                                            src={pwa.iconUrl || ''}
                                            size={14}
                                            fallback={<AppWindow size={13} className="text-accent" />}
                                        />
                                        <span className="text-[11px] font-semibold max-w-[110px] truncate">{pwa.name}</span>
                                        {pwa.isRunning && (
                                            <span className="relative flex h-1.5 w-1.5 shrink-0">
                                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                                                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-400" />
                                            </span>
                                        )}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => uninstallPwa(pwa.id)}
                                        className={`w-5 h-5 rounded-full flex items-center justify-center transition cursor-pointer ${
                                            isBright ? 'text-zinc-400 hover:text-red-600 hover:bg-red-500/10' : 'text-white/40 hover:text-red-400 hover:bg-red-500/20'
                                        }`}
                                        title={t('pwa.uninstallTooltip', null, 'Uninstall app')}
                                    >
                                        <Trash2 size={10} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                <div className={`p-3 px-4 flex justify-between items-center border-b ${
                    isBright ? 'border-black/[0.06] bg-black/[0.02]' : 'border-white/[0.05] bg-white/[0.02]'
                } backdrop-blur-md`}>
                    <div className="flex items-center gap-2">
                        <Puzzle size={14} className="text-accent" />
                        <h2 className={`text-xs font-semibold tracking-tight ${isBright ? 'text-zinc-900' : 'text-white'} uppercase font-mono`}>
                            {t('tools.toolhub.title', null, 'Tool Hub')}
                        </h2>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <button
                            onClick={() => {
                                setIsRightPanelOpen(false);
                                setTimeout(() => useUIStore.getState().setIsSnippingMode(true), 150);
                            }}
                            className={`px-3 py-1 rounded-full ${
                                isBright 
                                    ? 'bg-accent/20 hover:bg-accent/30 text-zinc-950 border-accent/50 shadow-xs' 
                                    : 'bg-accent/15 hover:bg-accent/25 text-accent border-accent/40 hover:border-accent/60 shadow-[0_0_12px_var(--accent-15)]'
                            } border transition text-[11px] font-mono flex items-center gap-1.5 cursor-pointer active:scale-95`}
                            title={t('tools.toolhub.snipTitle', null, 'Interactive Screen Snip (Crop Selection)')}
                        >
                            <Crop size={11} className="text-accent" />
                            <span>{t('tools.toolhub.snip', null, 'Snip')}</span>
                        </button>
                        <button
                            onClick={() => {
                                setIsRightPanelOpen(false);
                                useUIStore.getState().captureVisibleViewport();
                            }}
                            className={`w-7 h-7 flex items-center justify-center rounded-full ${
                                isBright 
                                    ? 'bg-accent/10 hover:bg-accent/20 text-zinc-800 border-accent/40 shadow-xs' 
                                    : 'bg-accent/10 hover:bg-accent/20 text-accent/80 hover:text-accent border-accent/30 hover:border-accent/50 shadow-[0_0_8px_var(--accent-10)]'
                            } border transition cursor-pointer active:scale-95`}
                            title={t('tools.toolhub.captureViewportTitle', null, 'Capture Visible Viewport')}
                        >
                            <Camera size={12} />
                        </button>
                        <button
                            onClick={() => {
                                setIsRightPanelOpen(false);
                                useUIStore.getState().captureFullPage();
                            }}
                            className={`w-7 h-7 flex items-center justify-center rounded-full ${
                                isBright 
                                    ? 'bg-accent/10 hover:bg-accent/20 text-zinc-800 border-accent/40 shadow-xs' 
                                    : 'bg-accent/10 hover:bg-accent/20 text-accent/80 hover:text-accent border-accent/30 hover:border-accent/50 shadow-[0_0_8px_var(--accent-10)]'
                            } border transition cursor-pointer active:scale-95`}
                            title={t('tools.toolhub.captureFullTitle', null, 'Capture Full Scrolling Page')}
                        >
                            <Maximize2 size={12} />
                        </button>
                        <div className={`w-px h-3.5 ${isBright ? 'bg-black/10' : 'bg-white/10'} mx-0.5`} />
                        <button 
                            onClick={() => setIsRightPanelOpen(false)} 
                            className={`w-7 h-7 flex items-center justify-center rounded-full ${isBright ? 'text-zinc-400 hover:text-zinc-900 hover:bg-black/5' : 'text-zinc-400 hover:text-white hover:bg-white/10'} transition cursor-pointer`}
                        >
                            <X size={13} />
                        </button>
                    </div>
                </div>

                <div className="px-4 pt-3 pb-1">
                    {(() => {
                        const tabs = [
                            { id: 'notes', label: t('tools.toolhub.tabs.notes', null, 'Notes'), icon: PenTool, iconColor: isBright ? 'text-amber-600' : 'text-amber-400' },
                            { id: 'clipboard', label: t('tools.toolhub.tabs.clipboard', null, 'Clipboard'), icon: ClipboardList, iconColor: isBright ? 'text-cyan-600' : 'text-cyan-400' },
                            { id: 'ai', label: t('tools.toolhub.tabs.ai', null, 'Local AI'), icon: Cpu, iconColor: isBright ? 'text-purple-600' : 'text-purple-400' },
                            { id: 'downloads', label: t('tools.toolhub.tabs.downloads', null, 'Downloads'), icon: Download, iconColor: isBright ? 'text-emerald-600' : 'text-emerald-400' }
                        ];
                        const activeTabIdx = Math.max(0, tabs.findIndex(t => t.id === rightPanelTab));
                        const hoveredTabIdx = tabs.findIndex(t => t.id === hoveredRightPanelTab);

                        return (
                            <div 
                                onMouseLeave={() => setHoveredRightPanelTab(null)}
                                className={`relative flex p-1 rounded-full border shadow-xs select-none ${
                                isBright 
                                    ? 'bg-black/[0.03] border-black/[0.06]' 
                                    : 'bg-[#0c0d14]/78 border-white/[0.06] shadow-[0_2px_8px_rgba(0,0,0,0.3)]'
                            } font-mono text-[11px]`}>
                                {/* Subtle Hover Preview Pill */}
                                {hoveredTabIdx !== -1 && hoveredRightPanelTab !== rightPanelTab && (
                                    <div
                                        className={`absolute top-1 bottom-1 w-[calc(25%-2px)] rounded-full transition-all duration-200 pointer-events-none ${
                                            isBright ? 'bg-black/[0.04]' : 'bg-white/[0.05]'
                                        }`}
                                        style={{
                                            transform: `translateX(${hoveredTabIdx * 100}%)`,
                                            left: '2px'
                                        }}
                                    />
                                )}
                                {/* Animated Sliding Pill Indicator */}
                                <div 
                                    className={`absolute top-1 bottom-1 w-[calc(25%-2px)] rounded-full transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] pointer-events-none ${
                                        isBright
                                            ? 'bg-white border border-black/[0.08] shadow-[0_2px_8px_rgba(0,0,0,0.08)]'
                                            : 'border'
                                    }`} 
                                    style={{ 
                                        transform: `translateX(${activeTabIdx * 100}%)`,
                                        left: '2px',
                                        ...(!isBright ? {
                                            borderColor: 'var(--accent-30, rgba(212, 188, 148, 0.4))',
                                            backgroundColor: 'var(--accent-15, rgba(212, 188, 148, 0.16))',
                                            boxShadow: '0 2px 10px rgba(212, 188, 148, 0.18), inset 0 1px 0 0 rgba(255, 255, 255, 0.18)'
                                        } : {})
                                    }}
                                />
                                {tabs.map(tab => {
                                    const Icon = tab.icon;
                                    const isActive = rightPanelTab === tab.id;
                                    return (
                                        <button
                                            key={tab.id}
                                            onMouseEnter={() => setHoveredRightPanelTab(tab.id)}
                                            onClick={() => setRightPanelTab(tab.id)}
                                            className={`relative z-10 flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-full transition-all duration-300 active:scale-95 cursor-pointer ${
                                                isActive 
                                                    ? (isBright ? 'text-zinc-950 font-bold' : 'text-accent font-bold')
                                                    : (isBright ? 'text-zinc-500 hover:text-zinc-900' : 'text-zinc-400 hover:text-zinc-200')
                                            }`}
                                        >
                                            <Icon size={12} className={tab.iconColor} />
                                            <span>{tab.label}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        );
                    })()}
                </div>

                <div className="flex-1 overflow-hidden relative">
                    {/* NOTES TAB */}
                    <div className={`absolute inset-0 p-4 pb-2 flex flex-col transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${rightPanelTab === 'notes' ? 'opacity-100 translate-x-0 z-10' : 'opacity-0 -translate-x-4 pointer-events-none z-0'}`}>
                        {/* Segmented Subtab Header */}
                        <div 
                            onMouseLeave={() => setHoveredNotesSubTab(null)}
                            className={`relative flex p-1 rounded-full border shadow-xs mb-3 flex-shrink-0 select-none ${
                            isBright ? 'bg-black/[0.03] border-black/[0.06]' : 'bg-[#0c0d14]/78 border-white/[0.06] shadow-[0_2px_8px_rgba(0,0,0,0.3)]'
                        }`}>
                            {/* Subtle Hover Preview Pill */}
                            {hoveredNotesSubTab && hoveredNotesSubTab !== notesSubTab && (
                                <div
                                    className={`absolute top-1 bottom-1 w-[calc(50%-4px)] rounded-full transition-all duration-200 pointer-events-none ${
                                        isBright ? 'bg-black/[0.04]' : 'bg-white/[0.05]'
                                    }`}
                                    style={{
                                        transform: hoveredNotesSubTab === 'scratchpad' ? 'translateX(100%)' : 'translateX(0)',
                                        left: '2px'
                                    }}
                                />
                            )}
                            {/* Animated Sliding Indicator Pill */}
                            <div 
                                className={`absolute top-1 bottom-1 w-[calc(50%-4px)] rounded-full transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] pointer-events-none ${
                                    isBright
                                        ? 'bg-white border border-black/[0.08] shadow-[0_2px_8px_rgba(0,0,0,0.08)]'
                                        : 'border'
                                }`}
                                style={{
                                    transform: notesSubTab === 'scratchpad' ? 'translateX(100%)' : 'translateX(0)',
                                    left: '2px',
                                    ...(!isBright ? {
                                        borderColor: 'var(--accent-30, rgba(212, 188, 148, 0.4))',
                                        backgroundColor: 'var(--accent-15, rgba(212, 188, 148, 0.16))',
                                        boxShadow: '0 2px 10px rgba(212, 188, 148, 0.18), inset 0 1px 0 0 rgba(255, 255, 255, 0.18)'
                                    } : {})
                                }}
                            />
                            <button
                                type="button"
                                onMouseEnter={() => setHoveredNotesSubTab('web')}
                                onClick={() => setNotesSubTab('web')}
                                className={`relative z-10 flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-full text-xs font-semibold transition-all duration-300 active:scale-95 cursor-pointer ${
                                    notesSubTab === 'web'
                                        ? (isBright ? 'text-zinc-950 font-bold' : 'text-accent font-bold')
                                        : (isBright ? 'text-zinc-600 hover:text-zinc-950' : 'text-white/60 hover:text-white')
                                }`}
                            >
                                <Globe size={13} />
                                <span>{t('tools.toolhub.webNotesTab', { count: annotations.length }, `Web Notes (${annotations.length})`)}</span>
                            </button>
                            <button
                                type="button"
                                onMouseEnter={() => setHoveredNotesSubTab('scratchpad')}
                                onClick={() => setNotesSubTab('scratchpad')}
                                className={`relative z-10 flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-full text-xs font-semibold transition-all duration-300 active:scale-95 cursor-pointer ${
                                    notesSubTab === 'scratchpad'
                                        ? (isBright ? 'text-zinc-950 font-bold' : 'text-accent font-bold')
                                        : (isBright ? 'text-zinc-600 hover:text-zinc-950' : 'text-white/60 hover:text-white')
                                }`}
                            >
                                <PenTool size={13} />
                                <span>{t('tools.toolhub.scratchpadTab', null, 'Scratchpad')}</span>
                            </button>
                        </div>

                        {notesSubTab === 'scratchpad' ? (
                            <div className="flex-1 flex flex-col min-h-0 gap-2.5">
                                {(() => {
                                    const scratchpadTabs = [
                                        { id: 'global', name: t('tools.toolhub.globalScope', null, 'Global') },
                                        { id: 'current', name: t('tools.toolhub.spaceScope', { space: getSpaceDisplayName(activeSpace) }, `${getSpaceDisplayName(activeSpace)} Space`) },
                                        ...(customSpaces || []).filter(sp => sp.id !== activeSpace).map(sp => ({ id: sp.id, name: localizeSpaceName(sp) }))
                                    ];
                                    const activeIdx = Math.max(0, scratchpadTabs.findIndex(t => t.id === scratchpadScope));
                                    const hoveredIdx = scratchpadTabs.findIndex(t => t.id === hoveredScratchpadScope);
                                    const resolvedSpaceKey = scratchpadScope === 'global'
                                        ? 'global'
                                        : (scratchpadScope === 'current' ? (activeSpace || 'personal') : scratchpadScope);
                                    const currentPadValue = resolvedSpaceKey === 'global'
                                        ? notesContent
                                        : (spaceNotesMap[resolvedSpaceKey] ?? '');

                                    return (
                                        <>
                                            <div
                                                onMouseLeave={() => setHoveredScratchpadScope(null)}
                                                className={`relative flex items-center p-0.5 rounded-full border shadow-xs select-none flex-shrink-0 overflow-hidden ${
                                                    isBright ? 'bg-black/[0.03] border-black/[0.06]' : 'bg-[#0c0d14]/78 border-white/[0.06] shadow-[0_2px_8px_rgba(0,0,0,0.3)]'
                                                }`}
                                            >
                                                {hoveredIdx >= 0 && hoveredIdx !== activeIdx && (
                                                    <div
                                                        className={`absolute top-0.5 bottom-0.5 rounded-full transition-all duration-200 pointer-events-none ${
                                                            isBright ? 'bg-black/[0.04]' : 'bg-white/[0.05]'
                                                        }`}
                                                        style={{
                                                            width: `calc((100% - 4px) / ${scratchpadTabs.length})`,
                                                            transform: `translateX(${hoveredIdx * 100}%)`,
                                                            left: '2px'
                                                        }}
                                                    />
                                                )}
                                                <div
                                                    className={`absolute top-0.5 bottom-0.5 rounded-full transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] pointer-events-none ${
                                                        isBright ? 'bg-white border border-black/[0.08] shadow-xs' : 'border'
                                                    }`}
                                                    style={{
                                                        width: `calc((100% - 4px) / ${scratchpadTabs.length})`,
                                                        transform: `translateX(${activeIdx * 100}%)`,
                                                        left: '2px',
                                                        ...(!isBright ? {
                                                            borderColor: 'var(--accent-30, rgba(212, 188, 148, 0.4))',
                                                            backgroundColor: 'var(--accent-15, rgba(212, 188, 148, 0.16))',
                                                            boxShadow: '0 2px 10px rgba(212, 188, 148, 0.18), inset 0 1px 0 0 rgba(255, 255, 255, 0.18)'
                                                        } : {})
                                                    }}
                                                />
                                                {scratchpadTabs.map(tabItem => {
                                                    const isSelected = scratchpadScope === tabItem.id;
                                                    return (
                                                        <button
                                                            key={tabItem.id}
                                                            type="button"
                                                            onMouseEnter={() => setHoveredScratchpadScope(tabItem.id)}
                                                            onClick={() => setScratchpadScope(tabItem.id)}
                                                            className={`relative z-10 flex-1 flex items-center justify-center text-center px-2 py-1 rounded-full text-[10px] font-semibold truncate transition-all duration-300 active:scale-95 cursor-pointer ${
                                                                isSelected
                                                                    ? (isBright ? 'text-zinc-950 font-bold' : 'text-accent font-bold')
                                                                    : (isBright ? 'text-zinc-500 hover:text-zinc-900' : 'text-white/45 hover:text-white')
                                                            }`}
                                                            title={t('tools.toolhub.scratchpadTitle', { name: tabItem.name }, `Scratchpad: ${tabItem.name}`)}
                                                        >
                                                            <span className="truncate">{tabItem.name}</span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                            <div className={`flex-1 flex flex-col min-h-0 ${isBright ? 'bg-black/[0.02] border-black/[0.06]' : 'bg-white/[0.03] border-white/[0.06]'} border rounded-2xl p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]`}>
                                                <textarea
                                                    value={currentPadValue}
                                                    onChange={e => {
                                                        const val = e.target.value;
                                                        if (resolvedSpaceKey === 'global') {
                                                            setNotesContent(val);
                                                        } else {
                                                            setSpaceNotesMap(prev => ({ ...prev, [resolvedSpaceKey]: val }));
                                                        }
                                                    }}
                                                    placeholder={resolvedSpaceKey === 'global'
                                                        ? t('tools.toolhub.scratchpadGlobalPlaceholder', null, 'Jot down global thoughts, notes, links... markdown supported.')
                                                        : t('tools.toolhub.scratchpadSpacePlaceholder', { space: getSpaceDisplayName(resolvedSpaceKey) }, `Scratchpad for ${getSpaceDisplayName(resolvedSpaceKey)} Space... markdown supported.`)}
                                                    className={`w-full h-full bg-transparent text-sm ${isBright ? 'text-zinc-900 placeholder-zinc-400' : 'text-white/90 placeholder-white/30'} resize-none outline-none custom-scrollbar leading-relaxed font-sans`}
                                                    spellCheck="false"
                                                />
                                            </div>
                                        </>
                                    );
                                })()}
                            </div>
                        ) : (
                            <div className="flex-1 flex flex-col min-h-0">
                                {/* Search & Space Filter Bar */}
                                <div className="flex flex-col gap-2 mb-3 flex-shrink-0">
                                    <div className={`flex items-center gap-2 ${isBright ? 'bg-black/[0.03] border-black/[0.08]' : 'bg-white/[0.03] border-white/[0.06]'} border rounded-full px-3.5 py-1.5 focus-within:border-accent transition`}>
                                        <Search size={13} className={isBright ? "text-zinc-400 flex-shrink-0" : "text-white/40 flex-shrink-0"} />
                                        <input
                                            type="text"
                                            value={webNotesQuery}
                                            onChange={e => setWebNotesQuery(e.target.value)}
                                            placeholder={t('tools.toolhub.searchNotesPlaceholder', null, 'Search highlights, notes, domains...')}
                                            className={`flex-1 bg-transparent text-xs ${isBright ? 'text-zinc-900 placeholder-zinc-400' : 'text-white placeholder-white/35'} outline-none`}
                                        />
                                        {webNotesQuery && (
                                            <button onClick={() => setWebNotesQuery('')} className={`${isBright ? 'text-zinc-400 hover:text-zinc-900' : 'text-white/40 hover:text-white'} text-xs px-1 cursor-pointer`} title={t('tools.toolhub.clearSearchTitle', null, 'Clear search')}>
                                                <X size={12} />
                                            </button>
                                        )}
                                    </div>

                                    <div className="flex items-center justify-between gap-2">
                                        {(() => {
                                            const filterTabs = [
                                                { id: 'all', label: t('tools.toolhub.allSpaces', null, 'All Spaces') },
                                                { id: 'current', label: t('tools.toolhub.spaceScope', { space: getSpaceDisplayName(activeSpace) }, `${getSpaceDisplayName(activeSpace)} Space`) },
                                                ...(customSpaces || []).filter(sp => sp.id !== activeSpace).map(sp => ({ id: sp.id, label: localizeSpaceName(sp) }))
                                            ];
                                            const activeFilterIdx = Math.max(0, filterTabs.findIndex(f => f.id === webNotesSpaceFilter));
                                            const hoveredFilterIdx = filterTabs.findIndex(f => f.id === hoveredWebNotesSpaceFilter);

                                            return (
                                                <div 
                                                    onMouseLeave={() => setHoveredWebNotesSpaceFilter(null)}
                                                    className={`relative flex-1 flex items-center p-0.5 rounded-full border shadow-xs min-w-0 select-none overflow-hidden ${
                                                    isBright ? 'bg-black/[0.03] border-black/[0.06]' : 'bg-[#0c0d14]/78 border-white/[0.06] shadow-[0_2px_8px_rgba(0,0,0,0.3)]'
                                                }`}>
                                                    {hoveredFilterIdx >= 0 && hoveredFilterIdx !== activeFilterIdx && (
                                                        <div
                                                            className={`absolute top-0.5 bottom-0.5 rounded-full transition-all duration-200 pointer-events-none ${
                                                                isBright ? 'bg-black/[0.04]' : 'bg-white/[0.05]'
                                                            }`}
                                                            style={{
                                                                width: `calc((100% - 2px) / ${filterTabs.length})`,
                                                                transform: `translateX(${hoveredFilterIdx * 100}%)`,
                                                                left: '1px'
                                                            }}
                                                        />
                                                    )}
                                                    <div 
                                                        className={`absolute top-0.5 bottom-0.5 rounded-full transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] pointer-events-none ${
                                                            isBright
                                                                ? 'bg-white border border-black/[0.08] shadow-xs'
                                                                : 'border'
                                                        }`}
                                                        style={{
                                                            width: `calc((100% - 2px) / ${filterTabs.length})`,
                                                            transform: `translateX(${activeFilterIdx * 100}%)`,
                                                            left: '1px',
                                                            ...(!isBright ? {
                                                                borderColor: 'var(--accent-30, rgba(212, 188, 148, 0.4))',
                                                                backgroundColor: 'var(--accent-15, rgba(212, 188, 148, 0.16))',
                                                                boxShadow: '0 2px 10px rgba(212, 188, 148, 0.18), inset 0 1px 0 0 rgba(255, 255, 255, 0.18)'
                                                            } : {})
                                                        }}
                                                    />
                                                    {filterTabs.map(fTab => {
                                                        const isSelected = webNotesSpaceFilter === fTab.id;
                                                        return (
                                                            <button
                                                                key={fTab.id}
                                                                type="button"
                                                                onMouseEnter={() => setHoveredWebNotesSpaceFilter(fTab.id)}
                                                                onClick={() => setWebNotesSpaceFilter(fTab.id)}
                                                                className={`relative z-10 flex-1 flex items-center justify-center text-center px-2 py-1 rounded-full text-[10px] font-semibold truncate transition-all duration-300 active:scale-95 cursor-pointer ${
                                                                    isSelected 
                                                                        ? (isBright ? 'text-zinc-950 font-bold' : 'text-accent font-bold') 
                                                                        : (isBright ? 'text-zinc-500 hover:text-zinc-900' : 'text-white/40 hover:text-white')
                                                                }`}
                                                                title={fTab.label}
                                                            >
                                                                <span className="truncate">{fTab.label}</span>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            );
                                        })()}

                                        <button
                                            onClick={handleExportMarkdown}
                                            disabled={annotations.length === 0}
                                            className={`flex items-center gap-1.5 px-3 py-1 rounded-full flex-shrink-0 ${
                                                isBright 
                                                    ? 'bg-black/[0.03] hover:bg-black/[0.06] text-zinc-700 hover:text-zinc-950 border-black/10' 
                                                    : 'bg-white/[0.04] hover:bg-white/[0.08] text-white/70 hover:text-white border-white/[0.08]'
                                            } disabled:opacity-30 text-[11px] font-medium border transition cursor-pointer shadow-xs`}
                                            title={t('tools.toolhub.exportMdTitle', null, 'Export Notes as Markdown (.md)')}
                                        >
                                            <FileDown size={12} />
                                            <span>{t('tools.toolhub.exportMd', null, 'Export MD')}</span>
                                        </button>
                                    </div>
                                </div>

                                {/* Domain-Grouped Highlights List */}
                                <div className="flex-1 overflow-y-auto custom-scrollbar pr-0.5 flex flex-col gap-2.5">
                                    {(() => {
                                        const resolvedFilterSpace = webNotesSpaceFilter === 'all'
                                            ? null
                                            : (webNotesSpaceFilter === 'current' ? activeSpace : webNotesSpaceFilter);
                                        const spaceFiltered = resolvedFilterSpace
                                            ? annotations.filter(a => (a.space || 'personal') === resolvedFilterSpace)
                                            : annotations;
                                        const queryLower = webNotesQuery.toLowerCase().trim();
                                        const filtered = queryLower
                                            ? spaceFiltered.filter(a =>
                                                (a.text && a.text.toLowerCase().includes(queryLower)) ||
                                                (a.note && a.note.toLowerCase().includes(queryLower)) ||
                                                (a.domain && a.domain.toLowerCase().includes(queryLower)) ||
                                                (a.title && a.title.toLowerCase().includes(queryLower))
                                              )
                                            : spaceFiltered;

                                        if (filtered.length === 0) {
                                            return (
                                                <div className={`flex-1 flex flex-col items-center justify-center text-center p-6 ${isBright ? 'text-zinc-400' : 'text-white/40'}`}>
                                                    <Highlighter size={32} className="text-accent/30 mb-2.5" />
                                                    <p className={`text-xs font-semibold ${isBright ? 'text-zinc-700' : 'text-white/70'} mb-1`}>{t('tools.toolhub.noWebNotesTitle', null, 'No Web Notes Saved')}</p>
                                                    <p className="text-[11px] leading-relaxed max-w-[260px]">
                                                        {t('tools.toolhub.noWebNotesDesc', null, 'Highlight text on any webpage or click "Note" in the floating pill to keep persistent notes across visits.')}
                                                    </p>
                                                </div>
                                            );
                                        }

                                        const domainMap = new Map();
                                        filtered.forEach(ann => {
                                            const d = ann.domain || t('tools.toolhub.otherDomain', null, 'Other');
                                            if (!domainMap.has(d)) domainMap.set(d, []);
                                            domainMap.get(d).push(ann);
                                        });

                                        const domainGroups = Array.from(domainMap.entries()).map(([domain, items]) => ({
                                            domain,
                                            count: items.length,
                                            items: items.sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt))
                                        })).sort((a, b) => b.count - a.count);

                                        return domainGroups.map(group => {
                                            const isCollapsed = !!collapsedDomains[group.domain];
                                            return (
                                                <div key={group.domain} className={`${isBright ? 'bg-black/[0.02] border-black/[0.06]' : 'bg-white/[0.03] border-white/[0.06]'} border rounded-2xl overflow-hidden shadow-xs`}>
                                                    {/* Group Header */}
                                                    <button
                                                        onClick={() => toggleDomainCollapse(group.domain)}
                                                        className={`w-full flex items-center justify-between p-3 px-3.5 ${
                                                            isBright ? 'bg-black/[0.015] hover:bg-black/[0.04] border-black/[0.06]' : 'bg-white/[0.02] hover:bg-white/[0.05] border-white/[0.06]'
                                                        } transition text-left cursor-pointer border-b`}
                                                    >
                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                            <Globe size={13} className="text-accent flex-shrink-0" />
                                                            <span className={`text-xs font-bold ${isBright ? 'text-zinc-900' : 'text-white/95'} tracking-wide truncate`}>{group.domain}</span>
                                                            <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full ${isBright ? 'bg-black/10 text-zinc-700 border-black/5' : 'bg-white/10 text-white/70 border-white/5'} border`}>
                                                                {group.count}
                                                            </span>
                                                        </div>
                                                        <ChevronDown size={14} className={`${isBright ? 'text-zinc-400' : 'text-white/40'} transition-transform duration-200 ${isCollapsed ? '-rotate-90' : ''}`} />
                                                    </button>

                                                    {/* Group Items */}
                                                    {!isCollapsed && (
                                                        <div className="p-2.5 flex flex-col gap-2.5">
                                                            {group.items.map(ann => {
                                                                const colorConfig = HIGHLIGHT_COLORS[ann.color] || HIGHLIGHT_COLORS.accent;
                                                                const isEditing = editingNoteId === ann.id;

                                                                return (
                                                                    <div 
                                                                        key={ann.id} 
                                                                        onContextMenu={(e) => {
                                                                            e.preventDefault();
                                                                            e.stopPropagation();
                                                                            useUIStore.getState().setToolHubContextMenu({
                                                                                x: e.clientX,
                                                                                y: e.clientY,
                                                                                type: 'note',
                                                                                item: ann
                                                                            });
                                                                        }}
                                                                        className={`p-3 rounded-xl ${
                                                                            isBright 
                                                                                ? 'bg-white/80 hover:bg-white border-black/[0.08] hover:border-black/15 shadow-xs' 
                                                                                : 'bg-white/[0.025] hover:bg-white/[0.05] border-white/[0.06] hover:border-white/[0.14]'
                                                                        } border transition flex flex-col gap-2.5 group/card shadow-xs cursor-context-menu`}
                                                                    >
                                                                        {/* Page Title & Space Badge */}
                                                                        <div className="flex items-center justify-between gap-2">
                                                                            <div className="flex items-center gap-2 min-w-0">
                                                                                <div 
                                                                                    className="w-2.5 h-2.5 rounded-full flex-shrink-0 shadow-[0_0_8px_currentColor]" 
                                                                                    style={{ backgroundColor: colorConfig.border, color: colorConfig.border }} 
                                                                                    title={t('tools.toolhub.colorTitle', { color: t(`tools.common.colors.${ann.color || 'accent'}`, null, colorConfig.label) }, `Color: ${colorConfig.label}`)}
                                                                                />
                                                                                <span 
                                                                                    className={`text-[11px] font-medium ${isBright ? 'text-zinc-800 hover:text-zinc-950' : 'text-white/80 hover:text-white'} truncate max-w-[210px] cursor-pointer hover:underline transition`} 
                                                                                    title={ann.title || ann.url}
                                                                                    onClick={() => handleJumpToAnnotation(ann)}
                                                                                >
                                                                                    {ann.title || ann.domain}
                                                                                </span>
                                                                            </div>
                                                                            <span className={`text-[9px] uppercase font-mono px-1.5 py-0.5 rounded-md ${isBright ? 'bg-black/5 border-black/5 text-zinc-500' : 'bg-white/5 border-white/5 text-white/50'} border`}>
                                                                                {getSpaceDisplayName(ann.space || 'personal')}
                                                                            </span>
                                                                        </div>

                                                                        {/* Text Quote Snippet */}
                                                                        <div 
                                                                            className={`text-xs ${isBright ? 'text-zinc-900 bg-black/[0.02] hover:bg-black/[0.04]' : 'text-white/95 bg-white/[0.015] hover:bg-white/[0.03]'} pl-3 border-l-2 leading-relaxed cursor-pointer transition py-0.5 rounded-r`}
                                                                            style={{ borderColor: colorConfig.border }}
                                                                            onClick={() => handleJumpToAnnotation(ann)}
                                                                            title={t('tools.toolhub.jumpHighlightTitle', null, 'Click to jump to this highlight on page')}
                                                                        >
                                                                            "{ann.text}"
                                                                        </div>

                                                                        {/* Attached Sticky Note */}
                                                                        {isEditing ? (
                                                                            <div className="flex flex-col gap-2 mt-1">
                                                                                <textarea
                                                                                    value={editingNoteText}
                                                                                    onChange={e => setEditingNoteText(e.target.value)}
                                                                                    placeholder={t('tools.toolhub.editNotePlaceholder', null, 'Add a note or thought...')}
                                                                                    className={`w-full h-16 ${
                                                                                        isBright ? 'bg-black/[0.04] border-black/15 text-zinc-900 focus:border-accent' : 'bg-white/[0.04] border-white/20 text-white focus:border-accent/60'
                                                                                    } backdrop-blur-md border rounded-xl p-2.5 text-xs outline-none resize-none`}
                                                                                    autoFocus
                                                                                />
                                                                                <div className="flex items-center justify-end gap-1.5">
                                                                                    {ann.note ? (
                                                                                        <button
                                                                                            onClick={() => {
                                                                                                updateAnnotation(ann.id, { note: '' });
                                                                                                setEditingNoteId(null);
                                                                                                showHubToast(t('tools.toolhub.toasts.noteRemoved', null, 'Note removed'));
                                                                                            }}
                                                                                            className={`px-2 py-1 rounded-lg text-[10px] ${isBright ? 'text-red-500 hover:bg-red-500/10' : 'text-red-400 hover:bg-red-500/10'} cursor-pointer`}
                                                                                            title={t('tools.toolhub.deleteNoteTitle', null, 'Delete note text')}
                                                                                        >
                                                                                            {t('tools.toolhub.deleteNote', null, 'Delete Note')}
                                                                                        </button>
                                                                                    ) : null}
                                                                                    <button
                                                                                        onClick={() => setEditingNoteId(null)}
                                                                                        className={`px-2.5 py-1 rounded-lg text-[10px] ${isBright ? 'text-zinc-500 hover:text-zinc-900' : 'text-white/50 hover:text-white'} cursor-pointer`}
                                                                                    >
                                                                                        {t('tools.toolhub.cancel', null, 'Cancel')}
                                                                                    </button>
                                                                                    <button
                                                                                        onClick={() => {
                                                                                            const nextNote = editingNoteText.trim();
                                                                                            updateAnnotation(ann.id, { note: nextNote });
                                                                                            setEditingNoteId(null);
                                                                                            showHubToast(nextNote ? t('tools.toolhub.toasts.noteUpdated', null, 'Note updated') : t('tools.toolhub.toasts.noteRemoved', null, 'Note removed'));
                                                                                        }}
                                                                                        className="px-3 py-1 rounded-lg bg-accent text-black text-[10px] font-bold cursor-pointer hover:opacity-90 shadow-sm"
                                                                                    >
                                                                                        {t('tools.toolhub.saveNote', null, 'Save Note')}
                                                                                    </button>
                                                                                </div>
                                                                            </div>
                                                                        ) : ann.note ? (
                                                                            <div 
                                                                                onClick={() => {
                                                                                    setEditingNoteId(ann.id);
                                                                                    setEditingNoteText(ann.note);
                                                                                }}
                                                                                className={`flex items-start gap-2 p-2.5 rounded-xl ${
                                                                                    isBright ? 'bg-amber-500/10 border-amber-500/30 text-amber-950 hover:border-amber-500/50' : 'bg-accent/[0.08] border-accent/25 text-[#f5ebd9] hover:border-accent/40'
                                                                                } border text-xs cursor-pointer transition group/note shadow-xs`}
                                                                                title={t('tools.toolhub.clickToEditNote', null, 'Click to edit note')}
                                                                            >
                                                                                <StickyNote size={12} className="text-accent flex-shrink-0 mt-0.5" />
                                                                                <span className="flex-1 leading-snug">{ann.note}</span>
                                                                            </div>
                                                                        ) : null}

                                                                        {/* Action Buttons Row */}
                                                                        <div className={`flex items-center justify-between pt-1 border-t ${isBright ? 'border-black/[0.06] text-zinc-400' : 'border-white/[0.06] text-white/40'} text-[10px]`}>
                                                                            <span>{new Date(ann.createdAt).toLocaleDateString(intlLocale || undefined)}</span>
                                                                            <div className="flex items-center gap-1.5">
                                                                                {!ann.note && !isEditing && (
                                                                                    <button
                                                                                        onClick={() => {
                                                                                            setEditingNoteId(ann.id);
                                                                                            setEditingNoteText('');
                                                                                        }}
                                                                                        className={`flex items-center gap-0.5 px-2 py-0.5 rounded-md ${
                                                                                            isBright ? 'hover:text-accent hover:bg-black/5 text-zinc-600' : 'hover:text-accent hover:bg-white/5 text-white/60'
                                                                                        } transition cursor-pointer`}
                                                                                        title={t('tools.toolhub.addNoteTitle', null, 'Add note')}
                                                                                    >
                                                                                        <StickyNote size={11} />
                                                                                        <span>{t('tools.toolhub.noteBtn', null, 'Note')}</span>
                                                                                    </button>
                                                                                )}
                                                                                <button
                                                                                    onClick={() => {
                                                                                        navigator.clipboard.writeText(ann.text);
                                                                                        showHubToast(t('tools.toolhub.toasts.copiedQuote', null, 'Copied quote'));
                                                                                    }}
                                                                                    className={`${isBright ? 'hover:text-zinc-900 hover:bg-black/5 text-zinc-500' : 'hover:text-white hover:bg-white/5 text-white/50'} p-1 rounded-md transition cursor-pointer`}
                                                                                    title={t('tools.toolhub.copyQuoteTitle', null, 'Copy quote')}
                                                                                >
                                                                                    <Copy size={11} />
                                                                                </button>
                                                                                <button
                                                                                    onClick={() => handleJumpToAnnotation(ann)}
                                                                                    className="bg-accent/15 hover:bg-accent/25 text-accent border border-accent/30 hover:border-accent/50 flex items-center gap-1 px-2.5 py-0.5 rounded-md transition-all cursor-pointer font-semibold text-[11px] shadow-xs active:scale-95"
                                                                                    title={t('tools.toolhub.jumpBtnTitle', null, 'Jump to note on page')}
                                                                                >
                                                                                    <ArrowUpRight size={11} />
                                                                                    <span>{t('tools.toolhub.jumpBtn', null, 'Jump')}</span>
                                                                                </button>
                                                                                <button
                                                                                    onClick={() => {
                                                                                        removeAnnotation(ann.id);
                                                                                        showHubToast(t('tools.toolhub.toasts.highlightRemoved', null, 'Highlight removed'));
                                                                                    }}
                                                                                    className={`p-1 rounded-md ${isBright ? 'hover:text-red-500 hover:bg-red-500/10 text-zinc-400' : 'hover:text-red-400 hover:bg-red-500/10 text-white/40'} transition cursor-pointer`}
                                                                                    title={t('tools.toolhub.deleteHighlightTitle', null, 'Delete highlight')}
                                                                                >
                                                                                    <Trash2 size={11} />
                                                                                </button>
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        });
                                    })()}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* CLIPBOARD TAB */}
                    <div className={`absolute inset-0 p-5 flex flex-col transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${rightPanelTab === 'clipboard' ? 'opacity-100 translate-x-0 z-10' : 'opacity-0 translate-x-4 pointer-events-none z-0'}`}>
                        <div className="flex items-center justify-between mb-3">
                            <span className={`text-[10px] font-bold uppercase tracking-wider ${isBright ? 'text-zinc-500' : 'text-white/40'}`}>{t('tools.toolhub.clipboardHeader', null, 'System Clipboard History')}</span>
                            <button 
                                onClick={syncSystemClipboard}
                                className={`flex items-center gap-1 text-[10px] font-bold text-accent opacity-80 hover:opacity-100 ${isBright ? 'hover:bg-accent/15' : 'hover:bg-accent-10'} px-2 py-1 rounded-lg transition`}
                                title={t('tools.toolhub.syncTitle', null, 'Sync system clipboard')}
                            >
                                <RefreshCw size={10} /> {t('tools.toolhub.syncBtn', null, 'Sync')}
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto hide-scroll flex flex-col gap-2 pr-0.5">
                            {clipboardHistory.length > 0 ? (
                                clipboardHistory.map((item, i) => (
                                    <div 
                                        key={item.id || i} 
                                        className={`p-3 ${
                                            isBright ? 'bg-white/80 border-black/[0.08] hover:bg-white hover:border-black/15 shadow-xs' : 'bg-white/5 border-white/5 hover:bg-white/10 hover:border-white/10'
                                        } border rounded-xl transition cursor-pointer group animate-pop-in relative`} 
                                        style={{ animationDelay: `${i * 0.04}s` }} 
                                        onClick={() => handleCopyClip(item.content)}
                                    >
                                        {item.type === 'color' ? (
                                            <div className="flex items-center gap-2 mb-1">
                                                <div className="w-4 h-4 rounded-md border border-black/10 shadow-sm" style={{ backgroundColor: item.content }}></div>
                                                <span className={`text-xs ${isBright ? 'text-zinc-900' : 'text-white/90'} font-mono font-semibold`}>{item.content}</span>
                                            </div>
                                        ) : (
                                            <p className={`text-xs ${isBright ? 'text-zinc-800' : 'text-white/80'} line-clamp-3 leading-relaxed break-words ${item.type === 'text' ? 'font-mono' : 'font-sans text-purple-600 underline'}`}>{item.content}</p>
                                        )}

                                        <div className="flex justify-between items-center mt-2.5">
                                            <span className={`text-[9px] font-mono ${isBright ? 'text-zinc-400' : 'text-white/30'}`}>{item.time}</span>
                                            <div className="flex items-center gap-2 opacity-60 group-hover:opacity-100 transition">
                                                <button 
                                                    onClick={(e) => handleDeleteClip(item.id, e)}
                                                    className={`p-1 ${isBright ? 'text-zinc-400 hover:text-red-500' : 'text-white/40 hover:text-red-400'} transition`}
                                                    title={t('tools.toolhub.deleteClipTitle', null, 'Delete clip')}
                                                >
                                                    <Trash2 size={12} />
                                                </button>
                                                <Copy size={12} className={`${isBright ? 'text-zinc-400' : 'text-white/40'} group-hover:text-accent transition`} />
                                            </div>
                                        </div>
                                    </div>
                                ))
                            ) : (
                                <div className="flex-1 flex flex-col items-center justify-center text-center p-6">
                                    <ClipboardList size={32} className={`${isBright ? 'text-zinc-300' : 'text-white/10'} mb-2`} />
                                    <p className={`text-xs ${isBright ? 'text-zinc-500' : 'text-white/40'} font-medium`}>{t('tools.toolhub.clipboardEmptyTitle', null, 'Clipboard history is empty')}</p>
                                    <p className={`text-[10px] ${isBright ? 'text-zinc-400' : 'text-white/20'} mt-1`}>{t('tools.toolhub.clipboardEmptyDesc', null, 'Copy text or URLs anywhere to see them here')}</p>
                                </div>
                            )}
                        </div>

                        {clipboardHistory.length > 0 && (
                            <button 
                                className="w-full mt-3 py-2 border border-red-500/20 text-red-500 bg-red-500/10 hover:bg-red-500/20 rounded-xl text-xs font-semibold transition cursor-pointer" 
                                onClick={handleClearAllClips}
                            >
                                {t('tools.toolhub.clearClipboard', null, 'Clear Clipboard History')}
                            </button>
                        )}
                    </div>

                    {/* QU-AI TAB */}
                    <div className={`absolute inset-0 p-5 pb-4 flex flex-col transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${rightPanelTab === 'ai' ? 'opacity-100 translate-x-0 z-10' : 'opacity-0 translate-x-4 pointer-events-none z-0'}`}>
                        {/* Header Bar: Status & Engine Launcher */}
                        {(() => {
                            const isStarting = status === 'loading' || status === 'starting' || status === 'downloading_engine';
                            const isDownloading = status === 'downloading';
                            const activePreset = MODEL_PRESETS.find(m => m.id === activeModelId) || MODEL_PRESETS[0];
                            const isCurrentModelDownloaded = (downloadedModels || []).some(m => m.filename === activePreset?.filename || m.path?.includes(activePreset?.filename));
                            const hasAnyModel = (downloadedModels || []).length > 0;

                            return (
                                <div className={`p-2.5 ${isBright ? 'bg-black/[0.03] border-black/[0.08]' : 'bg-black/40 border-white/10'} border rounded-2xl mb-3 flex flex-col gap-2`}>
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            <div className={`w-2 h-2 rounded-full ${
                                                isDownloading 
                                                    ? 'bg-cyan-400 animate-pulse shadow-[0_0_8px_rgba(34,211,238,0.8)]' 
                                                    : isStarting 
                                                        ? 'bg-amber-400 animate-pulse shadow-[0_0_8px_rgba(251,191,36,0.8)]' 
                                                        : isRunning 
                                                            ? 'bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.8)]' 
                                                            : (isBright ? 'bg-zinc-400' : 'bg-white/30')
                                            }`} />
                                            <div>
                                                <span className={`text-[11px] font-bold ${isBright ? 'text-zinc-900' : 'text-white'} block leading-none`}>
                                                    {activePresetName}
                                                </span>
                                                <span className={`text-[9px] font-mono ${isBright ? 'text-zinc-500' : 'text-white/40'}`}>
                                                    {isRunning 
                                                        ? t('tools.toolhub.aiStatusRunning', null, 'llama-server Active (Port 8080)')
                                                        : isDownloading 
                                                            ? t('tools.toolhub.aiStatusDownloading', { progress: downloadProgress || 0 }, `Downloading model (${downloadProgress || 0}%)...`)
                                                            : isStarting 
                                                                ? t('tools.toolhub.aiStatusStarting', null, 'Starting engine...')
                                                                : isCurrentModelDownloaded 
                                                                    ? t('tools.toolhub.aiStatusReady', null, 'Ready to Start')
                                                                    : hasAnyModel 
                                                                        ? t('tools.toolhub.aiStatusDownloaded', null, 'Downloaded')
                                                                        : t('tools.toolhub.aiStatusNotDownloaded', null, 'Model Not Downloaded')}
                                                </span>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-1.5">
                                            {isDownloading ? (
                                                <button
                                                    onClick={cancelDownload}
                                                    className="px-2.5 py-1 rounded-xl text-[10px] font-bold bg-red-500/20 text-red-400 hover:bg-red-500/30 border border-red-500/30 transition flex items-center gap-1 cursor-pointer"
                                                    title={t('tools.toolhub.cancelDownloadTitle', null, 'Cancel Download')}
                                                >
                                                    <X size={10} /> {t('tools.toolhub.cancel', null, 'Cancel')}
                                                </button>
                                            ) : (!isCurrentModelDownloaded && !hasAnyModel) ? (
                                                <button
                                                    onClick={() => downloadModel(activePreset)}
                                                    className="px-2.5 py-1 rounded-xl text-[10px] font-bold bg-accent text-black hover:scale-105 transition flex items-center gap-1 cursor-pointer shadow-xs"
                                                    title={t('tools.toolhub.downloadModelTitle', { name: activePreset.name, size: formatModelSize(activePreset.size) }, `Download ${activePreset.name} (${activePreset.size})`)}
                                                >
                                                    <Download size={10} /> {t('tools.toolhub.downloadBtn', null, 'Download')}
                                                </button>
                                            ) : (
                                                <button
                                                    onClick={toggleEngine}
                                                    disabled={isStarting}
                                                    className={`px-2.5 py-1 rounded-xl text-[10px] font-bold transition flex items-center gap-1 cursor-pointer ${
                                                        isStarting
                                                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30 cursor-wait'
                                                            : isRunning 
                                                                ? 'bg-red-500/20 text-red-500 border border-red-500/30 hover:bg-red-500/30' 
                                                                : 'bg-accent text-black hover:scale-105'
                                                    }`}
                                                >
                                                    {isStarting ? (
                                                        <> <Loader2 size={10} className="animate-spin" /> {t('tools.toolhub.startingBtn', null, 'Starting...')} </>
                                                    ) : isRunning ? (
                                                        <> <Square size={10} fill="currentColor" /> {t('tools.toolhub.stopBtn', null, 'Stop')} </>
                                                    ) : (
                                                        <> <Play size={10} fill="currentColor" /> {t('tools.toolhub.startBtn', null, 'Start')} </>
                                                    )}
                                                </button>
                                            )}

                                            {isRunning && status !== 'loading' && (
                                                <button
                                                    onClick={() => {
                                                        const tabStore = useTabStore.getState();
                                                        const activeTabId = tabStore.activeTabId;
                                                        if (activeTabId) {
                                                            tabStore.handleNavigate(activeTabId, 'qbrowse://ai');
                                                        } else {
                                                            tabStore.handleNewTab('qbrowse://ai');
                                                        }
                                                        setIsRightPanelOpen(false);
                                                    }}
                                                    className={`p-1.5 ${isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] text-zinc-600 hover:text-zinc-950' : 'bg-white/5 hover:bg-white/10 text-white/60 hover:text-white'} rounded-xl transition cursor-pointer`}
                                                    title={t('tools.toolhub.openWebUiTitle', null, 'Open llama.cpp Web UI')}
                                                >
                                                    <Globe size={12} />
                                                </button>
                                            )}
                                            <button
                                                onClick={() => {
                                                    setSettingsTab('ai');
                                                    openModal('settings');
                                                }}
                                                className={`p-1.5 ${isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] text-zinc-600 hover:text-zinc-950' : 'bg-white/5 hover:bg-white/10 text-white/60 hover:text-white'} rounded-xl transition cursor-pointer`}
                                                title={t('tools.toolhub.aiConsoleSettingsTitle', null, 'llama.cpp Console & Advanced Settings')}
                                            >
                                                <Sliders size={12} />
                                            </button>
                                        </div>
                                    </div>

                                    {/* Live Download Progress Bar in Header */}
                                    {isDownloading && (
                                        <div className="space-y-1 pt-1.5 border-t border-white/5">
                                            <div className="flex justify-between text-[10px] font-mono text-accent">
                                                <span className="truncate">
                                                    {downloadDetail?.filename
                                                        ? t('tools.toolhub.downloadingFile', { filename: downloadDetail.filename }, `Downloading ${downloadDetail.filename}`)
                                                        : t('tools.toolhub.downloadingWeights', null, 'Downloading weights...')}
                                                </span>
                                                <span className="font-bold flex-shrink-0 ml-2">
                                                    {downloadDetail?.downloadedBytes 
                                                        ? `${(downloadDetail.downloadedBytes / 1024 / 1024).toFixed(0)}MB / ${(downloadDetail.totalBytes / 1024 / 1024).toFixed(0)}MB (${downloadProgress}%)` 
                                                        : `${downloadProgress || 0}%`}
                                                </span>
                                            </div>
                                            <div className={`w-full h-1.5 rounded-full overflow-hidden ${isBright ? 'bg-black/10' : 'bg-white/10'}`}>
                                                <div 
                                                    className="h-full bg-accent rounded-full transition-all duration-300" 
                                                    style={{ width: `${downloadProgress || 0}%` }} 
                                                />
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })()}

                        {/* Chat Messages */}
                        <div className="flex-1 overflow-y-auto hide-scroll flex flex-col gap-3.5 pr-1 animate-pop-in">
                            {/* Missing Model Banner in Chat Area */}
                            {(() => {
                                const activePreset = MODEL_PRESETS.find(m => m.id === activeModelId) || MODEL_PRESETS[0];
                                const hasAnyModel = (downloadedModels || []).length > 0;
                                const isDownloading = status === 'downloading';

                                if (!hasAnyModel && !isDownloading) {
                                    return (
                                        <div className={`p-3.5 rounded-2xl border ${
                                            isBright 
                                                ? 'bg-accent/15 border-accent/40 text-zinc-900' 
                                                : 'bg-accent/10 border-accent/30 text-white'
                                        } flex flex-col gap-2.5 shadow-xs mb-1`}>
                                            <div className="flex items-start gap-2.5">
                                                <div className="w-8 h-8 rounded-xl bg-accent/20 border border-accent/40 flex items-center justify-center flex-shrink-0 text-accent">
                                                    <Download size={15} />
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <h4 className="text-xs font-bold leading-tight flex items-center gap-1.5">
                                                        {t('tools.toolhub.noModelTitle', null, 'No AI Model Downloaded')}
                                                        <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-md bg-accent/20 text-accent font-semibold">{t('tools.toolhub.offlineBadge', null, 'Offline')}</span>
                                                    </h4>
                                                    <p className={`text-[11px] leading-relaxed mt-1 ${isBright ? 'text-zinc-600' : 'text-white/70'}`}>
                                                        {t('tools.toolhub.noModelDesc', { name: activePreset.name }, `Download ${activePreset.name} to run fast, private local AI for web summarization, coding, and chat.`)}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-2 pt-1 border-t border-accent/20">
                                                <button
                                                    onClick={() => downloadModel(activePreset)}
                                                    className="flex-1 py-1.5 px-3 bg-accent text-black font-bold text-xs rounded-xl shadow-xs hover:scale-[1.02] active:scale-95 transition flex items-center justify-center gap-1.5 cursor-pointer"
                                                >
                                                    <Download size={13} />
                                                    <span>{t('tools.toolhub.downloadModelSize', { size: activePreset.size.split('+')[0].trim() }, `Download Model (${activePreset.size.split('+')[0].trim()})`)}</span>
                                                </button>
                                                <button
                                                    onClick={() => {
                                                        setSettingsTab('ai');
                                                        openModal('settings');
                                                    }}
                                                    className={`py-1.5 px-3 rounded-xl text-xs font-semibold border ${
                                                        isBright ? 'bg-black/5 hover:bg-black/10 border-black/10 text-zinc-800' : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/80'
                                                    } transition cursor-pointer`}
                                                >
                                                    {t('tools.toolhub.settingsBtn', null, 'Settings')}
                                                </button>
                                            </div>
                                        </div>
                                    );
                                }
                                return null;
                            })()}
                            {(() => {
                                const visibleMessages = chatHistory.filter((msg, i, arr) => {
                                    if (msg.role === 'tool') return false;
                                    if (msg.role === 'ai' && msg.tool_calls) {
                                        // Hide this intermediate message if a final AI answer has started streaming
                                        const hasFinalAnswer = arr.slice(i + 1).some(m => m.role === 'ai');
                                        if (hasFinalAnswer) return false;
                                    }
                                    return true;
                                });

                                const hasActiveAiPlaceholder = visibleMessages.length > 0 && visibleMessages[visibleMessages.length - 1].role === 'ai';

                                return (
                                    <>
                                        {visibleMessages.map((msg, i) => {
                                            const isLatestAi = msg.role === 'ai' && i === visibleMessages.length - 1;
                                            const isWaitingContent = msg.role === 'ai' && (!msg.content || !msg.content.trim());

                                            return (
                                                <div key={i} className={`flex items-start gap-2.5 w-full ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
                                                    {msg.role === 'ai' && (
                                                        <div className="w-6 h-6 rounded-md bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center flex-shrink-0 mt-0.5 shadow-xs">
                                                            <Cpu size={12} />
                                                        </div>
                                                    )}

                                                    <div 
                                                        onContextMenu={(e) => {
                                                            e.preventDefault();
                                                            e.stopPropagation();
                                                            useUIStore.getState().setToolHubContextMenu({
                                                                x: e.clientX,
                                                                y: e.clientY,
                                                                type: 'ai-chat',
                                                                item: msg
                                                            });
                                                        }}
                                                        className={`p-3 rounded-xl text-xs leading-relaxed max-w-[85%] border cursor-context-menu ${
                                                            msg.role === 'user' 
                                                                ? (isBright ? 'bg-accent/20 border-accent/40 text-zinc-950 font-medium rounded-tr-sm' : 'bg-accent/15 border-accent/25 text-white rounded-tr-sm') 
                                                                : (isBright ? 'bg-black/[0.03] border-black/[0.08] text-zinc-900 rounded-tl-sm shadow-xs' : 'bg-white/[0.025] border-white/[0.05] text-zinc-200 rounded-tl-sm')
                                                        }`}
                                                    >
                                                        {/* Attachments rendering */}
                                                        {msg.attachments && msg.attachments.length > 0 && (
                                                            <div className={`flex gap-1.5 flex-wrap mb-2 pb-2 border-b ${isBright ? 'border-black/10' : 'border-white/10'}`}>
                                                                {msg.attachments.map((file, fIndex) => (
                                                                    <div key={fIndex} className={`flex items-center gap-1 px-2 py-0.5 ${isBright ? 'bg-black/5 border-black/10 text-zinc-800' : 'bg-black/40 border-white/10 text-white/80'} border rounded-lg text-[10px]`}>
                                                                        {file.type === 'image' ? <ImageIcon size={10} className="text-accent" /> : <FileText size={10} className="text-purple-500" />}
                                                                        <span className="truncate max-w-[100px]">{file.name}</span>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        )}
                                                        {msg.role === 'ai' ? (
                                                            isWaitingContent ? (
                                                                <div className="flex items-center gap-1.5 py-1 px-1">
                                                                    <div className="w-1.5 h-1.5 bg-purple-500 rounded-full animate-bounce"></div>
                                                                    <div className="w-1.5 h-1.5 bg-purple-500 rounded-full animate-bounce" style={{ animationDelay: '0.15s' }}></div>
                                                                    <div className="w-1.5 h-1.5 bg-purple-500 rounded-full animate-bounce" style={{ animationDelay: '0.3s' }}></div>
                                                                </div>
                                                            ) : (
                                                                <div className={`markdown-prose prose ${isBright ? 'prose-neutral text-zinc-900 prose-pre:bg-black/5 prose-pre:border-black/10 prose-pre:text-zinc-900' : 'prose-invert prose-pre:bg-black/50 prose-pre:border-white/10'} max-w-none text-xs leading-relaxed prose-p:my-1 prose-pre:p-2 prose-pre:rounded-lg prose-pre:border`}>
                                                                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                                                                    {isGenerating && isLatestAi && (
                                                                        <span className="inline-block w-1.5 h-3 ml-0.5 bg-purple-500 animate-pulse align-middle" />
                                                                    )}
                                                                </div>
                                                            )
                                                        ) : (
                                                            <p className="whitespace-pre-wrap">{msg.content || "..."}</p>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}

                                        {isGenerating && !hasActiveAiPlaceholder && (
                                            <div className="flex items-start gap-2.5 w-full">
                                                <div className="w-6 h-6 rounded-md bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center flex-shrink-0 mt-0.5 shadow-xs">
                                                    <Cpu size={12} />
                                                </div>
                                                <div className={`${isBright ? 'bg-black/[0.03] border-black/10 text-zinc-800' : 'bg-white/[0.03] border-white/8 text-zinc-300'} border p-2.5 px-3 rounded-xl rounded-tl-sm text-xs flex items-center gap-1.5`}>
                                                    <div className="w-1.5 h-1.5 bg-purple-500 rounded-full animate-bounce"></div>
                                                    <div className="w-1.5 h-1.5 bg-purple-500 rounded-full animate-bounce" style={{ animationDelay: '0.15s' }}></div>
                                                    <div className="w-1.5 h-1.5 bg-purple-500 rounded-full animate-bounce" style={{ animationDelay: '0.3s' }}></div>
                                                </div>
                                            </div>
                                        )}
                                    </>
                                );
                            })()}
                            <div ref={chatEndRef} />
                        </div>

                        {/* Input Box & Attachment Tray */}
                        <div
                            onPaste={handlePaste}
                            onDragOver={(e) => {
                                if (e.dataTransfer?.types?.includes('Files')) {
                                    e.preventDefault();
                                }
                            }}
                            onDrop={handleComposerDrop}
                            className={`mt-3 flex flex-col gap-2 pt-2 border-t ${isBright ? 'border-black/[0.08]' : 'border-white/10'}`}
                        >
                            {/* Attached Files Tray */}
                            {attachedFiles.length > 0 && (
                                <div className="flex gap-1.5 flex-wrap">
                                    {attachedFiles.map((file, index) => (
                                        <div
                                            key={index}
                                            className={`flex items-center gap-1.5 ${
                                                (file.isImage || file.type === 'image') && file.dataUrl
                                                    ? 'p-1 pr-2'
                                                    : 'px-2.5 py-1'
                                            } bg-accent/15 border border-accent/30 rounded-xl text-[10px] text-accent font-semibold animate-pop-in`}
                                        >
                                            {(file.isImage || file.type === 'image') && file.dataUrl ? (
                                                <img
                                                    src={file.dataUrl}
                                                    alt={file.name}
                                                    className="w-7 h-7 rounded-lg object-cover border border-white/15 flex-shrink-0"
                                                />
                                            ) : file.type === 'image' ? (
                                                <ImageIcon size={11} />
                                            ) : (
                                                <FileText size={11} />
                                            )}
                                            <span className="truncate max-w-[120px]">{file.name}</span>
                                            <button
                                                type="button"
                                                onClick={() => removeAttachment(index)}
                                                className={`${isBright ? 'text-zinc-500 hover:text-zinc-900' : 'text-white/40 hover:text-white'} ml-0.5 cursor-pointer`}
                                            >
                                                <X size={10} />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                    <button
                                        onClick={() => setAiContextEnabled(!aiContextEnabled)}
                                        className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full border text-[10px] font-medium tracking-wide transition-all cursor-pointer flex-1 min-w-0 truncate ${
                                            aiContextEnabled 
                                                ? (isBright ? 'bg-accent/25 border-accent text-zinc-950 font-bold shadow-xs' : 'bg-accent/15 border-accent/50 text-accent shadow-[0_0_14px_var(--accent-20)] font-semibold hover:bg-accent/25 hover:border-accent/70') 
                                                : (isBright ? 'bg-black/[0.03] border-black/10 text-zinc-600 hover:text-zinc-950 hover:border-accent/40' : 'bg-white/[0.03] border-white/[0.08] text-white/50 hover:text-white/80 hover:border-accent/40 hover:bg-white/[0.06]')
                                        }`}
                                    >
                                        <Globe size={11} className="flex-shrink-0" />
                                        <span className="truncate">{t('tools.toolhub.contextBtn', null, 'Context')}</span>
                                    </button>

                                    <button
                                        onClick={() => setWebSearchEnabled(!webSearchEnabled)}
                                        className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full border text-[10px] font-medium tracking-wide transition-all cursor-pointer flex-1 min-w-0 truncate ${
                                            webSearchEnabled 
                                                ? (isBright ? 'bg-blue-500/20 border-blue-500/50 text-blue-700 font-bold shadow-xs' : 'bg-blue-500/15 border-blue-500/40 text-blue-400 shadow-[0_0_14px_rgba(59,130,246,0.25)] font-semibold hover:bg-blue-500/25 hover:border-blue-500/60') 
                                                : (isBright ? 'bg-black/[0.03] border-black/10 text-zinc-600 hover:text-zinc-950 hover:border-blue-500/40' : 'bg-white/[0.03] border-white/[0.08] text-white/50 hover:text-white/80 hover:border-blue-500/40 hover:bg-white/[0.06]')
                                        }`}
                                    >
                                        <Search size={11} className="flex-shrink-0" />
                                        <span className="truncate">{t('tools.toolhub.searchBtn', null, 'Search')}</span>
                                    </button>

                                    <button
                                        onClick={() => setTtsEnabled(!ttsEnabled)}
                                        className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full border text-[10px] font-medium tracking-wide transition-all cursor-pointer flex-1 min-w-0 truncate ${
                                            ttsEnabled 
                                                ? (isBright ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-700 font-bold shadow-xs' : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400 shadow-[0_0_14px_rgba(74,222,128,0.25)] font-semibold hover:bg-emerald-500/25 hover:border-emerald-500/60') 
                                                : (isBright ? 'bg-black/[0.03] border-black/10 text-zinc-600 hover:text-zinc-950 hover:border-emerald-500/40' : 'bg-white/[0.03] border-white/[0.08] text-white/50 hover:text-white/80 hover:border-emerald-500/40 hover:bg-white/[0.06]')
                                        }`}
                                    >
                                        <Volume2 size={11} className="flex-shrink-0" />
                                        <span className="truncate">{t('tools.toolhub.voiceBtn', null, 'Voice')}</span>
                                    </button>
                                </div>

                                <button
                                    onClick={handleSummarizePage}
                                    className={`px-3 py-1.5 rounded-full ${
                                        isBright ? 'bg-black/[0.04] hover:bg-black/[0.08] border-black/10 text-zinc-700 hover:text-zinc-950' : 'bg-white/[0.03] hover:bg-white/[0.08] border-white/[0.08] hover:border-white/20 text-white/70 hover:text-white'
                                    } border text-[10px] font-medium tracking-wide transition cursor-pointer flex-shrink-0 flex items-center gap-1.5`}
                                >
                                    <FileText size={11} className="opacity-70" />
                                    <span>{t('tools.toolhub.summarizeBtn', null, 'Summarize')}</span>
                                </button>
                            </div>

                            {/* Hidden Native File Input */}
                            <input
                                type="file"
                                ref={fileInputRef}
                                onChange={handleFileUpload}
                                multiple
                                className="hidden"
                                accept="image/*,.txt,.pdf,.js,.py,.json,.csv,.md"
                            />

                            <div className={`flex items-center gap-2 ${
                                isBright ? 'bg-black/[0.03] border-black/10 focus-within:border-accent' : 'bg-black/40 border-white/10 focus-within:border-accent-30'
                            } border rounded-2xl p-1.5 pr-2 transition-colors`}>
                                <button
                                    onClick={() => fileInputRef.current?.click()}
                                    className={`p-1.5 ${isBright ? 'text-zinc-400 hover:text-zinc-900 hover:bg-black/5' : 'text-white/40 hover:text-white hover:bg-white/10'} rounded-xl transition cursor-pointer`}
                                    title={t('tools.toolhub.attachTitle', null, 'Attach File or Image')}
                                >
                                    <Paperclip size={14} />
                                </button>

                                <input
                                    type="text"
                                    value={chatInput}
                                    onChange={e => setChatInput(e.target.value)}
                                    onKeyDown={e => e.key === 'Enter' && handleSend()}
                                    onPaste={handlePaste}
                                    placeholder={t('tools.toolhub.chatPlaceholder', null, 'Ask local Gemma 4 AI or drop files...')}
                                    className={`flex-1 bg-transparent px-2 text-xs ${isBright ? 'text-zinc-900 placeholder-zinc-400' : 'text-white placeholder-white/30'} outline-none`}
                                />

                                <button
                                    onClick={handleMicToggle}
                                    disabled={isTranscribing}
                                    className={`p-1.5 rounded-xl transition cursor-pointer flex items-center justify-center ${
                                        isRecording ? 'text-red-400 bg-red-500/20 animate-pulse' : (isBright ? 'text-zinc-400 hover:text-zinc-900 hover:bg-black/5' : 'text-white/40 hover:text-white hover:bg-white/10')
                                    }`}
                                    title={t('tools.toolhub.voiceInputTitle', null, 'Voice Input (Whisper)')}
                                >
                                    {isTranscribing ? <Loader2 size={14} className="animate-spin" /> : <Mic size={14} />}
                                </button>

                                {isGenerating ? (
                                    <button 
                                        onClick={stopChatMessage} 
                                        className="w-7 h-7 rounded-xl bg-red-500/20 text-red-400 flex items-center justify-center transition cursor-pointer hover:bg-red-500/30"
                                    >
                                        <Square size={12} fill="currentColor" />
                                    </button>
                                ) : (
                                    <button 
                                        onClick={handleSend} 
                                        disabled={(!chatInput.trim() && attachedFiles.length === 0)} 
                                        className="w-7 h-7 rounded-xl bg-accent text-black flex items-center justify-center disabled:opacity-40 transition cursor-pointer hover:scale-105"
                                    >
                                        <Send size={12} />
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* DOWNLOADS TAB */}
                    <div className={`absolute inset-0 p-5 overflow-y-auto hide-scroll transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${rightPanelTab === 'downloads' ? 'opacity-100 translate-x-0 z-10' : 'opacity-0 translate-x-4 pointer-events-none z-0'}`}>
                        <div className="mb-3">
                            <SlidingPillSwitcher
                                options={[
                                    { id: 'files', label: t('tools.toolhub.filesTab', null, 'Files'), icon: Download, badge: downloads.length || null },
                                    { id: 'torrents', label: t('tools.toolhub.torrentsTab', null, 'Torrents'), icon: Magnet, badge: torrents.length || null }
                                ]}
                                value={downloadsSubTab}
                                onChange={setDownloadsSubTab}
                                isBright={isBright}
                                size="sm"
                            />
                        </div>

                        {downloadsSubTab === 'torrents' ? (() => {
                            const fmtSpeed = (bps) => !bps || bps <= 0 ? '0 B/s' : (bps < 1048576 ? `${(bps / 1024).toFixed(0)} KB/s` : `${(bps / 1048576).toFixed(1)} MB/s`);
                            const fmtEta = (sec) => {
                                if (sec == null || !Number.isFinite(sec)) return null;
                                if (sec < 60) return `${sec}s`;
                                if (sec < 3600) return `${Math.floor(sec / 60)}m ${sec % 60}s`;
                                return `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m`;
                            };
                            const totalDownBps = torrents.reduce((acc, item) => acc + (Number(item?.download_speed_bps) || 0), 0);
                            const totalUpBps = torrents.reduce((acc, item) => acc + (Number(item?.upload_speed_bps) || 0), 0);
                            const filteredTorrents = torrents.filter((tor) => {
                                if (!tor) return false;
                                if (torrentFilter === 'active') return !tor.paused && !tor.finished;
                                if (torrentFilter === 'seeding') return !tor.paused && tor.finished;
                                if (torrentFilter === 'paused') return tor.paused;
                                return true;
                            });

                            return (
                            <div className="flex flex-col gap-2.5">
                                <form
                                    onSubmit={async (e) => {
                                        e.preventDefault();
                                        const val = magnetInput.trim();
                                        if (!val || isAddingTorrent) return;
                                        if (useUIStore.getState().settings?.torrentAskOptionsOnAdd) {
                                            useTorrentStore.getState().setPendingPrompt({ type: 'magnet', uri: val });
                                            setMagnetInput('');
                                            return;
                                        }
                                        const res = await useTorrentStore.getState().addMagnet(val);
                                        if (res?.ok) setMagnetInput('');
                                    }}
                                    className="flex items-center gap-1.5"
                                >
                                    <div className={`flex-1 min-w-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border ${
                                        isBright ? 'bg-white/80 border-black/[0.08]' : 'bg-white/[0.04] border-white/[0.08]'
                                    }`}>
                                        <Magnet size={12} className="text-accent shrink-0" />
                                        <input
                                            type="text"
                                            value={magnetInput}
                                            onChange={(e) => setMagnetInput(e.target.value)}
                                            placeholder={t('tools.toolhub.magnetPlaceholder', null, 'Paste magnet:? link...')}
                                            className={`flex-1 min-w-0 bg-transparent text-xs outline-none ${
                                                isBright ? 'text-zinc-900 placeholder:text-zinc-400' : 'text-white placeholder:text-white/35'
                                            }`}
                                        />
                                    </div>
                                    <button
                                        type="submit"
                                        disabled={!magnetInput.trim() || isAddingTorrent}
                                        className="p-2 rounded-xl bg-accent text-black hover:brightness-110 transition disabled:opacity-40 cursor-pointer shrink-0"
                                        title={t('tools.toolhub.addMagnet', null, 'Add Magnet Link')}
                                    >
                                        {isAddingTorrent ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (magnetInput.trim()) {
                                                useTorrentStore.getState().setPendingPrompt({ type: 'magnet', uri: magnetInput.trim() });
                                                setMagnetInput('');
                                            } else {
                                                setAddOptionsDraft((prev) => ({
                                                    ...prev,
                                                    type: 'magnet',
                                                    uri: '',
                                                    filePath: '',
                                                    preview: null,
                                                    selectedFiles: null,
                                                    inspecting: false
                                                }));
                                                setAddOptionsOpen((v) => !v);
                                            }
                                        }}
                                        className={`p-2 rounded-xl border transition cursor-pointer shrink-0 ${
                                            addOptionsOpen
                                                ? 'bg-accent/20 border-accent/40 text-accent'
                                                : (isBright ? 'bg-black/[0.04] border-black/[0.08] text-zinc-700 hover:bg-black/[0.08]' : 'bg-white/[0.05] border-white/[0.08] text-white/80 hover:bg-white/10')
                                        }`}
                                        title={t('tools.toolhub.addTorrentOptions', null, 'Add with Advanced Options')}
                                    >
                                        <Sliders size={13} />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => useTorrentStore.getState().pickAndAddTorrentFile()}
                                        disabled={isAddingTorrent}
                                        className={`p-2 rounded-xl border transition cursor-pointer shrink-0 ${
                                            isBright ? 'bg-black/[0.04] border-black/[0.08] text-zinc-700 hover:bg-black/[0.08]' : 'bg-white/[0.05] border-white/[0.08] text-white/80 hover:bg-white/10'
                                        }`}
                                        title={t('tools.toolhub.openTorrentFile', null, 'Open .torrent File')}
                                    >
                                        <FilePlus size={13} />
                                    </button>
                                </form>

                                {/* Global Torrent Toolbar */}
                                <div className={`flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-[10px] ${
                                    isBright ? 'bg-black/[0.025] border-black/[0.06] text-zinc-600' : 'bg-white/[0.03] border-white/[0.06] text-white/65'
                                }`}>
                                    <div className="flex items-center gap-2 font-mono">
                                        <span className="flex items-center gap-0.5 text-accent"><ArrowDown size={10} />{fmtSpeed(totalDownBps)}</span>
                                        <span className="flex items-center gap-0.5"><ArrowUp size={10} />{fmtSpeed(totalUpBps)}</span>
                                        {sessionStats?.announcePort ? (
                                            <span className="opacity-70">:{sessionStats.announcePort}</span>
                                        ) : null}
                                    </div>
                                    <div className="flex items-center gap-1">
                                        {torrents.length > 0 && (
                                            <>
                                                <button
                                                    type="button"
                                                    onClick={() => useTorrentStore.getState().resumeAllTorrents()}
                                                    className={`px-1.5 py-0.5 rounded-md transition cursor-pointer ${isBright ? 'hover:bg-black/[0.06]' : 'hover:bg-white/10'}`}
                                                    title="Resume All"
                                                >
                                                    <Play size={10} />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => useTorrentStore.getState().pauseAllTorrents()}
                                                    className={`px-1.5 py-0.5 rounded-md transition cursor-pointer ${isBright ? 'hover:bg-black/[0.06]' : 'hover:bg-white/10'}`}
                                                    title="Pause All"
                                                >
                                                    <Pause size={10} />
                                                </button>
                                            </>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setSettingsTab('downloads');
                                                openModal('settings');
                                            }}
                                            className={`px-1.5 py-0.5 rounded-md transition cursor-pointer flex items-center gap-1 ${isBright ? 'hover:bg-black/[0.06] text-zinc-700' : 'hover:bg-white/10 text-white/80'}`}
                                            title="Torrent Settings"
                                        >
                                            <Sliders size={10} />
                                            <span>Settings</span>
                                        </button>
                                    </div>
                                </div>

                                {/* Filter Pills */}
                                {torrents.length > 0 && (
                                    <div className="flex items-center gap-1">
                                        {[
                                            { id: 'all', label: `All (${torrents.length})` },
                                            { id: 'active', label: 'Downloading' },
                                            { id: 'seeding', label: 'Seeding' },
                                            { id: 'paused', label: 'Paused' }
                                        ].map((f) => (
                                            <button
                                                key={f.id}
                                                type="button"
                                                onClick={() => setTorrentFilter(f.id)}
                                                className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold transition cursor-pointer ${
                                                    torrentFilter === f.id
                                                        ? 'bg-accent text-zinc-950'
                                                        : (isBright ? 'bg-black/[0.04] text-zinc-600 hover:bg-black/[0.08]' : 'bg-white/[0.04] text-white/55 hover:bg-white/[0.08]')
                                                }`}
                                            >
                                                {f.label}
                                            </button>
                                        ))}
                                    </div>
                                )}

                                {/* Advanced Add Torrent Options Drawer */}
                                {addOptionsOpen && (
                                    <div className={`p-3 rounded-xl border space-y-2.5 animate-pop-in ${
                                        isBright ? 'bg-white/90 border-black/[0.10] text-zinc-900' : 'bg-white/[0.06] border-white/[0.12] text-white'
                                    }`}>
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-xs font-bold flex items-center gap-1.5">
                                                <Sliders size={12} className="text-accent" />
                                                {addOptionsDraft.preview?.name || 'Add Torrent Options'}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setAddOptionsOpen(false);
                                                    useTorrentStore.getState().clearPendingPrompt();
                                                }}
                                                className="p-0.5 opacity-60 hover:opacity-100 cursor-pointer"
                                            >
                                                <X size={13} />
                                            </button>
                                        </div>

                                        {addOptionsDraft.type === 'magnet' ? (
                                            <div className="flex items-center gap-1.5">
                                                <input
                                                    type="text"
                                                    value={addOptionsDraft.uri}
                                                    onChange={(e) => setAddOptionsDraft((p) => ({ ...p, uri: e.target.value }))}
                                                    placeholder="magnet:?xt=urn:btih:..."
                                                    className={`flex-1 h-8 px-2.5 rounded-lg text-[11px] font-mono border outline-none ${
                                                        isBright ? 'bg-white border-black/10' : 'bg-black/30 border-white/10'
                                                    }`}
                                                />
                                                <button
                                                    type="button"
                                                    disabled={!addOptionsDraft.uri.trim() || addOptionsDraft.inspecting}
                                                    onClick={async () => {
                                                        setAddOptionsDraft((p) => ({ ...p, inspecting: true }));
                                                        try {
                                                            const preview = await useTorrentStore.getState().inspectMagnet(addOptionsDraft.uri);
                                                            const allIdx = Array.isArray(preview?.files) ? preview.files.map((f) => f.index) : null;
                                                            setAddOptionsDraft((p) => ({
                                                                ...p,
                                                                inspecting: false,
                                                                preview,
                                                                outputDir: p.outputDir || preview?.output_folder || '',
                                                                selectedFiles: allIdx
                                                            }));
                                                        } catch (_) {
                                                            setAddOptionsDraft((p) => ({ ...p, inspecting: false }));
                                                            showHubToast('Failed to inspect magnet metadata');
                                                        }
                                                    }}
                                                    className={`px-2 py-1.5 rounded-lg text-[10px] font-semibold border cursor-pointer shrink-0 ${
                                                        isBright ? 'bg-black/[0.04] border-black/10' : 'bg-white/[0.06] border-white/10'
                                                    }`}
                                                >
                                                    {addOptionsDraft.inspecting ? 'Fetching...' : 'Fetch Files'}
                                                </button>
                                            </div>
                                        ) : (
                                            <div className="text-[10px] font-mono opacity-75 truncate" title={addOptionsDraft.filePath}>
                                                {addOptionsDraft.filePath}
                                            </div>
                                        )}

                                        <div className="flex items-center gap-1.5">
                                            <input
                                                type="text"
                                                value={addOptionsDraft.outputDir}
                                                onChange={(e) => setAddOptionsDraft((p) => ({ ...p, outputDir: e.target.value }))}
                                                placeholder="Default torrent download folder"
                                                className={`flex-1 h-8 px-2.5 rounded-lg text-[11px] font-mono border outline-none ${
                                                    isBright ? 'bg-white border-black/10' : 'bg-black/30 border-white/10'
                                                }`}
                                            />
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    const folder = await window.electronAPI?.selectFolder?.();
                                                    if (folder) setAddOptionsDraft((p) => ({ ...p, outputDir: folder }));
                                                }}
                                                className={`px-2 py-1.5 rounded-lg text-[10px] font-semibold border cursor-pointer shrink-0 ${
                                                    isBright ? 'bg-black/[0.04] border-black/10' : 'bg-white/[0.06] border-white/10'
                                                }`}
                                            >
                                                Folder
                                            </button>
                                        </div>

                                        <div className="grid grid-cols-3 gap-1.5">
                                            <div>
                                                <label className="text-[9px] opacity-60 block mb-0.5">DL Cap (KB/s)</label>
                                                <input
                                                    type="number"
                                                    min={0}
                                                    value={addOptionsDraft.dlLimitKbps}
                                                    onChange={(e) => setAddOptionsDraft((p) => ({ ...p, dlLimitKbps: Math.max(0, parseInt(e.target.value, 10) || 0) }))}
                                                    className={`w-full h-7 px-2 rounded-lg text-[11px] font-mono border outline-none ${
                                                        isBright ? 'bg-white border-black/10' : 'bg-black/30 border-white/10'
                                                    }`}
                                                />
                                            </div>
                                            <div>
                                                <label className="text-[9px] opacity-60 block mb-0.5">UL Cap (KB/s)</label>
                                                <input
                                                    type="number"
                                                    min={0}
                                                    value={addOptionsDraft.ulLimitKbps}
                                                    onChange={(e) => setAddOptionsDraft((p) => ({ ...p, ulLimitKbps: Math.max(0, parseInt(e.target.value, 10) || 0) }))}
                                                    className={`w-full h-7 px-2 rounded-lg text-[11px] font-mono border outline-none ${
                                                        isBright ? 'bg-white border-black/10' : 'bg-black/30 border-white/10'
                                                    }`}
                                                />
                                            </div>
                                            <div>
                                                <label className="text-[9px] opacity-60 block mb-0.5">Max Peers</label>
                                                <input
                                                    type="number"
                                                    min={0}
                                                    max={2048}
                                                    value={addOptionsDraft.peerLimit}
                                                    onChange={(e) => setAddOptionsDraft((p) => ({ ...p, peerLimit: Math.max(0, parseInt(e.target.value, 10) || 0) }))}
                                                    className={`w-full h-7 px-2 rounded-lg text-[11px] font-mono border outline-none ${
                                                        isBright ? 'bg-white border-black/10' : 'bg-black/30 border-white/10'
                                                    }`}
                                                />
                                            </div>
                                        </div>

                                        <div className="flex items-center justify-between gap-2 text-[11px]">
                                            <label className="flex items-center gap-1.5 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={addOptionsDraft.paused}
                                                    onChange={(e) => setAddOptionsDraft((p) => ({ ...p, paused: e.target.checked }))}
                                                    className="accent-[var(--accent)]"
                                                />
                                                <span>Start paused</span>
                                            </label>
                                            <label className="flex items-center gap-1.5 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={addOptionsDraft.disableTrackers}
                                                    onChange={(e) => setAddOptionsDraft((p) => ({ ...p, disableTrackers: e.target.checked }))}
                                                    className="accent-[var(--accent)]"
                                                />
                                                <span>Disable trackers</span>
                                            </label>
                                        </div>

                                        <textarea
                                            rows={2}
                                            placeholder="Extra tracker URLs (one per line, optional)"
                                            value={addOptionsDraft.trackersText}
                                            onChange={(e) => setAddOptionsDraft((p) => ({ ...p, trackersText: e.target.value }))}
                                            className={`w-full p-2 rounded-lg text-[10px] font-mono border outline-none resize-none ${
                                                isBright ? 'bg-white border-black/10' : 'bg-black/30 border-white/10'
                                            }`}
                                        />

                                        {Array.isArray(addOptionsDraft.preview?.files) && addOptionsDraft.preview.files.length > 0 && (
                                            <div className="space-y-1">
                                                <div className="flex items-center justify-between text-[10px] opacity-75">
                                                    <span>Select files ({addOptionsDraft.selectedFiles?.length ?? 0}/{addOptionsDraft.preview.files.length})</span>
                                                    <div className="flex gap-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => setAddOptionsDraft((p) => ({ ...p, selectedFiles: p.preview.files.map((f) => f.index) }))}
                                                            className="underline cursor-pointer"
                                                        >
                                                            All
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setAddOptionsDraft((p) => ({ ...p, selectedFiles: [] }))}
                                                            className="underline cursor-pointer"
                                                        >
                                                            None
                                                        </button>
                                                    </div>
                                                </div>
                                                <div className="max-h-28 overflow-y-auto space-y-1 pr-0.5">
                                                    {addOptionsDraft.preview.files.map((f) => {
                                                        const isSel = Array.isArray(addOptionsDraft.selectedFiles) ? addOptionsDraft.selectedFiles.includes(f.index) : true;
                                                        return (
                                                            <label key={f.index} className="flex items-center gap-1.5 text-[10px] cursor-pointer">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={isSel}
                                                                    onChange={(e) => {
                                                                        const checked = e.target.checked;
                                                                        setAddOptionsDraft((p) => {
                                                                            const cur = new Set(p.selectedFiles || p.preview.files.map((x) => x.index));
                                                                            if (checked) cur.add(f.index);
                                                                            else cur.delete(f.index);
                                                                            return { ...p, selectedFiles: [...cur] };
                                                                        });
                                                                    }}
                                                                    className="accent-[var(--accent)]"
                                                                />
                                                                <span className="flex-1 truncate">{f.name}</span>
                                                                <span className="font-mono opacity-60 shrink-0">{formatBytes(f.length)}</span>
                                                            </label>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}

                                        <div className="flex items-center justify-end gap-1.5 pt-1">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setAddOptionsOpen(false);
                                                    useTorrentStore.getState().clearPendingPrompt();
                                                }}
                                                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                                                    isBright ? 'hover:bg-black/[0.05]' : 'hover:bg-white/[0.08]'
                                                }`}
                                            >
                                                Cancel
                                            </button>
                                            <button
                                                type="button"
                                                disabled={isAddingTorrent || (addOptionsDraft.type === 'magnet' ? !addOptionsDraft.uri.trim() : !addOptionsDraft.filePath)}
                                                onClick={async () => {
                                                    const extraTrackers = addOptionsDraft.trackersText
                                                        .split(/[\r\n,]+/)
                                                        .map((s) => s.trim())
                                                        .filter(Boolean);
                                                    const opts = {
                                                        outputDir: addOptionsDraft.outputDir.trim() || null,
                                                        onlyFiles: Array.isArray(addOptionsDraft.selectedFiles) ? addOptionsDraft.selectedFiles : null,
                                                        paused: addOptionsDraft.paused,
                                                        extraOpts: {
                                                            listOnly: false,
                                                            peerLimit: addOptionsDraft.peerLimit > 0 ? addOptionsDraft.peerLimit : null,
                                                            downloadLimitBps: addOptionsDraft.dlLimitKbps > 0 ? addOptionsDraft.dlLimitKbps * 1024 : null,
                                                            uploadLimitBps: addOptionsDraft.ulLimitKbps > 0 ? addOptionsDraft.ulLimitKbps * 1024 : null,
                                                            disableTrackers: addOptionsDraft.disableTrackers,
                                                            trackers: extraTrackers.length > 0 ? extraTrackers : null
                                                        }
                                                    };
                                                    const store = useTorrentStore.getState();
                                                    const res = addOptionsDraft.type === 'file'
                                                        ? await store.addTorrentFile(addOptionsDraft.filePath, opts)
                                                        : await store.addMagnet(addOptionsDraft.uri, opts);
                                                    if (res?.ok) {
                                                        setAddOptionsOpen(false);
                                                    }
                                                }}
                                                className="px-3 py-1 rounded-lg bg-accent text-zinc-950 text-[11px] font-bold hover:brightness-105 cursor-pointer disabled:opacity-40"
                                            >
                                                Start Torrent
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {filteredTorrents.length > 0 ? (
                                    filteredTorrents.map((tor) => {
                                        const pct = tor.total_bytes > 0
                                            ? Math.min(100, Math.round((tor.progress_bytes / tor.total_bytes) * 100))
                                            : (tor.finished ? 100 : 0);
                                        const isActive = !tor.paused && (tor.state === 'downloading' || tor.state === 'initializing' || tor.state === 'seeding');
                                        const isExpanded = Boolean(expandedTorrentIds[tor.id]);
                                        const detailTab = torrentDetailTabById[tor.id] || 'files';
                                        const etaStr = fmtEta(tor.eta_seconds);
                                        const shareRatio = tor.progress_bytes > 0 ? (tor.uploaded_bytes / tor.progress_bytes) : 0;
                                        const peerSnap = peerStatsById[tor.id]?.peers || {};
                                        const peerEntries = Object.entries(peerSnap);

                                        return (
                                            <div
                                                key={tor.id}
                                                className={`p-3 border rounded-xl transition ${
                                                    isBright ? 'bg-white/80 border-black/[0.08]' : 'bg-white/5 border-white/[0.07]'
                                                }`}
                                            >
                                                <div className="flex items-start justify-between gap-2 mb-1">
                                                    <div className="flex items-center gap-2 min-w-0 flex-1">
                                                        <Magnet size={13} className="text-accent shrink-0" />
                                                        <span className={`text-xs font-semibold truncate ${isBright ? 'text-zinc-900' : 'text-white/95'}`} title={tor.name}>
                                                            {tor.name}
                                                        </span>
                                                    </div>
                                                    <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded shrink-0 ${
                                                        tor.state === 'error'
                                                            ? 'bg-rose-500/15 text-rose-400'
                                                            : tor.paused
                                                                ? 'bg-amber-500/15 text-amber-400'
                                                                : tor.finished
                                                                    ? 'bg-emerald-500/15 text-emerald-400'
                                                                    : 'bg-accent/15 text-accent'
                                                    }`}>
                                                        {tor.state === 'completed' ? 'Done' : tor.state === 'seeding' ? 'Seeding' : tor.paused ? `Paused • ${pct}%` : tor.state === 'error' ? 'Error' : `${pct}%`}
                                                    </span>
                                                </div>

                                                {tor.error && (
                                                    <div className="text-[10px] text-rose-400 mb-1 truncate" title={tor.error}>
                                                        {tor.error}
                                                    </div>
                                                )}

                                                {isActive && (
                                                    <div className="my-2 flex flex-col gap-1.5">
                                                        <DownloadSpeedGraph
                                                            samples={speedHistoryById[tor.id]}
                                                            isPaused={tor.paused}
                                                            isBright={isBright}
                                                            height={56}
                                                        />
                                                        <div className={`w-full h-1 rounded-full overflow-hidden ${isBright ? 'bg-black/10' : 'bg-black/40'}`}>
                                                            <div className="h-full bg-accent transition-all duration-300" style={{ width: `${pct}%` }} />
                                                        </div>
                                                    </div>
                                                )}

                                                {!isActive && !tor.finished && tor.total_bytes > 0 && (
                                                    <div className={`w-full h-1 rounded-full overflow-hidden my-1.5 ${isBright ? 'bg-black/10' : 'bg-black/40'}`}>
                                                        <div className="h-full bg-amber-400 transition-all duration-300" style={{ width: `${pct}%` }} />
                                                    </div>
                                                )}

                                                <div className={`flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] font-mono mt-1 ${isBright ? 'text-zinc-500' : 'text-white/50'}`}>
                                                    <span>{formatBytes(tor.progress_bytes)} / {formatBytes(tor.total_bytes)}</span>
                                                    {tor.uploaded_bytes > 0 && (
                                                        <span title="Uploaded & Share Ratio">↑ {formatBytes(tor.uploaded_bytes)} ({shareRatio.toFixed(2)}x)</span>
                                                    )}
                                                    {isActive && (
                                                        <>
                                                            <span className="flex items-center gap-0.5 text-accent"><ArrowDown size={9} />{fmtSpeed(tor.download_speed_bps)}</span>
                                                            <span className="flex items-center gap-0.5"><ArrowUp size={9} />{fmtSpeed(tor.upload_speed_bps)}</span>
                                                            <span className="flex items-center gap-0.5"><Users size={9} />{tor.peers_live}/{tor.peers_seen}</span>
                                                            {etaStr && <span>ETA {etaStr}</span>}
                                                        </>
                                                    )}
                                                </div>

                                                <div className={`flex items-center justify-between mt-2 pt-1.5 border-t ${isBright ? 'border-black/[0.06]' : 'border-white/[0.05]'}`}>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const next = !isExpanded;
                                                            setExpandedTorrentIds((prev) => ({ ...prev, [tor.id]: next }));
                                                            if (next && detailTab === 'peers') {
                                                                useTorrentStore.getState().fetchPeerStats(tor.id, false);
                                                            }
                                                        }}
                                                        className={`text-[10px] font-medium flex items-center gap-1 cursor-pointer transition ${
                                                            isBright ? 'text-zinc-600 hover:text-zinc-900' : 'text-white/55 hover:text-white'
                                                        }`}
                                                    >
                                                        {isExpanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                                                        <span>{tor.files?.length || 0} {tor.files?.length === 1 ? 'file' : 'files'} • Details</span>
                                                    </button>
                                                    <div className="flex items-center gap-1">
                                                        <button
                                                            type="button"
                                                            onClick={() => tor.paused ? useTorrentStore.getState().resumeTorrent(tor.id) : useTorrentStore.getState().pauseTorrent(tor.id)}
                                                            className={`p-1 rounded-md transition cursor-pointer ${isBright ? 'text-zinc-600 hover:bg-black/5' : 'text-white/65 hover:text-white hover:bg-white/10'}`}
                                                            title={tor.paused ? t('chrome.resume', null, 'Resume') : t('chrome.pause', null, 'Pause')}
                                                        >
                                                            {tor.paused ? <Play size={12} className="text-accent" /> : <Pause size={12} />}
                                                        </button>
                                                        {tor.output_folder && (
                                                            <button
                                                                type="button"
                                                                onClick={() => window.electronAPI?.openPath?.(tor.output_folder)}
                                                                className={`p-1 rounded-md transition cursor-pointer ${isBright ? 'text-zinc-500 hover:bg-black/5' : 'text-white/55 hover:text-white hover:bg-white/10'}`}
                                                                title={t('tools.toolhub.openDownloadsFolderTitle', null, 'Open Downloads Folder')}
                                                            >
                                                                <FolderOpen size={12} />
                                                            </button>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() => useTorrentStore.getState().removeTorrent(tor.id, false)}
                                                            className={`p-1 rounded-md transition cursor-pointer ${isBright ? 'text-zinc-400 hover:text-rose-600 hover:bg-rose-50' : 'text-white/45 hover:text-rose-400 hover:bg-rose-500/10'}`}
                                                            title="Remove torrent (keep files)"
                                                        >
                                                            <XCircle size={12} />
                                                        </button>
                                                        {confirmDeleteTorrentId === tor.id ? (
                                                            <div className="flex items-center gap-1 pl-1">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setConfirmDeleteTorrentId(null);
                                                                        useTorrentStore.getState().removeTorrent(tor.id, true);
                                                                    }}
                                                                    className="px-1.5 py-0.5 rounded bg-rose-500 text-white text-[9px] font-bold cursor-pointer"
                                                                >
                                                                    Delete
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setConfirmDeleteTorrentId(null)}
                                                                    className="px-1 py-0.5 rounded text-[9px] opacity-70 hover:opacity-100 cursor-pointer"
                                                                >
                                                                    Cancel
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                onClick={() => setConfirmDeleteTorrentId(tor.id)}
                                                                className={`p-1 rounded-md transition cursor-pointer ${isBright ? 'text-zinc-400 hover:text-rose-600 hover:bg-rose-50' : 'text-white/45 hover:text-rose-400 hover:bg-rose-500/10'}`}
                                                                title="Delete torrent and files"
                                                            >
                                                                <Trash2 size={12} />
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>

                                                {isExpanded && (
                                                    <div className={`mt-2 pt-2 border-t ${isBright ? 'border-black/[0.06]' : 'border-white/[0.06]'}`}>
                                                        <div className="flex items-center gap-1 mb-2">
                                                            {[
                                                                { id: 'files', label: `Files (${tor.files?.length || 0})` },
                                                                { id: 'peers', label: `Peers (${tor.peers_live || 0})` },
                                                                { id: 'info', label: 'Info' }
                                                            ].map((tab) => (
                                                                <button
                                                                    key={tab.id}
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setTorrentDetailTabById((p) => ({ ...p, [tor.id]: tab.id }));
                                                                        if (tab.id === 'peers') {
                                                                            useTorrentStore.getState().fetchPeerStats(tor.id, false);
                                                                        }
                                                                    }}
                                                                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer transition ${
                                                                        detailTab === tab.id
                                                                            ? 'bg-accent/20 text-accent'
                                                                            : (isBright ? 'text-zinc-500 hover:bg-black/[0.04]' : 'text-white/50 hover:bg-white/[0.06]')
                                                                    }`}
                                                                >
                                                                    {tab.label}
                                                                </button>
                                                            ))}
                                                        </div>

                                                        {detailTab === 'files' && Array.isArray(tor.files) && tor.files.length > 0 && (
                                                            <div className="flex flex-col gap-1 max-h-40 overflow-y-auto pr-0.5">
                                                                {tor.files.map((f) => {
                                                                    const fpct = f.length > 0 ? Math.min(100, Math.round((f.progress_bytes / f.length) * 100)) : 0;
                                                                    return (
                                                                        <label
                                                                            key={f.index}
                                                                            className={`flex items-center gap-2 text-[10px] px-1.5 py-1 rounded-lg cursor-pointer ${
                                                                                isBright ? 'hover:bg-black/[0.04] text-zinc-700' : 'hover:bg-white/[0.05] text-white/75'
                                                                            }`}
                                                                        >
                                                                            <input
                                                                                type="checkbox"
                                                                                checked={f.included}
                                                                                onChange={(e) => {
                                                                                    const checked = e.target.checked;
                                                                                    const nextIndices = tor.files
                                                                                        .filter((item) => item.index === f.index ? checked : item.included)
                                                                                        .map((item) => item.index);
                                                                                    useTorrentStore.getState().setTorrentFiles(tor.id, nextIndices);
                                                                                }}
                                                                                className="accent-[var(--accent)] cursor-pointer"
                                                                            />
                                                                            <span className="flex-1 truncate" title={f.name}>{f.name}</span>
                                                                            <span className="font-mono opacity-60 shrink-0">{formatBytes(f.length)} • {fpct}%</span>
                                                                        </label>
                                                                    );
                                                                })}
                                                            </div>
                                                        )}

                                                        {detailTab === 'peers' && (
                                                            <div className="space-y-1.5">
                                                                <div className="flex items-center justify-between text-[10px] opacity-65">
                                                                    <span>Live peers: {tor.peers_live} (seen: {tor.peers_seen})</span>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => useTorrentStore.getState().fetchPeerStats(tor.id, false)}
                                                                        className="underline cursor-pointer"
                                                                    >
                                                                        Refresh
                                                                    </button>
                                                                </div>
                                                                {peerEntries.length > 0 ? (
                                                                    <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                                                                        {peerEntries.map(([addr, ps]) => (
                                                                            <div
                                                                                key={addr}
                                                                                className={`flex items-center justify-between gap-2 px-2 py-1 rounded-lg text-[10px] font-mono ${
                                                                                    isBright ? 'bg-black/[0.03] text-zinc-700' : 'bg-white/[0.04] text-white/75'
                                                                                }`}
                                                                            >
                                                                                <div className="min-w-0 truncate">
                                                                                    <span className="font-semibold">{addr}</span>
                                                                                    {ps?.client_name && (
                                                                                        <span className="opacity-60 ml-1.5">{ps.client_name}</span>
                                                                                    )}
                                                                                </div>
                                                                                <div className="flex items-center gap-1.5 shrink-0">
                                                                                    {ps?.conn_kind && (
                                                                                        <span className="px-1 rounded bg-accent/15 text-accent uppercase text-[9px]">{ps.conn_kind}</span>
                                                                                    )}
                                                                                    <span>↓{formatBytes(ps?.counters?.fetched_bytes || 0)}</span>
                                                                                    <span>↑{formatBytes(ps?.counters?.uploaded_bytes || 0)}</span>
                                                                                </div>
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                ) : (
                                                                    <div className="text-[10px] opacity-50 py-2 text-center">No live peers connected right now</div>
                                                                )}
                                                            </div>
                                                        )}

                                                        {detailTab === 'info' && (
                                                            <div className={`space-y-1.5 text-[10px] font-mono ${isBright ? 'text-zinc-600' : 'text-white/65'}`}>
                                                                <div className="flex items-center justify-between gap-2">
                                                                    <span className="truncate">Hash: {tor.info_hash}</span>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            navigator.clipboard?.writeText(tor.info_hash || '');
                                                                            showHubToast('Info hash copied');
                                                                        }}
                                                                        className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/15 cursor-pointer shrink-0"
                                                                    >
                                                                        Copy
                                                                    </button>
                                                                </div>
                                                                <div className="flex items-center justify-between gap-2">
                                                                    <span>Pieces: {tor.downloaded_pieces || 0} / {tor.total_pieces || 0}</span>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            const magnet = `magnet:?xt=urn:btih:${tor.info_hash}&dn=${encodeURIComponent(tor.name || '')}`;
                                                                            navigator.clipboard?.writeText(magnet);
                                                                            showHubToast('Magnet URI copied');
                                                                        }}
                                                                        className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/15 cursor-pointer shrink-0"
                                                                    >
                                                                        Copy Magnet
                                                                    </button>
                                                                </div>
                                                                {tor.output_folder && (
                                                                    <div className="truncate" title={tor.output_folder}>Path: {tor.output_folder}</div>
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })
                                ) : (
                                    <div className="flex flex-col items-center justify-center text-center p-6 mt-10">
                                        <Magnet size={32} className={`${isBright ? 'text-zinc-300' : 'text-white/10'} mb-2`} />
                                        <p className={`text-xs ${isBright ? 'text-zinc-500' : 'text-white/40'} font-medium`}>
                                            {torrents.length > 0 ? 'No torrents match this filter' : 'No active torrents'}
                                        </p>
                                        <p className={`text-[10px] ${isBright ? 'text-zinc-400' : 'text-white/20'} mt-1`}>
                                            {torrents.length > 0 ? 'Try switching the filter above' : 'Paste a magnet link, open a .torrent file, or click one on any webpage'}
                                        </p>
                                    </div>
                                )}
                            </div>
                            );
                        })() : (
                        <>
                        <div className="flex items-center justify-between mb-3">
                            <span className={`text-[10px] font-bold uppercase tracking-wider ${isBright ? 'text-zinc-500' : 'text-white/40'}`}>
                                {t('tools.toolhub.downloadsHeader', null, 'Active & Recent Downloads')}
                            </span>
                            <div className="flex items-center gap-2">
                                <span className={`text-[10px] font-mono ${isBright ? 'text-zinc-400' : 'text-white/40'}`}>
                                    {downloads.length === 1
                                        ? t('tools.toolhub.itemSingular', { count: downloads.length }, `${downloads.length} Item`)
                                        : t('tools.toolhub.itemPlural', { count: downloads.length }, `${downloads.length} Items`)}
                                </span>
                                <button
                                    onClick={() => {
                                        const p = useUIStore.getState().settings?.downloadsPath || '';
                                        if (window.electronAPI?.openPath) {
                                            window.electronAPI.openPath(p);
                                        } else if (downloads[0]?.savePath && window.electronAPI?.showItemInFolder) {
                                            window.electronAPI.showItemInFolder(downloads[0].savePath);
                                        }
                                    }}
                                    className={`p-1 rounded-md transition cursor-pointer ${isBright ? 'text-zinc-500 hover:text-zinc-900 hover:bg-black/5' : 'text-white/40 hover:text-white hover:bg-white/10'}`}
                                    title={t('tools.toolhub.openDownloadsFolderTitle', null, 'Open Downloads Folder')}
                                >
                                    <FolderOpen size={12} />
                                </button>
                                {downloads.length > 0 && (
                                    <button
                                        onClick={() => {
                                            useUIStore.getState().clearDownloads?.();
                                            useUIStore.getState().showToast?.(t('tools.toolhub.toasts.downloadsCleared', null, 'Downloads list cleared'));
                                        }}
                                        className={`p-1 rounded-md transition cursor-pointer ${isBright ? 'text-zinc-400 hover:text-red-500 hover:bg-red-50' : 'text-white/40 hover:text-red-400 hover:bg-red-500/10'}`}
                                        title={t('tools.toolhub.clearDownloadsTitle', null, 'Clear All Downloads')}
                                    >
                                        <Trash2 size={12} />
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="flex flex-col gap-2">
                            {downloads.length > 0 ? (
                                downloads.map((dl, i) => {
                                    const isScreenshot = !!(dl.isScreenshot || dl.screenshotType || (dl.fileName || dl.filename || '').startsWith('Screenshot_'));
                                    const fileName = dl.fileName || dl.filename || (isScreenshot ? 'Screenshot.png' : t('tools.toolhub.downloadedFileFallback', null, 'Downloaded File'));
                                    const ext = (fileName.split('.').pop() || '').toLowerCase();
                                    const isImg = isScreenshot || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp'].includes(ext);
                                    const isCancelled = dl.state === 'cancelled';
                                    const isFailed = dl.state === 'failed' || dl.state === 'interrupted';
                                    const isPaused = dl.state === 'paused';
                                    const isProgressing = dl.state === 'progressing';
                                    const isActive = isProgressing || isPaused;
                                    const progressPct = isActive 
                                        ? Math.min(100, Math.round(((dl.receivedBytes || 0) / (dl.totalBytes || 1)) * 100)) 
                                        : (dl.progress || 100);
                                    const sizeStr = (dl.totalBytes || dl.receivedBytes) ? formatBytes(dl.totalBytes || dl.receivedBytes) : '';

                                    return (
                                        <div 
                                            key={dl.id || i}
                                            onClick={() => {
                                                if (isCancelled || isFailed) return;
                                                const path = dl.savePath || dl.filePath;
                                                if (!path) return;
                                                if (window.electronAPI?.openFile) {
                                                    window.electronAPI.openFile(path);
                                                } else if (window.electronAPI?.showItemInFolder) {
                                                    window.electronAPI.showItemInFolder(path);
                                                }
                                            }}
                                            onContextMenu={(e) => {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                useUIStore.getState().setToolHubContextMenu({
                                                    x: e.clientX,
                                                    y: e.clientY,
                                                    type: 'download',
                                                    item: dl
                                                });
                                            }}
                                            className={`p-3 ${
                                                isBright 
                                                    ? 'bg-white/80 border-black/[0.08] hover:bg-white hover:border-black/15 shadow-xs' 
                                                    : 'bg-white/5 border-white/5 hover:bg-white/10 hover:border-white/10'
                                            } border rounded-xl transition cursor-pointer group animate-pop-in relative`}
                                        >
                                            <div className="flex items-center justify-between gap-2 mb-1">
                                                <div className="flex items-center gap-2 min-w-0 flex-1">
                                                    {isScreenshot ? (
                                                        <Camera size={13} className="text-accent flex-shrink-0" />
                                                    ) : (
                                                        <Download size={13} className={isBright ? 'text-zinc-500 flex-shrink-0' : 'text-white/50 flex-shrink-0'} />
                                                    )}
                                                    <span className={`text-xs font-semibold ${isBright ? 'text-zinc-900' : 'text-white/90'} truncate`} title={fileName}>
                                                        {fileName}
                                                    </span>
                                                </div>
                                                {isProgressing ? (
                                                    <span className="text-[10px] font-mono text-accent font-bold">{progressPct}%</span>
                                                ) : isPaused ? (
                                                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/20 flex items-center gap-0.5">
                                                        {t('tools.toolhub.paused', null, 'Paused')} • {progressPct}%
                                                    </span>
                                                ) : isCancelled ? (
                                                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400 border border-rose-500/20 flex items-center gap-0.5">
                                                        {t('tools.toolhub.cancelled', null, 'Cancelled')}
                                                    </span>
                                                ) : isFailed ? (
                                                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400 border border-rose-500/20 flex items-center gap-0.5" title={dl.error || t('tools.toolhub.failed', null, 'Failed')}>
                                                        <AlertTriangle size={10} /> {t('tools.toolhub.failed', null, 'Failed')}
                                                    </span>
                                                ) : isScreenshot ? (
                                                    <span className={`text-[10px] font-mono ${isBright ? 'text-zinc-400' : 'text-white/40'}`}>
                                                        {dl.screenshotType || t('tools.toolhub.snipBadge', null, 'Snip')}
                                                    </span>
                                                ) : dl.state === 'completed' && dl.verified ? (
                                                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/20 flex items-center gap-0.5" title={t('tools.toolhub.sha256Prefix', { hash: dl.checksum || t('tools.toolhub.verified', null, 'Verified') }, `SHA-256: ${dl.checksum || 'Verified'}`)}>
                                                        <ShieldCheck size={10} /> {t('tools.toolhub.verified', null, 'Verified')}
                                                    </span>
                                                ) : dl.state === 'completed' && dl.verified === false ? (
                                                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/20 flex items-center gap-0.5" title={dl.error || t('tools.toolhub.unverified', null, 'Unverified')}>
                                                        <AlertTriangle size={10} /> {t('tools.toolhub.unverified', null, 'Unverified')}
                                                    </span>
                                                ) : null}
                                            </div>

                                            {isActive && (
                                                <div className="my-2 flex flex-col gap-1.5">
                                                    <DownloadSpeedGraph
                                                        samples={dl.speedHistory}
                                                        isPaused={isPaused}
                                                        isBright={isBright}
                                                        height={56}
                                                    />
                                                    <div className={`w-full h-1 ${isBright ? 'bg-black/10' : 'bg-black/40'} rounded-full overflow-hidden`}>
                                                        <div className={`h-full transition-all duration-300 ${isPaused ? 'bg-amber-400' : 'bg-accent'}`} style={{ width: `${progressPct}%` }}></div>
                                                    </div>
                                                </div>
                                            )}

                                            <div className="flex justify-between items-center mt-2 pt-1 border-t border-white/[0.04]">
                                                <span className={`text-[9px] font-mono ${isCancelled || isFailed ? (isBright ? 'text-rose-600' : 'text-rose-400/80') : (isBright ? 'text-zinc-400' : 'text-white/30')}`}>
                                                    {isCancelled
                                                        ? t('tools.toolhub.cancelled', null, 'Cancelled')
                                                        : isFailed
                                                            ? (dl.error || t('tools.toolhub.failed', null, 'Failed'))
                                                            : (sizeStr || t('tools.toolhub.saved', null, 'Saved'))}
                                                    {isProgressing && dl.speedBytesPerSec > 0 && (dl.speedBytesPerSec < 1048576
                                                        ? ` • ${(dl.speedBytesPerSec / 1024).toFixed(0)} KB/s`
                                                        : ` • ${(dl.speedBytesPerSec / 1024 / 1024).toFixed(1)} MB/s`)}
                                                </span>
                                                <div className="flex items-center gap-1.5 opacity-60 group-hover:opacity-100 transition">
                                                    {isActive && (
                                                        <>
                                                            <button
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    if (isPaused) {
                                                                        window.electronAPI?.resumeDownload?.(dl.id);
                                                                    } else {
                                                                        window.electronAPI?.pauseDownload?.(dl.id);
                                                                    }
                                                                }}
                                                                className={`p-1 rounded-md ${isBright ? 'text-zinc-500 hover:text-zinc-900 hover:bg-black/5' : 'text-white/60 hover:text-white hover:bg-white/10'} transition cursor-pointer`}
                                                                title={isPaused ? t('chrome.resume', null, 'Resume') : t('chrome.pause', null, 'Pause')}
                                                            >
                                                                {isPaused ? <Play size={12} className="text-accent" /> : <Pause size={12} />}
                                                            </button>
                                                            <button
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    window.electronAPI?.cancelDownload?.(dl.id);
                                                                }}
                                                                className={`p-1 rounded-md ${isBright ? 'text-rose-500 hover:text-rose-700 hover:bg-rose-50' : 'text-rose-400/80 hover:text-rose-300 hover:bg-rose-500/10'} transition cursor-pointer`}
                                                                title={t('common.cancel', null, 'Cancel')}
                                                            >
                                                                <XCircle size={12} />
                                                            </button>
                                                        </>
                                                    )}
                                                    {!isActive && !isCancelled && !isFailed && (dl.checksum || dl.savePath) && (
                                                        <button
                                                            onClick={async (e) => {
                                                                e.stopPropagation();
                                                                let hash = dl.checksum;
                                                                if (!hash && window.electronAPI?.verifyDownloadFile && dl.savePath) {
                                                                    const res = await window.electronAPI.verifyDownloadFile(dl.savePath);
                                                                    if (res?.verified && res.checksum) {
                                                                        hash = res.checksum;
                                                                        useUIStore.getState().updateDownload(dl.id, { verified: true, checksum: hash });
                                                                    }
                                                                }
                                                                if (hash) {
                                                                    navigator.clipboard.writeText(hash);
                                                                    useUIStore.getState().showToast(t('tools.toolhub.toasts.hashCopied', null, 'SHA-256 checksum copied to clipboard'));
                                                                } else {
                                                                    useUIStore.getState().showToast(t('tools.toolhub.toasts.hashMissing', null, 'Unable to calculate hash - file missing'));
                                                                }
                                                            }}
                                                            className={`p-1 rounded-md ${isBright ? 'text-zinc-400 hover:text-emerald-600 hover:bg-emerald-50' : 'text-white/40 hover:text-emerald-400 hover:bg-emerald-500/10'} transition cursor-pointer`}
                                                            title={dl.checksum ? t('tools.toolhub.copyHashTitle', { hash: dl.checksum }, `SHA-256: ${dl.checksum} (Click to copy)`) : t('tools.toolhub.verifyCopyHashTitle', null, 'Verify & Copy SHA-256 Checksum')}
                                                        >
                                                            <ShieldCheck size={12} className={dl.verified ? "text-emerald-400" : ""} />
                                                        </button>
                                                    )}
                                                    {!isCancelled && !isFailed && isImg && (dl.savePath || dl.filePath) && (
                                                        <button
                                                            onClick={async (e) => {
                                                                e.stopPropagation();
                                                                const path = dl.savePath || dl.filePath;
                                                                if (window.electronAPI?.copyImageToClipboard) {
                                                                    await window.electronAPI.copyImageToClipboard(path);
                                                                    useUIStore.getState().showToast(t('tools.toolhub.toasts.screenshotCopied', null, 'Screenshot copied to clipboard'));
                                                                }
                                                            }}
                                                            className={`p-1 rounded-md ${isBright ? 'text-zinc-400 hover:text-zinc-900 hover:bg-black/5' : 'text-white/40 hover:text-white hover:bg-white/10'} transition cursor-pointer`}
                                                            title={t('tools.toolhub.copyImageTitle', null, 'Copy Image to Clipboard')}
                                                        >
                                                            <Copy size={12} />
                                                        </button>
                                                    )}
                                                    {!isCancelled && !isFailed && (dl.savePath || dl.filePath) && (
                                                        <button
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                const path = dl.savePath || dl.filePath;
                                                                if (window.electronAPI?.showItemInFolder) {
                                                                    window.electronAPI.showItemInFolder(path);
                                                                }
                                                            }}
                                                            className={`p-1 rounded-md ${isBright ? 'text-zinc-400 hover:text-zinc-900 hover:bg-black/5' : 'text-white/40 hover:text-white hover:bg-white/10'} transition cursor-pointer`}
                                                            title={t('tools.toolhub.showInFolderTitle', null, 'Show in Folder')}
                                                        >
                                                            <FolderOpen size={12} />
                                                        </button>
                                                    )}
                                                    <button
                                                        onClick={async (e) => {
                                                            e.stopPropagation();
                                                            await useUIStore.getState().removeDownload(dl.id, true);
                                                            useUIStore.getState().showToast(t('tools.toolhub.toasts.downloadDeleted', null, 'Download and file deleted'));
                                                        }}
                                                        className={`p-1 rounded-md ${isBright ? 'text-zinc-400 hover:text-red-500 hover:bg-red-50' : 'text-white/40 hover:text-red-400 hover:bg-red-500/10'} transition cursor-pointer`}
                                                        title={t('tools.toolhub.deleteDownloadTitle', null, 'Delete file & remove from list')}
                                                    >
                                                        <Trash2 size={12} />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })
                            ) : (
                                <div className="flex flex-col items-center justify-center text-center p-6 mt-12">
                                    <Download size={32} className={`${isBright ? 'text-zinc-300' : 'text-white/10'} mb-2`} />
                                    <p className={`text-xs ${isBright ? 'text-zinc-500' : 'text-white/40'} font-medium`}>{t('tools.toolhub.downloadsEmptyTitle', null, 'No active downloads')}</p>
                                    <p className={`text-[10px] ${isBright ? 'text-zinc-400' : 'text-white/20'} mt-1`}>{t('tools.toolhub.downloadsEmptyDesc', null, 'Screenshots and downloaded files will appear here')}</p>
                                </div>
                            )}
                        </div>
                        </>
                        )}
                    </div>
                </div>
            </div>
        </>
    );
}
