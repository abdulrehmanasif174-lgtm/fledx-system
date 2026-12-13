import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Loader2,
  Maximize2,
  RotateCw,
  ShieldCheck,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { fetchFileServerMeta, fetchSecureFileBlobWithMeta, type FileServerMeta } from '../services/fledxClient.ts';
import StatusBadge from './StatusBadge.tsx';
import { formatDaysRemainingLabel } from '../utils/statusConfig.ts';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface MulkiyaDocumentViewerProps {
  fileId: string;
  scope: 'rider' | 'admin' | 'mechanic' | 'oil-mechanic';
  title: string;
  subtitle?: string;
  expiryDate?: string;
  expiryStatus?: string;
  daysRemaining?: number | null;
  allowDownload?: boolean;
  onClose: () => void;
}

export default function MulkiyaDocumentViewer({
  fileId,
  scope,
  title,
  subtitle,
  expiryDate,
  expiryStatus,
  daysRemaining,
  allowDownload = true,
  onClose,
}: MulkiyaDocumentViewerProps) {
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const [blobUrl, setBlobUrl] = useState('');
  const [mimeType, setMimeType] = useState('');
  const [fileName, setFileName] = useState('');
  const [serverMeta, setServerMeta] = useState<FileServerMeta | null>(null);

  const [zoom, setZoom] = useState(1); // 0.5 to 3.0
  const [rotation, setRotation] = useState(0); // 0, 90, 180, 270
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [renderingPages, setRenderingPages] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const pageRefs = useRef<Array<HTMLDivElement | null>>([]);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1);
  const [containerWidth, setContainerWidth] = useState<number>(800);

  // Measure viewport width for responsive Fit-Width rendering
  useEffect(() => {
    const updateWidth = () => {
      if (viewportRef.current) {
        setContainerWidth(Math.max(280, viewportRef.current.clientWidth - 32));
      }
    };
    updateWidth();
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Lock body scroll & Escape key to close
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const isPdf =
    mimeType.toLowerCase().includes('pdf') || fileName.toLowerCase().endsWith('.pdf');

  // Load authorized file securely
  useEffect(() => {
    let active = true;
    let objectUrl = '';

    setLoading(true);
    setError('');
    setBlobUrl('');
    setNumPages(0);
    setCurrentPage(1);
    setZoom(1);
    setRotation(0);
    setServerMeta(null);

    fetchFileServerMeta(fileId, scope)
      .then((m) => {
        if (active && m) setServerMeta(m);
      })
      .catch(() => {});

    fetchSecureFileBlobWithMeta(fileId, scope)
      .then(async (meta) => {
        if (!active) {
          URL.revokeObjectURL(meta.blobUrl);
          return;
        }
        objectUrl = meta.blobUrl;
        setBlobUrl(meta.blobUrl);
        setMimeType(meta.mimeType || 'application/octet-stream');
        setFileName(meta.fileName || `${fileId}`);

        const pdfCheck =
          meta.mimeType.toLowerCase().includes('pdf') ||
          String(meta.fileName || '').toLowerCase().endsWith('.pdf');

        if (pdfCheck) {
          const loadingTask = pdfjsLib.getDocument({ url: meta.blobUrl });
          const doc = await loadingTask.promise;
          if (!active) {
            await (doc as unknown as { destroy?: () => Promise<void> }).destroy?.();
            return;
          }
          pdfDocRef.current = doc;
          setNumPages(doc.numPages);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load protected document.');
        setLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      if (pdfDocRef.current) {
        (pdfDocRef.current as unknown as { destroy?: () => Promise<void> }).destroy?.().catch(() => {});
        pdfDocRef.current = null;
      }
    };
  }, [fileId, scope]);

  // Render all PDF pages to crisp canvases whenever doc, zoom, rotation, or viewport width changes
  const renderPdfPages = useCallback(async () => {
    const doc = pdfDocRef.current;
    if (!doc || !isPdf || numPages <= 0) return;
    setRenderingPages(true);
    try {
      const targetFitWidth = Math.min(Math.max(containerWidth, 280), 960);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      for (let p = 1; p <= doc.numPages; p++) {
        const holder = pageRefs.current[p - 1];
        if (!holder) continue;
        const page = await doc.getPage(p);
        const baseViewport = page.getViewport({ scale: 1, rotation });
        const fitScale = targetFitWidth / baseViewport.width;
        const cssScale = fitScale * zoom;
        const viewport = page.getViewport({ scale: cssScale, rotation });

        let canvas = holder.querySelector('canvas');
        if (!canvas) {
          canvas = document.createElement('canvas');
          holder.innerHTML = '';
          holder.appendChild(canvas);
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      }
    } catch {
      // Surface only if canvas render fails completely
    } finally {
      setRenderingPages(false);
    }
  }, [isPdf, numPages, zoom, rotation, containerWidth]);

  useEffect(() => {
    if (!loading && isPdf && numPages > 0) {
      renderPdfPages();
    }
  }, [loading, isPdf, numPages, renderPdfPages]);

  const handleScrollSync = () => {
    if (!isPdf || !viewportRef.current || numPages <= 1) return;
    const containerTop = viewportRef.current.scrollTop + 80;
    for (let i = 0; i < numPages; i++) {
      const el = pageRefs.current[i];
      if (!el) continue;
      if (el.offsetTop + el.offsetHeight > containerTop) {
        setCurrentPage(i + 1);
        break;
      }
    }
  };

  const jumpToPage = (pageNum: number) => {
    const clamped = Math.max(1, Math.min(numPages, pageNum));
    setCurrentPage(clamped);
    const el = pageRefs.current[clamped - 1];
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDistRef.current = Math.hypot(dx, dy);
      pinchStartZoomRef.current = zoom;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartDistRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / pinchStartDistRef.current;
      const next = Math.min(3, Math.max(0.5, Number((pinchStartZoomRef.current * ratio).toFixed(2))));
      setZoom(next);
    }
  };

  const handleTouchEnd = () => {
    pinchStartDistRef.current = null;
  };

  const handleAuthorizedDownload = async () => {
    setDownloading(true);
    try {
      const dl = await fetchSecureFileBlobWithMeta(fileId, scope, { download: true });
      const a = document.createElement('a');
      a.href = dl.blobUrl;
      a.download = dl.fileName || fileName || `${fileId}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(dl.blobUrl), 2500);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Download failed.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0A1424]/95 text-white flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Top Bar */}
      <div className="shrink-0 bg-[#102139] border-b border-white/10 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <div className="min-w-0">
            <div className="font-display font-bold text-sm sm:text-base text-white truncate">{title}</div>
            {subtitle && <div className="text-[11px] text-slate-300 font-mono-num truncate">{subtitle}</div>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {serverMeta && (
            <div
              className={`hidden md:inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-[11px] border ${
                serverMeta.driveFileId && serverMeta.driveAccess?.accessible !== false
                  ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                  : serverMeta.uploadError
                  ? 'bg-amber-500/15 border-amber-400/30 text-amber-200'
                  : 'bg-white/5 border-white/15 text-slate-300'
              }`}
              title={
                serverMeta.driveFileId
                  ? `Private Drive ID: ${serverMeta.driveFileId}`
                  : serverMeta.uploadError || 'Stored in encrypted private FLEDX vault'
              }
            >
              {serverMeta.driveFileId && serverMeta.driveAccess?.accessible !== false ? (
                <>
                  <ShieldCheck className="w-3.5 h-3.5 text-[#16C5AC] shrink-0" />
                  <span className="font-mono-num">
                    Private Drive · {serverMeta.driveFileId.slice(0, 12)}
                    {serverMeta.driveFileId.length > 12 ? '…' : ''}
                  </span>
                </>
              ) : (
                <>
                  <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>{serverMeta.uploadError ? 'Drive Sync Pending' : 'Private Vault'}</span>
                </>
              )}
              {serverMeta.uploadDate && (
                <span className="text-[10px] opacity-80 font-mono-num">· {serverMeta.uploadDate}</span>
              )}
            </div>
          )}

          {(expiryStatus || expiryDate) && (
            <div className="flex flex-wrap items-center gap-2 bg-white/5 border border-white/10 rounded-xl px-2.5 py-1.5">
              {expiryStatus && <StatusBadge status={expiryStatus} size="xs" />}
              {expiryDate && (
                <span className="text-[11px] text-slate-200 font-mono-num">
                  Exp: {expiryDate}
                  {daysRemaining !== undefined && daysRemaining !== null
                    ? ` (${formatDaysRemainingLabel(daysRemaining)})`
                    : ''}
                </span>
              )}
            </div>
          )}

          {serverMeta && !error && !loading && (
            <span className="sr-only">
              <CheckCircle2 className="w-3 h-3" />
              {serverMeta.fileName}
            </span>
          )}

          {allowDownload && (
            <button
              type="button"
              disabled={downloading || loading || Boolean(error)}
              onClick={handleAuthorizedDownload}
              className="min-h-11 px-3.5 rounded-xl bg-[#16C5AC] hover:bg-[#13b099] text-[#102139] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              <span>Download</span>
            </button>
          )}
        </div>
      </div>

      {/* Viewer Controls Bar */}
      <div className="shrink-0 bg-[#0F1E33] border-b border-white/10 px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
            className="min-h-9 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white inline-flex items-center gap-1"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Zoom Out</span>
          </button>
          <span className="px-2.5 py-1 rounded-lg bg-black/30 font-mono-num font-bold text-[#16C5AC] min-w-[54px] text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
            className="min-h-9 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white inline-flex items-center gap-1"
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Zoom In</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setRotation(0);
            }}
            className="min-h-9 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white inline-flex items-center gap-1"
            title="Fit to Width"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Fit</span>
          </button>
          <button
            type="button"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            className="min-h-9 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white inline-flex items-center gap-1"
            title="Rotate 90°"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Rotate</span>
          </button>
        </div>

        {isPdf && numPages > 0 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => jumpToPage(currentPage - 1)}
              className="min-h-9 px-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 font-mono-num text-slate-200">
              Page {currentPage} / {numPages}
            </span>
            <button
              type="button"
              disabled={currentPage >= numPages}
              onClick={() => jumpToPage(currentPage + 1)}
              className="min-h-9 px-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            {renderingPages && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#16C5AC] ml-1" />}
          </div>
        )}
      </div>

      {/* Main Scrollable & Zoomable Document Viewport */}
      <div
        ref={viewportRef}
        onScroll={handleScrollSync}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="flex-1 overflow-auto p-3 sm:p-6 flex flex-col items-center touch-pan-x touch-pan-y"
      >
        {loading && (
          <div className="my-auto flex flex-col items-center gap-3 text-slate-300">
            <Loader2 className="w-8 h-8 animate-spin text-[#16C5AC]" />
            <div className="text-sm font-medium">Loading secure original document...</div>
          </div>
        )}

        {!loading && error && (
          <div className="my-auto max-w-md w-full bg-red-950/60 border border-red-400/40 rounded-2xl p-6 text-center space-y-3">
            <AlertTriangle className="w-8 h-8 text-red-400 mx-auto" />
            <div className="font-display font-bold text-base text-white">Document Access Blocked</div>
            <p className="text-xs text-red-200 leading-relaxed">{error}</p>
            <button
              type="button"
              onClick={onClose}
              className="px-4 h-10 rounded-xl bg-white text-[#102139] text-xs font-bold"
            >
              Go Back
            </button>
          </div>
        )}

        {!loading && !error && isPdf && (
          <div className="space-y-4 w-full flex flex-col items-center">
            {Array.from({ length: numPages }).map((_, idx) => (
              <div
                key={`pdf-page-${idx + 1}`}
                ref={(el) => {
                  pageRefs.current[idx] = el;
                }}
                className="bg-white rounded-lg shadow-2xl overflow-hidden border border-white/10"
              />
            ))}
          </div>
        )}

        {!loading && !error && !isPdf && blobUrl && (
          <div className="my-auto flex items-center justify-center p-2">
            <img
              src={blobUrl}
              alt={title}
              className="block rounded-lg shadow-2xl bg-white transition-transform duration-150 origin-center"
              style={{
                width: `${Math.round(Math.min(Math.max(containerWidth, 280), 960) * zoom)}px`,
                maxWidth: 'none',
                height: 'auto',
                transform: `rotate(${rotation}deg)`,
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
