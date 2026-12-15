import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
    ZoomIn, ZoomOut, RotateCw, Moon, Sun, Search, Sparkles,
    ChevronLeft, ChevronRight, ChevronUp, ChevronDown, Layout,
    ExternalLink, Maximize2, Minimize2, FileText, Loader2,
    AlertCircle, Printer, ListTree, X, BookOpen
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';
import 'pdfjs-dist/web/pdf_viewer.css';
import useUIStore from '../../store/useUIStore';
import useAIStore from '../../store/useAIStore';
import { useTranslation } from '../../i18n/index';

// Configure offline local pdf.js worker
if (typeof window !== 'undefined') {
    pdfjsLib.GlobalWorkerOptions.workerSrc =
        pdfWorkerUrl ||
        `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;
}

const MIN_SCALE = 0.5;
const MAX_SCALE = 3.0;
const ZOOM_STEP = 0.15;
const RENDER_BUFFER_PAGES = 2;

const READING_THEMES = {
    paper: {
        id: 'paper',
        label: 'Paper',
        filterClass: ''
    },
    sepia: {
        id: 'sepia',
        label: 'Sepia',
        filterClass: 'filter sepia-[0.38] brightness-[0.96] contrast-[0.98]'
    },
    dark: {
        id: 'dark',
        label: 'Dark Invert',
        filterClass: 'filter invert-[0.92] hue-rotate-180 brightness-[0.92] contrast-[1.08]'
    }
};

function clampScale(val) {
    return Math.min(MAX_SCALE, Math.max(MIN_SCALE, Number(val.toFixed(3))));
}

function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Apply or clear search highlights inside a rendered pdfjs TextLayer container.
 */
function applyTextLayerHighlights(textLayerEl, query, pageMatches, activeMatchId) {
    if (!textLayerEl) return;
    const spans = textLayerEl.querySelectorAll('span');
    const cleanQuery = (query || '').trim();

    spans.forEach((span) => {
        if (span.dataset.origText === undefined) {
            span.dataset.origText = span.textContent || '';
        }
        const orig = span.dataset.origText;
        if (!cleanQuery) {
            if (span.innerHTML !== orig && span.querySelector('mark')) {
                span.textContent = orig;
            }
            return;
        }

        const regex = new RegExp(`(${escapeRegExp(cleanQuery)})`, 'gi');
        if (!regex.test(orig)) {
            if (span.querySelector('mark')) {
                span.textContent = orig;
            }
            return;
        }

        // Rebuild span with <mark> highlights
        regex.lastIndex = 0;
        const frag = document.createDocumentFragment();
        let lastIdx = 0;
        let match;
        let localIdx = 0;
        while ((match = regex.exec(orig)) !== null) {
            if (match.index > lastIdx) {
                frag.appendChild(document.createTextNode(orig.slice(lastIdx, match.index)));
            }
            const mark = document.createElement('mark');
            mark.textContent = match[0];
            const isActiveSpan =
                activeMatchId &&
                pageMatches?.some(
                    (m) => m.id === activeMatchId && orig.toLowerCase().includes(cleanQuery.toLowerCase())
                );
            mark.className = isActiveSpan
                ? 'qbrowse-pdf-mark qbrowse-pdf-mark-active'
                : 'qbrowse-pdf-mark';
            mark.style.backgroundColor = isActiveSpan
                ? 'rgba(249, 115, 22, 0.55)'
                : 'rgba(250, 204, 21, 0.42)';
            mark.style.color = 'transparent';
            mark.style.borderRadius = '2px';
            frag.appendChild(mark);
            lastIdx = regex.lastIndex;
            localIdx++;
            if (localIdx > 200) break;
        }
        if (lastIdx < orig.length) {
            frag.appendChild(document.createTextNode(orig.slice(lastIdx)));
        }
        span.textContent = '';
        span.appendChild(frag);
    });
}

/**
 * Individual virtualized PDF page with double-buffered HiDPI canvas + pdfjs TextLayer.
 */
const PdfPageView = React.memo(function PdfPageView({
    pdfDoc,
    pageNum,
    shouldRender,
    effectiveScale,
    rotation,
    defaultSize,
    readingTheme,
    searchQuery,
    pageMatches,
    activeMatchId,
    registerPageRef,
    onMeasuredSize
}) {
    const wrapperRef = useRef(null);
    const canvasSlotRef = useRef(null);
    const textLayerRef = useRef(null);
    const renderTaskRef = useRef(null);
    const textLayerInstanceRef = useRef(null);

    const [pageDims, setPageDims] = useState(defaultSize);
    const [isRendering, setIsRendering] = useState(false);

    useEffect(() => {
        if (wrapperRef.current) {
            registerPageRef(pageNum, wrapperRef.current);
        }
        return () => registerPageRef(pageNum, null);
    }, [pageNum, registerPageRef]);

    // Compute exact page dimensions for current scale & rotation
    useEffect(() => {
        let cancelled = false;
        if (!pdfDoc) return;

        pdfDoc.getPage(pageNum).then((page) => {
            if (cancelled) return;
            const vp = page.getViewport({ scale: effectiveScale, rotation });
            const w = Math.floor(vp.width);
            const h = Math.floor(vp.height);
            setPageDims((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
            if (pageNum === 1 && onMeasuredSize) {
                const unscaled = page.getViewport({ scale: 1, rotation });
                onMeasuredSize({ width: unscaled.width, height: unscaled.height });
            }
        }).catch(() => {});

        return () => {
            cancelled = true;
        };
    }, [pdfDoc, pageNum, effectiveScale, rotation, onMeasuredSize]);

    // Double-buffered HiDPI Canvas + TextLayer render when inside active window
    useEffect(() => {
        if (!pdfDoc || !shouldRender) {
            // Release heavy canvas memory when far outside viewport
            if (!shouldRender && canvasSlotRef.current) {
                canvasSlotRef.current.innerHTML = '';
            }
            if (!shouldRender && textLayerRef.current) {
                textLayerRef.current.innerHTML = '';
            }
            return;
        }

        let cancelled = false;
        setIsRendering(true);

        const renderAsync = async () => {
            try {
                if (renderTaskRef.current) {
                    try { renderTaskRef.current.cancel(); } catch (_) {}
                    renderTaskRef.current = null;
                }
                if (textLayerInstanceRef.current) {
                    try { textLayerInstanceRef.current.cancel(); } catch (_) {}
                    textLayerInstanceRef.current = null;
                }

                const page = await pdfDoc.getPage(pageNum);
                if (cancelled) return;

                const viewport = page.getViewport({ scale: effectiveScale, rotation });
                const outputScale = window.devicePixelRatio || 1;

                // Offscreen double-buffer canvas — old canvas remains visible until this completes
                const nextCanvas = document.createElement('canvas');
                const ctx = nextCanvas.getContext('2d', { alpha: false });
                nextCanvas.width = Math.floor(viewport.width * outputScale);
                nextCanvas.height = Math.floor(viewport.height * outputScale);
                nextCanvas.style.width = `${Math.floor(viewport.width)}px`;
                nextCanvas.style.height = `${Math.floor(viewport.height)}px`;
                nextCanvas.style.display = 'block';

                const transform = outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : null;

                const task = page.render({
                    canvasContext: ctx,
                    transform,
                    viewport
                });
                renderTaskRef.current = task;
                await task.promise;
                if (cancelled) return;

                // Atomic swap of double-buffered canvas (no white flash)
                if (canvasSlotRef.current) {
                    canvasSlotRef.current.innerHTML = '';
                    canvasSlotRef.current.appendChild(nextCanvas);
                }

                // Render selectable TextLayer overlaid on canvas
                if (textLayerRef.current) {
                    const tlDiv = textLayerRef.current;
                    tlDiv.innerHTML = '';
                    tlDiv.style.setProperty('--total-scale-factor', String(viewport.scale));
                    tlDiv.style.setProperty('--scale-round-x', '1px');
                    tlDiv.style.setProperty('--scale-round-y', '1px');

                    const textContent = await page.getTextContent();
                    if (cancelled) return;

                    const tl = new pdfjsLib.TextLayer({
                        textContentSource: textContent,
                        container: tlDiv,
                        viewport
                    });
                    textLayerInstanceRef.current = tl;
                    await tl.render();

                    if (!cancelled && searchQuery) {
                        applyTextLayerHighlights(tlDiv, searchQuery, pageMatches, activeMatchId);
                    }
                }
            } catch (err) {
                if (err?.name !== 'RenderingCancelledException' && !cancelled) {
                    console.error(`[PDF Page ${pageNum} Render Error]:`, err);
                }
            } finally {
                if (!cancelled) setIsRendering(false);
            }
        };

        renderAsync();

        return () => {
            cancelled = true;
            if (renderTaskRef.current) {
                try { renderTaskRef.current.cancel(); } catch (_) {}
            }
            if (textLayerInstanceRef.current) {
                try { textLayerInstanceRef.current.cancel(); } catch (_) {}
            }
        };
    }, [pdfDoc, pageNum, shouldRender, effectiveScale, rotation]);

    // Update search highlights without re-rendering canvas when query or active match changes
    useEffect(() => {
        if (!shouldRender || !textLayerRef.current) return;
        applyTextLayerHighlights(textLayerRef.current, searchQuery, pageMatches, activeMatchId);
    }, [shouldRender, searchQuery, pageMatches, activeMatchId]);

    const themeFilter = READING_THEMES[readingTheme]?.filterClass || '';

    return (
        <div
            ref={wrapperRef}
            data-page-number={pageNum}
            style={{
                width: `${pageDims.width}px`,
                height: `${pageDims.height}px`,
                '--total-scale-factor': String(effectiveScale),
                '--scale-round-x': '1px',
                '--scale-round-y': '1px'
            }}
            className={`relative mx-auto rounded-lg overflow-hidden bg-white shadow-[0_14px_45px_rgba(0,0,0,0.28)] transition-shadow duration-200 ${themeFilter}`}
        >
            {/* Double-buffered Canvas Slot */}
            <div ref={canvasSlotRef} className="w-full h-full" />

            {/* Native Selectable PDF.js TextLayer */}
            <div
                ref={textLayerRef}
                className="textLayer"
                style={{
                    position: 'absolute',
                    inset: 0,
                    zIndex: 2
                }}
            />

            {/* Subtle placeholder while page has never rendered yet */}
            {!shouldRender && (
                <div className="absolute inset-0 flex items-center justify-center bg-zinc-100 text-zinc-400 text-xs font-mono pointer-events-none">
                    Page {pageNum}
                </div>
            )}

            {isRendering && shouldRender && (
                <div className="absolute top-2 right-2 z-10 px-1.5 py-0.5 rounded bg-black/40 text-white text-[10px] font-mono backdrop-blur-sm pointer-events-none">
                    {pageNum}
                </div>
            )}
        </div>
    );
});

function OutlineTree({ items, onSelectDest, isBright, depth = 0 }) {
    if (!items || items.length === 0) return null;
    return (
        <ul className="space-y-0.5">
            {items.map((item, idx) => (
                <li key={`${item.title}-${idx}`}>
                    <button
                        type="button"
                        onClick={() => onSelectDest(item.dest)}
                        style={{ paddingLeft: `${8 + depth * 12}px` }}
                        className={`w-full text-left py-1.5 pr-2 rounded-lg text-[11px] leading-snug truncate transition cursor-pointer ${
                            isBright
                                ? 'text-zinc-700 hover:bg-black/5 hover:text-zinc-950'
                                : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                        }`}
                        title={item.title}
                    >
                        {item.title || 'Untitled section'}
                    </button>
                    {item.items && item.items.length > 0 && (
                        <OutlineTree
                            items={item.items}
                            onSelectDest={onSelectDest}
                            isBright={isBright}
                            depth={depth + 1}
                        />
                    )}
                </li>
            ))}
        </ul>
    );
}

export default function GlassPdfViewer({ url, filePath, fileName, initialFileData = null }) {
    const { t } = useTranslation();
    const theme = useUIStore((state) => state.theme);
    const showToast = useUIStore((state) => state.showToast);
    const setIsRightPanelOpen = useUIStore((state) => state.setIsRightPanelOpen);
    const setRightPanelTab = useUIStore((state) => state.setRightPanelTab);
    const setChatInput = useAIStore((state) => state.setChatInput);

    const isBright = theme === 'light';

    const [pdfDoc, setPdfDoc] = useState(null);
    const [numPages, setNumPages] = useState(0);
    const [currentPage, setCurrentPage] = useState(1);
    const [scale, setScale] = useState(1.0);
    const [fitMode, setFitMode] = useState('width'); // 'width' (default) | 'page' | 'custom'
    const [rotation, setRotation] = useState(0);
    const [readingTheme, setReadingTheme] = useState('paper'); // 'paper' | 'sepia' | 'dark'
    const [showDrawer, setShowDrawer] = useState(false);
    const [drawerTab, setDrawerTab] = useState('thumbnails'); // 'thumbnails' | 'outline'
    const [outline, setOutline] = useState([]);
    const [pageThumbnails, setPageThumbnails] = useState({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [containerSize, setContainerSize] = useState({ width: 900, height: 700 });
    const [basePageSize, setBasePageSize] = useState({ width: 612, height: 792 });
    const [visiblePages, setVisiblePages] = useState(() => new Set([1]));

    // Search state
    const [showSearch, setShowSearch] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [searchMatches, setSearchMatches] = useState([]);
    const [activeMatchIdx, setActiveMatchIdx] = useState(0);
    const [isSearching, setIsSearching] = useState(false);

    const containerRef = useRef(null);
    const pageRefs = useRef(new Map());
    const textCacheRef = useRef(new Map());
    const searchInputRef = useRef(null);
    const rawPdfBytesRef = useRef(null);

    const registerPageRef = useCallback((pageNum, el) => {
        if (el) {
            pageRefs.current.set(pageNum, el);
        } else {
            pageRefs.current.delete(pageNum);
        }
    }, []);

    // Measure viewport container for Fit-to-Width & Fit-to-Page
    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        const updateSize = () => {
            setContainerSize({
                width: el.clientWidth || 900,
                height: el.clientHeight || 700
            });
        };
        updateSize();
        const ro = new ResizeObserver(updateSize);
        ro.observe(el);
        return () => ro.disconnect();
    }, [showDrawer, loading]);

    // Compute effective scale from fitMode or custom zoom
    const effectiveScale = useMemo(() => {
        const rotatedW = rotation % 180 === 0 ? basePageSize.width : basePageSize.height;
        const rotatedH = rotation % 180 === 0 ? basePageSize.height : basePageSize.width;
        if (fitMode === 'width') {
            const availW = Math.max(240, containerSize.width - 72);
            return clampScale(availW / rotatedW);
        }
        if (fitMode === 'page') {
            const availW = Math.max(240, containerSize.width - 72);
            const availH = Math.max(240, containerSize.height - 64);
            return clampScale(Math.min(availW / rotatedW, availH / rotatedH));
        }
        return clampScale(scale);
    }, [fitMode, scale, containerSize, basePageSize, rotation]);

    // Sync display scale when in fit mode
    useEffect(() => {
        if (fitMode !== 'custom') {
            setScale(effectiveScale);
        }
    }, [effectiveScale, fitMode]);

    // Load PDF Document + Outline
    useEffect(() => {
        let isMounted = true;
        setLoading(true);
        setError(null);
        setOutline([]);
        setPageThumbnails({});
        textCacheRef.current.clear();

        const loadPdf = async () => {
            try {
                let docData = null;

                let rawBase64 = initialFileData?.base64 || null;
                let streamUrl = initialFileData?.streamUrl || null;

                if (!rawBase64 && !streamUrl && window.electronAPI?.readLocalFileData && (filePath || url)) {
                    const res = await window.electronAPI.readLocalFileData(filePath || url);
                    rawBase64 = res?.base64 || null;
                    streamUrl = res?.streamUrl || null;
                }

                if (rawBase64) {
                    const binaryStr = atob(rawBase64);
                    const len = binaryStr.length;
                    const bytes = new Uint8Array(len);
                    for (let i = 0; i < len; i++) {
                        bytes[i] = binaryStr.charCodeAt(i);
                    }
                    docData = bytes.buffer;
                } else if (streamUrl) {
                    const response = await fetch(streamUrl);
                    docData = await response.arrayBuffer();
                }

                if (!docData) {
                    const response = await fetch(url);
                    docData = await response.arrayBuffer();
                }

                if (!isMounted) return;
                rawPdfBytesRef.current = docData.slice(0);

                const loadingTask = pdfjsLib.getDocument({ data: docData });
                const loadedDoc = await loadingTask.promise;

                if (!isMounted) return;
                setPdfDoc(loadedDoc);
                setNumPages(loadedDoc.numPages);
                setCurrentPage(1);
                setVisiblePages(new Set([1, 2, 3]));

                // Measure page 1 immediately for accurate Fit-to-Width
                try {
                    const p1 = await loadedDoc.getPage(1);
                    const vp1 = p1.getViewport({ scale: 1 });
                    if (isMounted) {
                        setBasePageSize({ width: vp1.width, height: vp1.height });
                    }
                } catch (_) {}

                // Load document outline (TOC / Bookmarks)
                try {
                    const toc = await loadedDoc.getOutline();
                    if (isMounted && Array.isArray(toc)) {
                        setOutline(toc);
                    }
                } catch (_) {}

                setLoading(false);
            } catch (err) {
                if (!isMounted) return;
                console.error('[PDF Viewer] Failed to load PDF:', err);
                setError(err.message || t('tools.pdfViewer.openError', null, 'Failed to open PDF document'));
                setLoading(false);
            }
        };

        loadPdf();

        return () => {
            isMounted = false;
        };
    }, [url, filePath, initialFileData]);

    // IntersectionObserver for virtualized continuous scroll + active page tracking
    useEffect(() => {
        if (!pdfDoc || numPages === 0 || !containerRef.current) return;

        const root = containerRef.current;
        const ratios = new Map();

        const observer = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    const pNum = Number(entry.target.getAttribute('data-page-number'));
                    if (!pNum) return;
                    if (entry.isIntersecting) {
                        ratios.set(pNum, entry.intersectionRatio);
                    } else {
                        ratios.delete(pNum);
                    }
                });

                if (ratios.size > 0) {
                    let bestPage = 1;
                    let bestRatio = -1;
                    ratios.forEach((ratio, pNum) => {
                        if (ratio > bestRatio) {
                            bestRatio = ratio;
                            bestPage = pNum;
                        }
                    });
                    setCurrentPage(bestPage);

                    const nextVisible = new Set();
                    ratios.forEach((_, pNum) => {
                        for (
                            let p = Math.max(1, pNum - RENDER_BUFFER_PAGES);
                            p <= Math.min(numPages, pNum + RENDER_BUFFER_PAGES);
                            p++
                        ) {
                            nextVisible.add(p);
                        }
                    });
                    setVisiblePages(nextVisible);
                }
            },
            {
                root,
                rootMargin: '250px 0px',
                threshold: [0, 0.15, 0.4, 0.7]
            }
        );

        pageRefs.current.forEach((el) => {
            if (el) observer.observe(el);
        });

        return () => observer.disconnect();
    }, [pdfDoc, numPages, effectiveScale, rotation]);

    // Generate thumbnails lazily when drawer is open on Thumbnails tab
    useEffect(() => {
        if (!showDrawer || drawerTab !== 'thumbnails' || !pdfDoc) return;

        let cancelled = false;
        const generateThumbnails = async () => {
            const limit = Math.min(numPages, 40);
            for (let i = 1; i <= limit; i++) {
                if (cancelled) break;
                if (pageThumbnails[i]) continue;
                try {
                    const page = await pdfDoc.getPage(i);
                    const vp = page.getViewport({ scale: 0.22 });
                    const canvas = document.createElement('canvas');
                    canvas.width = vp.width;
                    canvas.height = vp.height;
                    const ctx = canvas.getContext('2d');
                    await page.render({ canvasContext: ctx, viewport: vp }).promise;
                    const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
                    if (!cancelled) {
                        setPageThumbnails((prev) => ({ ...prev, [i]: dataUrl }));
                    }
                } catch (_) {}
            }
        };

        generateThumbnails();
        return () => {
            cancelled = true;
        };
    }, [showDrawer, drawerTab, pdfDoc, numPages]);

    const scrollToPage = useCallback((pageNum) => {
        const target = Math.max(1, Math.min(numPages || 1, pageNum));
        setCurrentPage(target);
        const el = pageRefs.current.get(target);
        if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }, [numPages]);

    const handleOutlineSelect = useCallback(async (dest) => {
        if (!pdfDoc || !dest) return;
        try {
            let resolved = dest;
            if (typeof dest === 'string') {
                resolved = await pdfDoc.getDestination(dest);
            }
            if (Array.isArray(resolved) && resolved[0]) {
                const pageIdx = await pdfDoc.getPageIndex(resolved[0]);
                scrollToPage(pageIdx + 1);
            }
        } catch (err) {
            console.warn('[PDF Outline] Could not resolve destination:', err);
        }
    }, [pdfDoc, scrollToPage]);

    // In-PDF Search across all pages
    useEffect(() => {
        if (!pdfDoc || !showSearch) return;
        const query = searchQuery.trim().toLowerCase();
        if (!query) {
            setSearchMatches([]);
            setActiveMatchIdx(0);
            return;
        }

        let cancelled = false;
        setIsSearching(true);

        const runSearch = async () => {
            const matches = [];
            for (let p = 1; p <= numPages; p++) {
                if (cancelled) return;
                let pageText = textCacheRef.current.get(p);
                if (pageText === undefined) {
                    try {
                        const page = await pdfDoc.getPage(p);
                        const tc = await page.getTextContent();
                        pageText = tc.items.map((item) => item.str).join(' ');
                        textCacheRef.current.set(p, pageText);
                    } catch {
                        pageText = '';
                    }
                }
                const lower = pageText.toLowerCase();
                let idx = 0;
                while ((idx = lower.indexOf(query, idx)) !== -1) {
                    matches.push({
                        id: `${p}-${idx}`,
                        page: p,
                        offset: idx
                    });
                    idx += query.length;
                    if (matches.length >= 500) break;
                }
                if (matches.length >= 500) break;
            }

            if (!cancelled) {
                setSearchMatches(matches);
                setActiveMatchIdx(0);
                setIsSearching(false);
                if (matches.length > 0) {
                    scrollToPage(matches[0].page);
                }
            }
        };

        const timer = setTimeout(runSearch, 160);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [pdfDoc, numPages, searchQuery, showSearch]);

    const goToMatch = useCallback((delta) => {
        if (searchMatches.length === 0) return;
        const nextIdx = (activeMatchIdx + delta + searchMatches.length) % searchMatches.length;
        setActiveMatchIdx(nextIdx);
        scrollToPage(searchMatches[nextIdx].page);
    }, [searchMatches, activeMatchIdx, scrollToPage]);

    const activeMatch = searchMatches[activeMatchIdx] || null;
    const matchesByPage = useMemo(() => {
        const map = new Map();
        searchMatches.forEach((m) => {
            if (!map.has(m.page)) map.set(m.page, []);
            map.get(m.page).push(m);
        });
        return map;
    }, [searchMatches]);

    // Zoom & Transform controls
    const handleZoomIn = useCallback(() => {
        setFitMode('custom');
        setScale((s) => clampScale(s + ZOOM_STEP));
    }, []);

    const handleZoomOut = useCallback(() => {
        setFitMode('custom');
        setScale((s) => clampScale(s - ZOOM_STEP));
    }, []);

    const handleResetZoom = useCallback(() => {
        setFitMode('width');
    }, []);

    const handleRotate = useCallback(() => {
        setRotation((r) => (r + 90) % 360);
    }, []);

    const cycleReadingTheme = useCallback(() => {
        setReadingTheme((prev) => (prev === 'paper' ? 'sepia' : prev === 'sepia' ? 'dark' : 'paper'));
    }, []);

    // Ctrl+Wheel smooth zoom
    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        const onWheel = (e) => {
            if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                setFitMode('custom');
                const delta = e.deltaY < 0 ? 0.1 : -0.1;
                setScale((s) => clampScale(s + delta));
            }
        };
        el.addEventListener('wheel', onWheel, { passive: false });
        return () => el.removeEventListener('wheel', onWheel);
    }, [loading]);

    // Global keyboard navigation inside viewer
    useEffect(() => {
        const onKeyDown = (e) => {
            const isCtrl = e.ctrlKey || e.metaKey;
            const targetTag = e.target?.tagName?.toLowerCase();
            const isInput = targetTag === 'input' || targetTag === 'textarea';

            if (isCtrl && e.key.toLowerCase() === 'f') {
                e.preventDefault();
                setShowSearch(true);
                setTimeout(() => searchInputRef.current?.focus(), 20);
                return;
            }
            if (isCtrl && (e.key === '=' || e.key === '+')) {
                e.preventDefault();
                handleZoomIn();
                return;
            }
            if (isCtrl && e.key === '-') {
                e.preventDefault();
                handleZoomOut();
                return;
            }
            if (isCtrl && e.key === '0') {
                e.preventDefault();
                handleResetZoom();
                return;
            }
            if (e.key === 'Escape' && showSearch) {
                e.preventDefault();
                setShowSearch(false);
                return;
            }

            if (isInput) return;

            if (e.key === 'ArrowLeft') {
                e.preventDefault();
                scrollToPage(currentPage - 1);
            } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                scrollToPage(currentPage + 1);
            } else if (e.key === 'Home') {
                e.preventDefault();
                scrollToPage(1);
            } else if (e.key === 'End') {
                e.preventDefault();
                scrollToPage(numPages);
            }
        };

        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [currentPage, numPages, showSearch, handleZoomIn, handleZoomOut, handleResetZoom, scrollToPage]);

    // Print via printable iframe (or window.print fallback)
    const handlePrint = () => {
        try {
            if (rawPdfBytesRef.current) {
                const blob = new Blob([rawPdfBytesRef.current], { type: 'application/pdf' });
                const blobUrl = URL.createObjectURL(blob);
                const iframe = document.createElement('iframe');
                iframe.style.position = 'fixed';
                iframe.style.right = '0';
                iframe.style.bottom = '0';
                iframe.style.width = '0';
                iframe.style.height = '0';
                iframe.style.border = '0';
                iframe.src = blobUrl;
                iframe.onload = () => {
                    try {
                        iframe.contentWindow?.focus();
                        iframe.contentWindow?.print();
                    } catch {
                        window.print();
                    }
                    setTimeout(() => {
                        URL.revokeObjectURL(blobUrl);
                        iframe.remove();
                    }, 60000);
                };
                document.body.appendChild(iframe);
            } else {
                window.print();
            }
        } catch {
            window.print();
        }
    };

    // Summarize with QBrowse AI
    const handleSummarizeWithAI = async () => {
        if (!pdfDoc) return;
        try {
            showToast(t('tools.pdfViewer.extractingToast', null, 'Extracting document text for Qu-AI...'), 'info');
            let fullText = '';
            const maxPages = Math.min(pdfDoc.numPages, 6);

            for (let i = 1; i <= maxPages; i++) {
                const page = await pdfDoc.getPage(i);
                const textContent = await page.getTextContent();
                const pageStr = textContent.items.map((item) => item.str).join(' ');
                fullText += `\n${t('tools.pdfViewer.pageMarker', { num: i }, `--- Page ${i} ---`)}\n` + pageStr;
            }

            const docName = fileName || t('tools.pdfViewer.fallbackDocName', null, 'document');
            const prompt = `${t('tools.pdfViewer.summaryPrompt', { fileName: docName }, `Please provide a concise, high-level summary and key takeaways of this PDF document (${docName}):`)}\n\n${fullText.slice(0, 4500)}`;

            setChatInput(prompt);
            setRightPanelTab('ai');
            setIsRightPanelOpen(true);
            showToast(t('tools.pdfViewer.openedAiToast', null, 'Opened in Qu-AI Panel with document text!'));
        } catch (e) {
            showToast(t('tools.pdfViewer.extractErrorToast', { error: e.message }, 'Failed to extract text: ' + e.message), 'error');
        }
    };

    const handleRevealFile = () => {
        const target = filePath || url;
        if (target && window.electronAPI?.showInFolder) {
            window.electronAPI.showInFolder(target);
            showToast(t('tools.pdfViewer.revealedToast', null, 'Revealed file in system folder'));
        } else if (target && window.electronAPI?.openExternal) {
            window.electronAPI.openExternal(target);
        }
    };

    const pageNumbers = useMemo(
        () => Array.from({ length: numPages }, (_, i) => i + 1),
        [numPages]
    );

    const rotatedBaseSize = useMemo(() => {
        return rotation % 180 === 0
            ? basePageSize
            : { width: basePageSize.height, height: basePageSize.width };
    }, [basePageSize, rotation]);

    const defaultScaledSize = useMemo(
        () => ({
            width: Math.floor(rotatedBaseSize.width * effectiveScale),
            height: Math.floor(rotatedBaseSize.height * effectiveScale)
        }),
        [rotatedBaseSize, effectiveScale]
    );

    return (
        <div
            className={`w-full h-full flex flex-col overflow-hidden font-sans ${
                isBright ? 'bg-zinc-100 text-zinc-900' : 'bg-[#0f1015] text-zinc-100'
            }`}
        >
            {/* Frosted Glass Toolbar */}
            <header
                className={`px-3.5 py-2 flex items-center justify-between gap-2 border-b backdrop-blur-2xl z-30 shrink-0 select-none ${
                    isBright ? 'bg-white/85 border-black/10' : 'bg-[#15161c]/85 border-white/10'
                }`}
            >
                {/* Left: Drawer toggle & Title */}
                <div className="flex items-center gap-2.5 min-w-0">
                    <button
                        onClick={() => setShowDrawer((v) => !v)}
                        title={t('tools.pdfViewer.toggleThumbnails', null, 'Toggle Pages & Outline Drawer')}
                        className={`p-1.5 rounded-xl border transition cursor-pointer ${
                            showDrawer
                                ? 'bg-accent text-black font-bold border-accent shadow-sm'
                                : isBright
                                ? 'bg-black/5 hover:bg-black/10 border-black/10'
                                : 'bg-white/5 hover:bg-white/10 border-white/10 text-white'
                        }`}
                    >
                        <Layout size={14} />
                    </button>

                    <div className="flex items-center gap-2 min-w-0">
                        <FileText size={15} className="text-rose-400 flex-shrink-0" />
                        <span
                            className="text-xs font-semibold truncate max-w-[160px] sm:max-w-xs"
                            title={fileName || t('tools.pdfViewer.fallbackName', null, 'PDF Document')}
                        >
                            {fileName || t('tools.pdfViewer.fallbackName', null, 'PDF Document')}
                        </span>
                        {numPages > 0 && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-accent/15 text-accent font-mono border border-accent/20 flex-shrink-0">
                                {numPages === 1
                                    ? t('tools.pdfViewer.pageSingular', { count: numPages }, `${numPages} page`)
                                    : t('tools.pdfViewer.pagePlural', { count: numPages }, `${numPages} pages`)}
                            </span>
                        )}
                    </div>
                </div>

                {/* Center: Page Navigation Dock */}
                {numPages > 0 && (
                    <div
                        className={`flex items-center gap-1.5 px-2 py-1 rounded-2xl border ${
                            isBright ? 'bg-black/[0.04] border-black/10' : 'bg-black/40 border-white/10'
                        }`}
                    >
                        <button
                            onClick={() => scrollToPage(currentPage - 1)}
                            disabled={currentPage <= 1}
                            title={t('tools.pdfViewer.prevPage', null, 'Previous Page (ArrowLeft)')}
                            className="p-1 rounded-lg hover:bg-white/10 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed transition"
                        >
                            <ChevronLeft size={14} />
                        </button>

                        <div className="flex items-center gap-1 text-xs font-mono">
                            <input
                                type="number"
                                min={1}
                                max={numPages}
                                value={currentPage}
                                onChange={(e) => {
                                    const val = parseInt(e.target.value, 10);
                                    if (val >= 1 && val <= numPages) scrollToPage(val);
                                }}
                                className={`w-10 text-center rounded-md py-0.5 outline-none font-bold ${
                                    isBright
                                        ? 'bg-white text-zinc-900 border border-black/10'
                                        : 'bg-white/10 text-white border border-white/15'
                                }`}
                            />
                            <span className="text-zinc-500">/</span>
                            <span>{numPages}</span>
                        </div>

                        <button
                            onClick={() => scrollToPage(currentPage + 1)}
                            disabled={currentPage >= numPages}
                            title={t('tools.pdfViewer.nextPage', null, 'Next Page (ArrowRight)')}
                            className="p-1 rounded-lg hover:bg-white/10 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed transition"
                        >
                            <ChevronRight size={14} />
                        </button>
                    </div>
                )}

                {/* Right: Zoom, Fit, Rotate, Theme, Search, Print, AI & External */}
                <div className="flex items-center gap-1.5 flex-shrink-0">
                    {/* Zoom Dock */}
                    <div
                        className={`flex items-center p-0.5 rounded-xl border text-xs ${
                            isBright ? 'bg-black/[0.04] border-black/10' : 'bg-white/5 border-white/10'
                        }`}
                    >
                        <button
                            onClick={handleZoomOut}
                            title="Zoom Out (Ctrl+-)"
                            className="p-1.5 rounded-lg hover:bg-white/10 transition cursor-pointer"
                        >
                            <ZoomOut size={13} />
                        </button>
                        <span className="px-1.5 font-mono text-[11px] font-semibold min-w-[42px] text-center">
                            {Math.round(effectiveScale * 100)}%
                        </span>
                        <button
                            onClick={handleZoomIn}
                            title="Zoom In (Ctrl+=)"
                            className="p-1.5 rounded-lg hover:bg-white/10 transition cursor-pointer"
                        >
                            <ZoomIn size={13} />
                        </button>
                    </div>

                    {/* Fit Width */}
                    <button
                        onClick={() => setFitMode(fitMode === 'width' ? 'custom' : 'width')}
                        title="Fit to Width"
                        className={`p-1.5 rounded-xl border transition cursor-pointer text-xs ${
                            fitMode === 'width'
                                ? 'bg-accent text-black font-bold border-accent shadow-sm'
                                : isBright
                                ? 'bg-black/5 hover:bg-black/10 border-black/10'
                                : 'bg-white/5 hover:bg-white/10 border-white/10'
                        }`}
                    >
                        <Maximize2 size={13} />
                    </button>

                    {/* Fit Page */}
                    <button
                        onClick={() => setFitMode(fitMode === 'page' ? 'custom' : 'page')}
                        title="Fit to Page"
                        className={`p-1.5 rounded-xl border transition cursor-pointer text-xs ${
                            fitMode === 'page'
                                ? 'bg-accent text-black font-bold border-accent shadow-sm'
                                : isBright
                                ? 'bg-black/5 hover:bg-black/10 border-black/10'
                                : 'bg-white/5 hover:bg-white/10 border-white/10'
                        }`}
                    >
                        <Minimize2 size={13} />
                    </button>

                    {/* Rotate */}
                    <button
                        onClick={handleRotate}
                        title={t('tools.pdfViewer.rotate', null, 'Rotate 90° Clockwise')}
                        className={`p-1.5 rounded-xl border transition cursor-pointer ${
                            isBright ? 'bg-black/5 hover:bg-black/10 border-black/10' : 'bg-white/5 hover:bg-white/10 border-white/10'
                        }`}
                    >
                        <RotateCw size={13} />
                    </button>

                    {/* 3 Reading Themes: Paper / Sepia / Dark Invert */}
                    <button
                        onClick={cycleReadingTheme}
                        title={`Reading Theme: ${READING_THEMES[readingTheme].label} (click to switch)`}
                        className={`px-2 py-1.5 rounded-xl border transition cursor-pointer flex items-center gap-1 text-[11px] font-medium ${
                            readingTheme === 'dark'
                                ? 'bg-indigo-600 text-white border-indigo-500 shadow-[0_0_12px_rgba(99,102,241,0.4)]'
                                : readingTheme === 'sepia'
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                : isBright
                                ? 'bg-black/5 hover:bg-black/10 border-black/10'
                                : 'bg-white/5 hover:bg-white/10 border-white/10'
                        }`}
                    >
                        {readingTheme === 'dark' ? (
                            <Moon size={12} />
                        ) : readingTheme === 'sepia' ? (
                            <BookOpen size={12} />
                        ) : (
                            <Sun size={12} />
                        )}
                        <span className="hidden lg:inline">{READING_THEMES[readingTheme].label}</span>
                    </button>

                    {/* Find in PDF */}
                    <button
                        onClick={() => {
                            setShowSearch((v) => !v);
                            setTimeout(() => searchInputRef.current?.focus(), 20);
                        }}
                        title="Find in PDF (Ctrl+F)"
                        className={`p-1.5 rounded-xl border transition cursor-pointer ${
                            showSearch
                                ? 'bg-accent text-black border-accent'
                                : isBright
                                ? 'bg-black/5 hover:bg-black/10 border-black/10'
                                : 'bg-white/5 hover:bg-white/10 border-white/10'
                        }`}
                    >
                        <Search size={13} />
                    </button>

                    {/* Print */}
                    <button
                        onClick={handlePrint}
                        title="Print PDF"
                        className={`p-1.5 rounded-xl border transition cursor-pointer ${
                            isBright ? 'bg-black/5 hover:bg-black/10 border-black/10' : 'bg-white/5 hover:bg-white/10 border-white/10'
                        }`}
                    >
                        <Printer size={13} />
                    </button>

                    {/* AI Summarize */}
                    <button
                        onClick={handleSummarizeWithAI}
                        className="px-2.5 py-1.5 rounded-xl bg-accent text-black font-bold text-xs flex items-center gap-1.5 shadow-md shadow-accent/20 hover:scale-105 active:scale-95 transition cursor-pointer"
                    >
                        <Sparkles size={12} />
                        <span className="hidden md:inline">{t('tools.pdfViewer.summarize', null, 'Ask QBrowse AI')}</span>
                    </button>

                    {/* Open External / Reveal */}
                    <button
                        onClick={handleRevealFile}
                        title={t('tools.pdfViewer.revealTitle', null, 'Open External / Show in Folder')}
                        className={`p-1.5 rounded-xl border transition cursor-pointer ${
                            isBright ? 'bg-black/5 hover:bg-black/10 border-black/10' : 'bg-white/5 hover:bg-white/10 border-white/10'
                        }`}
                    >
                        <ExternalLink size={13} />
                    </button>
                </div>
            </header>

            {/* Viewer Body */}
            <div className="flex-1 min-h-0 flex overflow-hidden relative">
                {/* Floating Liquid Glass Find Bar (Ctrl+F) */}
                {showSearch && (
                    <div
                        className={`absolute top-3 right-5 z-40 flex items-center gap-1.5 px-3 py-1.5 rounded-2xl border backdrop-blur-2xl shadow-2xl ${
                            isBright
                                ? 'bg-white/85 border-black/15 text-zinc-900'
                                : 'bg-[#171821]/85 border-white/15 text-white'
                        }`}
                    >
                        <Search size={13} className="text-accent flex-shrink-0" />
                        <input
                            ref={searchInputRef}
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    goToMatch(e.shiftKey ? -1 : 1);
                                } else if (e.key === 'Escape') {
                                    setShowSearch(false);
                                }
                            }}
                            placeholder="Find in PDF..."
                            className={`w-44 text-xs bg-transparent outline-none ${
                                isBright ? 'placeholder:text-zinc-400' : 'placeholder:text-zinc-500'
                            }`}
                        />
                        <span className="text-[10px] font-mono text-zinc-400 min-w-[44px] text-right">
                            {isSearching
                                ? '...'
                                : searchMatches.length > 0
                                ? `${activeMatchIdx + 1}/${searchMatches.length}`
                                : searchQuery
                                ? '0/0'
                                : ''}
                        </span>
                        <button
                            onClick={() => goToMatch(-1)}
                            disabled={searchMatches.length === 0}
                            title="Previous Match (Shift+Enter)"
                            className="p-1 rounded-lg hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                        >
                            <ChevronUp size={13} />
                        </button>
                        <button
                            onClick={() => goToMatch(1)}
                            disabled={searchMatches.length === 0}
                            title="Next Match (Enter)"
                            className="p-1 rounded-lg hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                        >
                            <ChevronDown size={13} />
                        </button>
                        <button
                            onClick={() => {
                                setShowSearch(false);
                                setSearchQuery('');
                            }}
                            title="Close (Esc)"
                            className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
                        >
                            <X size={13} />
                        </button>
                    </div>
                )}

                {/* Collapsible Left Drawer: Thumbnails & Document Outline */}
                {showDrawer && (
                    <aside
                        className={`w-60 border-r flex flex-col overflow-hidden z-20 shrink-0 select-none ${
                            isBright
                                ? 'bg-white/75 border-black/10'
                                : 'bg-[#121318]/90 border-white/10 backdrop-blur-xl'
                        }`}
                    >
                        <div className={`p-2 border-b flex gap-1 ${isBright ? 'border-black/10' : 'border-white/10'}`}>
                            <button
                                type="button"
                                onClick={() => setDrawerTab('thumbnails')}
                                className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                                    drawerTab === 'thumbnails'
                                        ? 'bg-accent text-black shadow-sm'
                                        : isBright
                                        ? 'text-zinc-600 hover:bg-black/5'
                                        : 'text-zinc-400 hover:bg-white/5'
                                }`}
                            >
                                <Layout size={12} />
                                <span>Pages</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setDrawerTab('outline')}
                                className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                                    drawerTab === 'outline'
                                        ? 'bg-accent text-black shadow-sm'
                                        : isBright
                                        ? 'text-zinc-600 hover:bg-black/5'
                                        : 'text-zinc-400 hover:bg-white/5'
                                }`}
                            >
                                <ListTree size={12} />
                                <span>Outline</span>
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto p-3 custom-scrollbar">
                            {drawerTab === 'thumbnails' ? (
                                <div className="space-y-3">
                                    {pageNumbers.map((pageNum) => (
                                        <div
                                            key={pageNum}
                                            onClick={() => scrollToPage(pageNum)}
                                            className={`p-2 rounded-xl border text-center transition cursor-pointer flex flex-col items-center gap-1.5 ${
                                                currentPage === pageNum
                                                    ? 'border-accent bg-accent/10 shadow-[0_0_15px_var(--accent-20)]'
                                                    : isBright
                                                    ? 'border-black/10 hover:bg-black/5'
                                                    : 'border-white/5 hover:bg-white/5'
                                            }`}
                                        >
                                            {pageThumbnails[pageNum] ? (
                                                <img
                                                    src={pageThumbnails[pageNum]}
                                                    alt={`Page ${pageNum}`}
                                                    className="w-full h-auto rounded shadow-sm"
                                                />
                                            ) : (
                                                <div className="w-full h-28 bg-white/5 rounded flex items-center justify-center text-zinc-500 text-xs font-mono">
                                                    {pageNum}
                                                </div>
                                            )}
                                            <span className="text-[11px] font-mono font-medium">
                                                {t('tools.pdfViewer.pageNum', { num: pageNum }, `Page ${pageNum}`)}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            ) : outline.length > 0 ? (
                                <OutlineTree
                                    items={outline}
                                    onSelectDest={handleOutlineSelect}
                                    isBright={isBright}
                                />
                            ) : (
                                <div className="h-full flex flex-col items-center justify-center text-center px-3 py-8 text-zinc-500 gap-2">
                                    <ListTree size={22} className="opacity-40" />
                                    <p className="text-xs">No bookmarks or outline found in this PDF.</p>
                                </div>
                            )}
                        </div>
                    </aside>
                )}

                {/* Continuous Vertical Scroll Canvas Container */}
                <main
                    ref={containerRef}
                    tabIndex={0}
                    className="flex-1 min-h-0 overflow-y-auto overflow-x-auto outline-none custom-scrollbar p-6 select-text"
                >
                    {loading ? (
                        <div className="h-full flex flex-col items-center justify-center gap-3 text-zinc-400">
                            <Loader2 size={32} className="animate-spin text-accent" />
                            <p className="text-xs font-medium">
                                {t('tools.pdfViewer.loading', null, 'Rendering PDF with PDF.js...')}
                            </p>
                        </div>
                    ) : error ? (
                        <div className="m-auto max-w-md p-6 rounded-3xl border border-red-500/20 bg-red-500/10 text-center space-y-3">
                            <AlertCircle size={28} className="text-red-400 mx-auto" />
                            <h3 className="text-sm font-bold text-white">
                                {t('tools.pdfViewer.errorTitle', null, 'Failed to Open Document')}
                            </h3>
                            <p className="text-xs text-zinc-400">{error}</p>
                        </div>
                    ) : (
                        <div className="flex flex-col items-center gap-5 pb-10">
                            {pageNumbers.map((pageNum) => (
                                <PdfPageView
                                    key={pageNum}
                                    pdfDoc={pdfDoc}
                                    pageNum={pageNum}
                                    shouldRender={visiblePages.has(pageNum)}
                                    effectiveScale={effectiveScale}
                                    rotation={rotation}
                                    defaultSize={defaultScaledSize}
                                    readingTheme={readingTheme}
                                    searchQuery={showSearch ? searchQuery : ''}
                                    pageMatches={matchesByPage.get(pageNum)}
                                    activeMatchId={activeMatch?.id}
                                    registerPageRef={registerPageRef}
                                    onMeasuredSize={pageNum === 1 ? setBasePageSize : undefined}
                                />
                            ))}
                        </div>
                    )}
                </main>
            </div>
        </div>
    );
}
