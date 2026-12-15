'use strict';

module.exports = function initReaderDetector(ctx) {
    const { ipcRenderer } = ctx;

    // --- FAST ARTICLE / READER MODE DETECTION OBSERVER ---
    function checkReaderStatus() {
        try {
            if (!document || !document.body) return;
            
            // Exclude root homepages
            const path = window.location.pathname;
            if (path === '/' || path === '') {
                ipcRenderer.sendToHost('qbrowse-reader-available', false);
                return;
            }

            const unlikelyCandidates = /-ad-|ai2html|banner|breadcrumbs|combx|comment|community|cover-wrap|disqus|extra|footer|gdpr|header|legends|menu|related|remark|replies|rss|shoutbox|sidebar|skyscraper|social|sponsor|supplemental|ad-break|agegate|pagination|pager|popup|yom-remote/i;
            const okMaybeItsACandidate = /and|article|body|column|content|main|shadow/i;

            const isNodeVisible = (node) => {
                return (
                    (!node.style || node.style.display !== 'none') &&
                    !node.hasAttribute('hidden') &&
                    (!node.hasAttribute('aria-hidden') || node.getAttribute('aria-hidden') !== 'true')
                );
            };

            const nodes = Array.from(document.querySelectorAll('p, pre, article, [itemprop="articleBody"]'));
            let score = 0;
            const minContentLength = 120;
            const minScore = 20;

            for (const node of nodes) {
                if (!isNodeVisible(node)) continue;

                const matchString = (node.className || '') + ' ' + (node.id || '');
                if (unlikelyCandidates.test(matchString) && !okMaybeItsACandidate.test(matchString)) {
                    continue;
                }

                if (node.closest('nav, footer, header, .nav, .footer, .sidebar, #comments, .comments, [role="navigation"], [role="banner"], [role="contentinfo"]')) {
                    continue;
                }

                if (node.matches('li p, [role="listitem"] p')) {
                    continue;
                }

                const links = node.querySelectorAll('a');
                let linkLength = 0;
                links.forEach(a => { linkLength += (a.textContent || '').trim().length; });
                const totalText = (node.textContent || '').trim();
                if (totalText.length < minContentLength) {
                    continue;
                }
                if (linkLength / totalText.length > 0.5) {
                    continue;
                }

                score += Math.sqrt(totalText.length - minContentLength);
                if (score > minScore) {
                    ipcRenderer.sendToHost('qbrowse-reader-available', true);
                    return;
                }
            }

            ipcRenderer.sendToHost('qbrowse-reader-available', false);
        } catch (_) {}
    }

    if (typeof window !== 'undefined' && window === window.top) {
        let readerCheckTimer = null;
        function scheduleReaderCheck(delay = 250) {
            if (readerCheckTimer) clearTimeout(readerCheckTimer);
            readerCheckTimer = setTimeout(checkReaderStatus, delay);
        }

        window.addEventListener('DOMContentLoaded', () => {
            scheduleReaderCheck(300);
        });
        window.addEventListener('load', () => {
            scheduleReaderCheck(1200);
        });

        try {
            const origPushState = history.pushState;
            history.pushState = function() {
                const ret = origPushState.apply(this, arguments);
                scheduleReaderCheck(250);
                return ret;
            };
            const origReplaceState = history.replaceState;
            history.replaceState = function() {
                const ret = origReplaceState.apply(this, arguments);
                scheduleReaderCheck(250);
                return ret;
            };
            window.addEventListener('popstate', () => {
                scheduleReaderCheck(250);
            });
        } catch (_) {}
    }

};
