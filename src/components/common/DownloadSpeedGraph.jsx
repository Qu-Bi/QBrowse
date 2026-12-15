import React, { useId } from 'react';

function formatSpeed(bps) {
    const val = Math.max(0, Number(bps) || 0);
    if (val <= 0) return '0 B/s';
    if (val < 1024) return `${Math.round(val)} B/s`;
    if (val < 1048576) return `${(val / 1024).toFixed(0)} KB/s`;
    if (val < 1073741824) return `${(val / 1048576).toFixed(1)} MB/s`;
    return `${(val / 1073741824).toFixed(2)} GB/s`;
}

function buildSmoothPath(points, minY, maxY) {
    if (points.length === 0) return '';
    if (points.length === 1) return `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
    const clampY = (y) => Math.min(maxY, Math.max(minY, y));
    let d = `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i++) {
        const p0 = points[Math.max(0, i - 1)];
        const p1 = points[i];
        const p2 = points[i + 1];
        const p3 = points[Math.min(points.length - 1, i + 2)];
        const cp1x = p1.x + (p2.x - p0.x) / 6;
        const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
        const cp2x = p2.x - (p3.x - p1.x) / 6;
        const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);
        d += ` C${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
    }
    return d;
}

/**
 * High-refresh SVG throughput sparkline with gridlines, smooth Bezier curve, and scale telemetry.
 */
export default function DownloadSpeedGraph({
    samples = [],
    isPaused = false,
    isBright = false,
    height = 54,
    slots = 48,
    className = ''
}) {
    const gradId = useId().replace(/:/g, '');
    const raw = Array.isArray(samples) ? samples.map((v) => Math.max(0, Number(v) || 0)) : [];
    const padded = raw.length >= slots
        ? raw.slice(-slots)
        : [...new Array(slots - raw.length).fill(0), ...raw];

    const width = 240;
    const padTop = height >= 48 ? 14 : 10;
    const padBottom = 4;
    const innerH = Math.max(10, height - padTop - padBottom);

    const peakVal = Math.max(...padded, 0);
    const currentVal = padded[padded.length - 1] || 0;
    const scaleMax = Math.max(peakVal * 1.15, 10240);

    const points = padded.map((val, idx) => {
        const x = (idx / Math.max(1, padded.length - 1)) * width;
        const ratio = Math.min(1, Math.max(0, val / scaleMax));
        const y = padTop + innerH * (1 - ratio);
        return { x, y };
    });

    const linePath = buildSmoothPath(points, padTop, height - padBottom);
    const areaPath = `${linePath} L${width},${height} L0,${height} Z`;
    const last = points[points.length - 1] || { x: width, y: height - padBottom };
    const strokeColor = isPaused ? '#f59e0b' : 'var(--accent, #d4bc94)';
    const gridStroke = isBright ? 'rgba(0, 0, 0, 0.07)' : 'rgba(255, 255, 255, 0.08)';
    const labelColor = isBright ? 'text-zinc-500' : 'text-white/45';

    return (
        <div
            style={{ height: `${height}px` }}
            className={`relative w-full overflow-hidden rounded-xl border ${
                isBright ? 'bg-black/[0.03] border-black/[0.06]' : 'bg-black/30 border-white/[0.06]'
            } ${className}`}
        >
            <svg
                viewBox={`0 0 ${width} ${height}`}
                preserveAspectRatio="none"
                className="w-full h-full block"
            >
                <defs>
                    <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={strokeColor} stopOpacity={isPaused ? '0.28' : '0.38'} />
                        <stop offset="65%" stopColor={strokeColor} stopOpacity={isPaused ? '0.08' : '0.12'} />
                        <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
                    </linearGradient>
                </defs>

                {/* Vertical time gridlines */}
                {[0.2, 0.4, 0.6, 0.8].map((f) => (
                    <line
                        key={`vx-${f}`}
                        x1={(width * f).toFixed(1)}
                        y1="0"
                        x2={(width * f).toFixed(1)}
                        y2={height}
                        stroke={gridStroke}
                        strokeWidth="1"
                        strokeDasharray="2 3"
                    />
                ))}

                {/* Horizontal scale gridlines */}
                {[padTop, padTop + innerH * 0.5].map((yPos, idx) => (
                    <line
                        key={`hy-${idx}`}
                        x1="0"
                        y1={yPos.toFixed(1)}
                        x2={width}
                        y2={yPos.toFixed(1)}
                        stroke={gridStroke}
                        strokeWidth="1"
                        strokeDasharray="2 3"
                    />
                ))}

                <path d={areaPath} fill={`url(#${gradId})`} />
                <path
                    d={linePath}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
                <circle
                    cx={last.x}
                    cy={last.y}
                    r="4.5"
                    fill={strokeColor}
                    fillOpacity="0.25"
                />
                <circle
                    cx={last.x}
                    cy={last.y}
                    r="2.2"
                    fill={strokeColor}
                />
            </svg>

            {/* Telemetry Scale & Live Speed Labels */}
            <div className="pointer-events-none absolute inset-0 flex flex-col justify-between px-2 py-1">
                <div className="flex items-center justify-between gap-2">
                    <span className={`text-[9px] font-mono leading-none ${labelColor}`}>
                        {peakVal > 0 ? `Max ${formatSpeed(peakVal)}` : formatSpeed(scaleMax)}
                    </span>
                    <span
                        className={`text-[9.5px] font-mono font-bold leading-none px-1.5 py-0.5 rounded-md ${
                            isPaused
                                ? 'bg-amber-500/15 text-amber-400'
                                : (isBright ? 'bg-black/[0.06] text-zinc-800' : 'bg-black/45 text-accent')
                        }`}
                    >
                        {isPaused ? 'PAUSED' : formatSpeed(currentVal)}
                    </span>
                </div>
                {height >= 48 && (
                    <span className={`text-[8.5px] font-mono leading-none opacity-75 ${labelColor}`}>
                        {formatSpeed(scaleMax * 0.5)}
                    </span>
                )}
            </div>
        </div>
    );
}
