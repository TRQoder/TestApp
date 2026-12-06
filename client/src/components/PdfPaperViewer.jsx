import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { fetchPdfBytes } from '../api/client';

if (pdfjsLib.GlobalWorkerOptions.workerSrc !== pdfWorkerUrl) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

const MIN_ZOOM = 0.6;
const MAX_ZOOM = 2.6;
const ZOOM_STEP = 0.2;

const clampZoom = (val) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(val * 100) / 100));

function PdfPageCanvas({
  pdfDoc,
  pageNumber,
  renderScale,
  cssWidth,
  cssHeight,
  isNearViewport,
}) {
  const canvasRef = useRef(null);
  const renderTaskRef = useRef(null);
  const [pageError, setPageError] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!pdfDoc || !canvas || !isNearViewport || renderScale <= 0) {
      return undefined;
    }

    let cancelled = false;
    setPageError(false);

    (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: renderScale });
        const context = canvas.getContext('2d', { alpha: false });
        if (!context) return;

        canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
        canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {
            // Ignore prior cancellation
          }
        }

        const task = page.render({
          canvasContext: context,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        });
        renderTaskRef.current = task;
        await task.promise;
      } catch (err) {
        if (
          !cancelled &&
          err?.name !== 'RenderingCancelledException' &&
          err?.name !== 'AbortException'
        ) {
          setPageError(true);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // Ignore cancellation
        }
      }
    };
  }, [isNearViewport, pageNumber, pdfDoc, renderScale]);

  return (
    <div
      className="relative bg-white shadow-sm border border-light-outline-variant rounded-sm overflow-hidden mx-auto shrink-0 flex items-center justify-center"
      style={{
        width: `${Math.max(120, Math.floor(cssWidth))}px`,
        height: `${Math.max(160, Math.floor(cssHeight))}px`,
      }}
    >
      {isNearViewport ? (
        pageError ? (
          <div className="p-4 text-center font-body text-body-sm text-light-error">
            Unable to render page {pageNumber}.
          </div>
        ) : (
          <canvas ref={canvasRef} className="block" />
        )
      ) : (
        <span className="font-mono text-mono-sm text-light-outline tabular-nums">
          Page {pageNumber}
        </span>
      )}
    </div>
  );
}

function PdfPaperViewerBase({
  pdfUrl = '',
  localFile = null,
  title = 'Question paper PDF',
  className = '',
  compact = false,
}) {
  const scrollContainerRef = useRef(null);
  const pageRefs = useRef(new Map());
  const pinchStateRef = useRef({ active: false, startDist: 0, startZoom: 1, previewScale: 1 });
  const zoomFactorRef = useRef(1);

  const [pdfDoc, setPdfDoc] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [basePageSize, setBasePageSize] = useState({ width: 595, height: 842 });
  const [pageSizes, setPageSizes] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [containerWidth, setContainerWidth] = useState(600);
  const [zoomFactor, setZoomFactor] = useState(1);
  const [pinchPreviewScale, setPinchPreviewScale] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [canRetry, setCanRetry] = useState(true);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    zoomFactorRef.current = zoomFactor;
  }, [zoomFactor]);

  // Measure available width inside scroll viewport without triggering resets on height drags
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;

    let rafId = 0;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const nextWidth = Math.floor(entry.contentRect.width);
      if (nextWidth > 60) {
        cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          setContainerWidth((prev) => (Math.abs(prev - nextWidth) > 4 ? nextWidth : prev));
        });
      }
    });

    observer.observe(el);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [isFullscreen]);

  // Load PDF bytes once per pdfUrl / localFile / explicit retry
  useEffect(() => {
    if (!pdfUrl && !localFile) {
      setPdfDoc(null);
      setNumPages(0);
      setLoading(false);
      setErrorMsg('No PDF file provided.');
      setCanRetry(false);
      return undefined;
    }

    const abortController = new AbortController();
    let activeLoadingTask = null;
    let cancelled = false;

    const destroyTaskSafely = (task) => {
      if (task && typeof task.destroy === 'function') {
        Promise.resolve(task.destroy()).catch(() => {});
      }
    };

    setLoading(true);
    setErrorMsg('');
    setCanRetry(true);
    setPdfDoc(null);
    setNumPages(0);
    setPageSizes([]);

    (async () => {
      try {
        let bytes;
        if (localFile) {
          const buf = await localFile.arrayBuffer();
          bytes = new Uint8Array(buf);
        } else {
          bytes = await fetchPdfBytes(pdfUrl, { signal: abortController.signal, timeoutMs: 45000 });
        }

        if (cancelled) return;

        const loadingTask = pdfjsLib.getDocument({
          data: bytes,
          cMapPacked: true,
        });
        activeLoadingTask = loadingTask;

        const doc = await loadingTask.promise;
        if (cancelled) {
          destroyTaskSafely(loadingTask);
          return;
        }

        const firstPage = await doc.getPage(1);
        const firstVp = firstPage.getViewport({ scale: 1 });
        if (cancelled) {
          destroyTaskSafely(loadingTask);
          return;
        }

        setBasePageSize({ width: firstVp.width, height: firstVp.height });

        // Collect aspect ratios for all pages (fast metadata read)
        const sizes = [];
        for (let p = 1; p <= doc.numPages; p += 1) {
          if (p === 1) {
            sizes.push({ width: firstVp.width, height: firstVp.height });
          } else {
            const pg = await doc.getPage(p);
            const vp = pg.getViewport({ scale: 1 });
            sizes.push({ width: vp.width, height: vp.height });
          }
          if (cancelled) {
            destroyTaskSafely(loadingTask);
            return;
          }
        }

        setPageSizes(sizes);
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setCurrentPage(1);
        setPageInput('1');
      } catch (err) {
        if (cancelled || err?.name === 'AbortError') return;
        if (err?.name === 'PasswordException') {
          setErrorMsg('This PDF is password-protected and cannot be displayed.');
          setCanRetry(false);
        } else if (err?.name === 'InvalidPDFException' || err?.name === 'FormatError') {
          setErrorMsg('This PDF file appears corrupted or invalid.');
          setCanRetry(false);
        } else if (err?.status === 403 || err?.status === 404) {
          setErrorMsg(err.message || 'Question paper PDF is unavailable.');
          setCanRetry(false);
        } else {
          setErrorMsg(
            err?.message || 'Unable to load the question paper. Check your connection and retry.'
          );
          setCanRetry(true);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      abortController.abort();
      destroyTaskSafely(activeLoadingTask);
    };
  }, [localFile, pdfUrl, reloadNonce]);

  const fitScale = useMemo(() => {
    const usableWidth = Math.max(240, containerWidth - 24);
    return usableWidth / Math.max(1, basePageSize.width);
  }, [basePageSize.width, containerWidth]);

  const effectiveScale = fitScale * zoomFactor;

  const updateCurrentPageFromScroll = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container || numPages === 0) return;

    const containerTop = container.scrollTop;
    const viewportMid = containerTop + container.clientHeight * 0.35;

    let closestPage = 1;
    let smallestDist = Number.POSITIVE_INFINITY;

    for (let p = 1; p <= numPages; p += 1) {
      const node = pageRefs.current.get(p);
      if (!node) continue;
      const top = node.offsetTop;
      const bottom = top + node.offsetHeight;
      if (viewportMid >= top && viewportMid <= bottom) {
        closestPage = p;
        break;
      }
      const dist = Math.abs(top - viewportMid);
      if (dist < smallestDist) {
        smallestDist = dist;
        closestPage = p;
      }
    }

    setCurrentPage(closestPage);
    setPageInput(String(closestPage));
  }, [numPages]);

  const jumpToPage = useCallback(
    (targetPage) => {
      if (numPages === 0) return;
      const clamped = Math.min(numPages, Math.max(1, targetPage));
      const node = pageRefs.current.get(clamped);
      const container = scrollContainerRef.current;
      if (node && container) {
        container.scrollTo({
          top: Math.max(0, node.offsetTop - 8),
          behavior: 'smooth',
        });
      }
      setCurrentPage(clamped);
      setPageInput(String(clamped));
    },
    [numPages]
  );

  const handlePageInputSubmit = (e) => {
    e.preventDefault();
    const parsed = Number.parseInt(pageInput, 10);
    if (Number.isInteger(parsed)) {
      jumpToPage(parsed);
    } else {
      setPageInput(String(currentPage));
    }
  };

  // Pinch-to-zoom touch handlers
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return undefined;

    const getDistance = (t1, t2) => Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const onTouchStart = (e) => {
      if (e.touches.length === 2) {
        const dist = getDistance(e.touches[0], e.touches[1]);
        if (dist > 10) {
          pinchStateRef.current = {
            active: true,
            startDist: dist,
            startZoom: zoomFactorRef.current,
            previewScale: 1,
          };
        }
      }
    };

    const onTouchMove = (e) => {
      if (pinchStateRef.current.active && e.touches.length === 2) {
        e.preventDefault();
        const dist = getDistance(e.touches[0], e.touches[1]);
        const ratio = dist / Math.max(10, pinchStateRef.current.startDist);
        const clampedRatio =
          clampZoom(pinchStateRef.current.startZoom * ratio) / pinchStateRef.current.startZoom;
        pinchStateRef.current.previewScale = clampedRatio;
        setPinchPreviewScale(clampedRatio);
      }
    };

    const onTouchEnd = (e) => {
      if (pinchStateRef.current.active && e.touches.length < 2) {
        const nextZoom = clampZoom(
          pinchStateRef.current.startZoom * pinchStateRef.current.previewScale
        );
        pinchStateRef.current.active = false;
        pinchStateRef.current.previewScale = 1;
        setPinchPreviewScale(1);
        setZoomFactor(nextZoom);
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, []);

  // Escape key exits fullscreen
  useEffect(() => {
    if (!isFullscreen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen]);

  const wrapperClasses = isFullscreen
    ? 'fixed inset-0 z-40 bg-light-surface-dim flex flex-col'
    : `flex flex-col bg-light-surface-dim border border-light-outline-variant rounded-md overflow-hidden ${className}`;

  return (
    <div className={wrapperClasses} aria-label={title}>
      {/* Compact PDF Toolbar */}
      <div
        className={`bg-light-surface border-b border-light-outline-variant flex items-center justify-between gap-1.5 shrink-0 ${
          compact ? 'px-2 py-1.5' : 'px-3 py-2'
        }`}
      >
        {/* Page Navigation */}
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            disabled={!pdfDoc || currentPage <= 1}
            onClick={() => jumpToPage(currentPage - 1)}
            aria-label="Previous PDF page"
            className="w-8 h-8 inline-flex items-center justify-center rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-40"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              chevron_left
            </span>
          </button>

          <form onSubmit={handlePageInputSubmit} className="flex items-center gap-1">
            <input
              type="text"
              inputMode="numeric"
              aria-label="Current PDF page"
              disabled={!pdfDoc}
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={() => {
                const parsed = Number.parseInt(pageInput, 10);
                if (Number.isInteger(parsed)) {
                  jumpToPage(parsed);
                } else {
                  setPageInput(String(currentPage));
                }
              }}
              className="w-10 h-8 px-1 text-center rounded border border-light-outline-variant bg-light-surface-container-lowest font-mono text-mono-sm text-light-on-surface tabular-nums focus:outline-none focus:border-light-primary"
            />
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              / {numPages || '—'}
            </span>
          </form>

          <button
            type="button"
            disabled={!pdfDoc || currentPage >= numPages}
            onClick={() => jumpToPage(currentPage + 1)}
            aria-label="Next PDF page"
            className="w-8 h-8 inline-flex items-center justify-center rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-40"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              chevron_right
            </span>
          </button>
        </div>

        {/* Zoom + Fullscreen Controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={!pdfDoc || zoomFactor <= MIN_ZOOM}
            onClick={() => setZoomFactor((z) => clampZoom(z - ZOOM_STEP))}
            aria-label="Zoom out"
            className="w-8 h-8 inline-flex items-center justify-center rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-40"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              remove
            </span>
          </button>

          <button
            type="button"
            disabled={!pdfDoc}
            onClick={() => setZoomFactor(1)}
            title="Reset zoom to fit width"
            className="h-8 px-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-mono text-mono-sm text-light-on-surface tabular-nums hover:bg-light-surface-container-low disabled:opacity-40"
          >
            {Math.round(zoomFactor * pinchPreviewScale * 100)}%
          </button>

          <button
            type="button"
            disabled={!pdfDoc || zoomFactor >= MAX_ZOOM}
            onClick={() => setZoomFactor((z) => clampZoom(z + ZOOM_STEP))}
            aria-label="Zoom in"
            className="w-8 h-8 inline-flex items-center justify-center rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-40"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              add
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            aria-label={isFullscreen ? 'Exit fullscreen PDF' : 'View PDF fullscreen'}
            className="w-8 h-8 inline-flex items-center justify-center rounded border border-light-outline-variant bg-light-primary-tint text-light-primary hover:bg-light-surface-container"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              {isFullscreen ? 'fullscreen_exit' : 'fullscreen'}
            </span>
          </button>
        </div>
      </div>

      {/* Scrollable PDF Pages Viewport */}
      <div
        ref={scrollContainerRef}
        onScroll={updateCurrentPageFromScroll}
        className="flex-1 min-h-0 overflow-auto overscroll-contain p-3"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        {loading ? (
          <div className="h-full min-h-[200px] flex flex-col items-center justify-center gap-2 text-center p-4">
            <div className="w-7 h-7 rounded-full border-2 border-light-primary border-t-transparent animate-spin" />
            <span className="font-body text-body-md text-light-on-surface-variant">
              Loading question paper...
            </span>
          </div>
        ) : errorMsg ? (
          <div className="h-full min-h-[200px] flex flex-col items-center justify-center gap-3 text-center p-4">
            <span className="material-symbols-outlined text-headline-md text-light-error" aria-hidden="true">
              picture_as_pdf
            </span>
            <p className="font-body text-body-md text-light-on-surface max-w-sm">{errorMsg}</p>
            {canRetry && (
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="min-h-[40px] px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container"
              >
                Retry loading PDF
              </button>
            )}
          </div>
        ) : (
          <div
            className="w-fit min-w-full flex flex-col items-center gap-3 origin-top-left"
            style={
              pinchPreviewScale !== 1
                ? { transform: `scale(${pinchPreviewScale})` }
                : undefined
            }
          >
            {pageSizes.map((sz, idx) => {
              const pNum = idx + 1;
              const cssWidth = sz.width * effectiveScale;
              const cssHeight = sz.height * effectiveScale;
              const isNearViewport = Math.abs(pNum - currentPage) <= 3;

              return (
                <div
                  key={pNum}
                  ref={(node) => {
                    if (node) {
                      pageRefs.current.set(pNum, node);
                    } else {
                      pageRefs.current.delete(pNum);
                    }
                  }}
                >
                  <PdfPageCanvas
                    pdfDoc={pdfDoc}
                    pageNumber={pNum}
                    renderScale={effectiveScale}
                    cssWidth={cssWidth}
                    cssHeight={cssHeight}
                    isNearViewport={isNearViewport}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

const PdfPaperViewer = memo(PdfPaperViewerBase);
export default PdfPaperViewer;
