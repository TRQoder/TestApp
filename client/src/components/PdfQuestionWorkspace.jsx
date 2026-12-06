import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';

const PdfPaperViewer = lazy(() => import('./PdfPaperViewer'));

const LETTERS = ['A', 'B', 'C', 'D'];
const DEFAULT_MOBILE_PDF_PCT = 45;
const MIN_MOBILE_PDF_PCT = 22;
const MAX_MOBILE_PDF_PCT = 74;

export default function PdfQuestionWorkspace({
  mode = 'attempt',
  pdfUrl,
  headerLeft,
  headerRight,
  progressPercent = null,
  topNotice = null,
  summaryStrip = null,
  questions = [],
  currentIndex = 0,
  onSelectQuestion,
  answers = {},
  onSelectOption,
  onClearAnswer,
  onPrevious,
  onNext,
  onRequestSubmit,
  submitting = false,
}) {
  const isReview = mode === 'review';
  const safeQuestions = Array.isArray(questions) ? questions.filter(Boolean) : [];
  const totalCount = safeQuestions.length;
  const safeIndex = totalCount > 0 ? Math.min(Math.max(0, currentIndex), totalCount - 1) : 0;
  const currentQuestion = safeQuestions[safeIndex] || null;
  const isLastQuestion = totalCount > 0 && safeIndex >= totalCount - 1;

  const splitContainerRef = useRef(null);
  const navStripRef = useRef(null);
  const draggingRef = useRef(false);
  const [mobilePdfPct, setMobilePdfPct] = useState(DEFAULT_MOBILE_PDF_PCT);
  const [isDraggingDivider, setIsDraggingDivider] = useState(false);

  const answeredCount = isReview
    ? safeQuestions.filter((q) => Number.isInteger(q.selectedOptionIndex)).length
    : safeQuestions.filter((q) => Number.isInteger(answers[q.id])).length;

  const currentSelectedIdx = isReview
    ? currentQuestion?.selectedOptionIndex
    : currentQuestion
    ? answers[currentQuestion.id]
    : null;
  const hasCurrentSelection =
    Number.isInteger(currentSelectedIdx) && currentSelectedIdx >= 0 && currentSelectedIdx <= 3;

  // Keep the active question pill visible inside the mobile horizontal strip without shifting the page
  useEffect(() => {
    const strip = navStripRef.current;
    if (!strip || totalCount === 0) return;
    const activePill = strip.children[safeIndex];
    if (!activePill) return;
    const targetLeft = activePill.offsetLeft - strip.clientWidth / 2 + activePill.offsetWidth / 2;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    strip.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }, [safeIndex, totalCount]);

  // Mobile draggable divider handlers
  const updateHeightFromClientY = useCallback((clientY) => {
    const container = splitContainerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.height <= 0) return;
    const rawPct = ((clientY - rect.top) / rect.height) * 100;
    const clamped = Math.min(MAX_MOBILE_PDF_PCT, Math.max(MIN_MOBILE_PDF_PCT, Math.round(rawPct * 10) / 10));
    setMobilePdfPct(clamped);
  }, []);

  useEffect(() => {
    const onPointerMove = (e) => {
      if (!draggingRef.current) return;
      e.preventDefault();
      updateHeightFromClientY(e.clientY);
    };

    const onPointerUp = () => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      setIsDraggingDivider(false);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [updateHeightFromClientY]);

  const handleDividerPointerDown = (e) => {
    e.preventDefault();
    draggingRef.current = true;
    setIsDraggingDivider(true);
  };

  const handleDividerKeyDown = (e) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setMobilePdfPct((pct) => Math.max(MIN_MOBILE_PDF_PCT, pct - 4));
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setMobilePdfPct((pct) => Math.min(MAX_MOBILE_PDF_PCT, pct + 4));
    }
  };

  const getAttemptPillStyle = (q, idx) => {
    const isCurrent = idx === safeIndex;
    const isAnswered = Number.isInteger(answers[q.id]);
    if (isCurrent) {
      return 'bg-light-primary text-light-on-primary shadow-sm ring-2 ring-light-primary/25';
    }
    if (isAnswered) {
      return 'bg-light-primary-tint text-light-on-primary-tint border border-light-primary';
    }
    return 'bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant';
  };

  const getReviewPillStyle = (q, idx) => {
    const isCurrent = idx === safeIndex;
    if (q.status === 'correct') {
      return isCurrent
        ? 'bg-success text-on-success shadow-sm ring-2 ring-success/30'
        : 'bg-success-container text-on-success-container border border-success';
    }
    if (q.status === 'incorrect') {
      return isCurrent
        ? 'bg-light-error text-light-on-error shadow-sm ring-2 ring-light-error/30'
        : 'bg-light-error-container text-light-on-error-container border border-light-error';
    }
    return isCurrent
      ? 'bg-light-primary text-light-on-primary shadow-sm'
      : 'bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant';
  };

  const getReviewQuestionBadge = (q) => {
    if (!q) return null;
    if (q.status === 'correct') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm tabular-nums">
          Correct · {q.marksEarned} / {q.maxMarks} mark
        </span>
      );
    }
    if (q.status === 'incorrect') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm tabular-nums">
          Incorrect · {q.marksEarned} / {q.maxMarks} mark
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm tabular-nums">
        Skipped · 0 / {q.maxMarks} mark
      </span>
    );
  };

  return (
    <div className="h-dvh w-full max-w-full flex flex-col overflow-hidden bg-light-background">
      {/* Compact Sticky Exam / Review Header */}
      <header className="shrink-0 z-20 bg-light-surface border-b border-light-outline-variant pt-safe">
        <div className="w-full px-page-margin py-2 flex items-center justify-between gap-2">
          {headerLeft}
          <div className="flex items-center gap-2 shrink-0">
            {!isReview && onRequestSubmit && (
              <button
                type="button"
                disabled={submitting}
                onClick={onRequestSubmit}
                className="min-h-[36px] px-3 py-1.5 rounded bg-light-primary-tint text-light-on-primary-tint border border-light-outline-variant hover:bg-light-surface-container font-label text-label-md disabled:opacity-60 transition duration-state-change ease-state-change"
              >
                Submit
              </button>
            )}
            {headerRight}
          </div>
        </div>

        {progressPercent !== null && (
          <div className="w-full h-1 bg-light-surface-container">
            <div
              className="h-1 bg-gradient-to-r from-light-primary to-violet-accent transition-all duration-surface-enter ease-surface-enter"
              style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
            />
          </div>
        )}

        {/* Mobile Question Navigation Strip (Desktop shows palette grid in right panel too) */}
        <nav
          aria-label={isReview ? 'Question review navigation' : 'Question navigation'}
          className="lg:hidden px-page-margin py-1.5 border-t border-light-outline-variant/60 bg-light-surface-container-low"
        >
          <div ref={navStripRef} className="flex items-center gap-1.5 overflow-x-auto py-0.5">
            {safeQuestions.map((q, idx) => (
              <button
                key={q.id || q.questionId || idx}
                type="button"
                onClick={() => onSelectQuestion?.(idx)}
                aria-current={idx === safeIndex ? 'step' : undefined}
                aria-label={`Question ${idx + 1}${Number.isInteger(answers[q.id]) ? ', answered' : ''}`}
                className={`min-w-[36px] h-9 rounded-full font-mono text-mono-sm tabular-nums shrink-0 transition duration-state-change ease-state-change active:scale-95 ${
                  isReview ? getReviewPillStyle(q, idx) : getAttemptPillStyle(q, idx)
                }`}
              >
                {idx + 1}
              </button>
            ))}
          </div>
        </nav>
      </header>

      {topNotice && <div className="shrink-0 px-page-margin pt-2">{topNotice}</div>}

      {/* Responsive Split Workspace: Top/Bottom on Mobile, Left/Right on Desktop */}
      <div
        ref={splitContainerRef}
        className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden"
        style={{ '--mobile-pdf-height': `${mobilePdfPct}%` }}
      >
        {/* PDF Viewer Pane (height controlled on mobile, flex-1 on desktop) */}
        <section
          aria-label="Question paper PDF viewer"
          className="w-full max-lg:h-[var(--mobile-pdf-height)] lg:flex-1 lg:h-full lg:min-w-0 shrink-0 lg:shrink p-2 sm:p-3 flex flex-col min-h-0"
        >
          <Suspense
            fallback={
              <div className="w-full h-full rounded-md border border-light-outline-variant bg-light-surface-dim flex items-center justify-center font-body text-body-md text-light-on-surface-variant">
                Loading PDF viewer...
              </div>
            }
          >
            <PdfPaperViewer
              pdfUrl={pdfUrl}
              title="Question paper PDF"
              compact
              className="w-full h-full"
            />
          </Suspense>
        </section>

        {/* Mobile Draggable Divider */}
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="horizontal"
          aria-label="Resize PDF viewer height"
          aria-valuemin={MIN_MOBILE_PDF_PCT}
          aria-valuemax={MAX_MOBILE_PDF_PCT}
          aria-valuenow={Math.round(mobilePdfPct)}
          onPointerDown={handleDividerPointerDown}
          onDoubleClick={() => setMobilePdfPct(DEFAULT_MOBILE_PDF_PCT)}
          onKeyDown={handleDividerKeyDown}
          className={`lg:hidden h-5 shrink-0 flex items-center justify-center border-y border-light-outline-variant cursor-row-resize select-none touch-none transition-colors ${
            isDraggingDivider
              ? 'bg-light-primary-tint border-light-primary'
              : 'bg-light-surface-container hover:bg-light-surface-container-high'
          }`}
        >
          <span
            className={`w-12 h-1.5 rounded-full transition-colors ${
              isDraggingDivider ? 'bg-light-primary' : 'bg-light-outline/50'
            }`}
          />
        </div>

        {/* Answer Selection / Review Controls Pane */}
        <aside
          aria-label={isReview ? 'Answer review panel' : 'Answer sheet controls'}
          className="flex-1 min-h-0 lg:flex-none lg:w-[400px] xl:w-[440px] lg:h-full lg:border-l border-light-outline-variant bg-light-surface flex flex-col overflow-hidden"
        >
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-page-margin py-3 sm:py-4 flex flex-col gap-3">
            {summaryStrip}

            {!currentQuestion ? (
              <div className="p-4 rounded-md border border-light-outline-variant bg-light-surface-container-low font-body text-body-md text-light-on-surface-variant">
                No questions found for this test.
              </div>
            ) : (
              <>
                {/* Question Counter + Answered Count + Selection Status */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-title text-title-md text-light-primary tabular-nums">
                      Question {safeIndex + 1} of {totalCount}
                    </span>
                    <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      · {answeredCount}/{totalCount} answered
                    </span>
                  </div>

                  {isReview ? (
                    getReviewQuestionBadge(currentQuestion)
                  ) : (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-label text-label-sm tabular-nums transition-colors duration-state-change ease-state-change ${
                          hasCurrentSelection
                            ? 'bg-light-primary-tint text-light-primary border border-light-primary/30'
                            : 'bg-light-surface-container text-light-on-surface-variant'
                        }`}
                      >
                        {hasCurrentSelection
                          ? `Selected: ${LETTERS[currentSelectedIdx]}`
                          : 'Unanswered'}
                      </span>

                      {hasCurrentSelection && onClearAnswer && (
                        <button
                          type="button"
                          onClick={() => onClearAnswer(currentQuestion.id)}
                          aria-label={`Clear answer for Question ${safeIndex + 1}`}
                          className="min-h-[30px] px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:text-light-error hover:border-light-error/50 font-label text-label-sm transition-colors duration-state-change ease-state-change"
                        >
                          Clear answer
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* A / B / C / D Buttons */}
                {isReview ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2.5">
                    {LETTERS.map((letter, optIdx) => {
                      const isCorrectOption = optIdx === currentQuestion.correctOptionIndex;
                      const isSelectedOption = optIdx === currentQuestion.selectedOptionIndex;

                      if (isCorrectOption) {
                        return (
                          <div
                            key={letter}
                            className="min-h-[58px] p-3 rounded-md border-2 border-success bg-success-container flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2.5">
                              <span className="w-9 h-9 rounded-full bg-success text-on-success font-mono text-mono-md inline-flex items-center justify-center shrink-0">
                                {letter}
                              </span>
                              <div className="flex flex-col">
                                <span className="font-label text-label-md text-on-success-container">
                                  {isSelectedOption ? 'Your answer' : 'Correct'}
                                </span>
                                {isSelectedOption && (
                                  <span className="font-body text-body-sm text-on-success-container">
                                    Correct
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      }

                      if (isSelectedOption) {
                        return (
                          <div
                            key={letter}
                            className="min-h-[58px] p-3 rounded-md border-2 border-light-error bg-light-error-container flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2.5">
                              <span className="w-9 h-9 rounded-full bg-light-error text-light-on-error font-mono text-mono-md inline-flex items-center justify-center shrink-0">
                                {letter}
                              </span>
                              <div className="flex flex-col">
                                <span className="font-label text-label-md text-light-on-error-container">
                                  Your answer
                                </span>
                                <span className="font-body text-body-sm text-light-on-error-container">
                                  Incorrect
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={letter}
                          className="min-h-[58px] p-3 rounded-md border border-light-outline-variant bg-light-surface-container-low flex items-center gap-2.5"
                        >
                          <span className="w-9 h-9 rounded-full bg-light-surface-container text-light-on-surface-variant font-mono text-mono-md inline-flex items-center justify-center shrink-0">
                            {letter}
                          </span>
                          <span className="font-body text-body-sm text-light-on-surface-variant">
                            Option {letter}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    role="radiogroup"
                    aria-label={`Answer options for Question ${safeIndex + 1}`}
                    className="grid grid-cols-4 lg:grid-cols-2 gap-2 sm:gap-2.5"
                  >
                    {LETTERS.map((letter, optIdx) => {
                      const selected = currentSelectedIdx === optIdx;
                      return (
                        <button
                          key={letter}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => onSelectOption?.(currentQuestion.id, optIdx)}
                          className={`min-h-[56px] lg:min-h-[64px] rounded-md flex items-center justify-center gap-2.5 font-mono text-mono-lg transition-all duration-state-change ease-state-change active:scale-95 ${
                            selected
                              ? 'border-2 border-light-primary bg-light-primary-tint text-light-primary shadow-sm ring-2 ring-light-primary/20'
                              : 'border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:border-light-primary hover:bg-light-surface-container-low'
                          }`}
                        >
                          <span
                            className={`w-9 h-9 rounded-full font-mono text-mono-md inline-flex items-center justify-center transition-colors duration-state-change ease-state-change ${
                              selected
                                ? 'bg-light-primary text-light-on-primary'
                                : 'bg-light-surface-container text-light-on-surface-variant'
                            }`}
                          >
                            {letter}
                          </span>
                          <span className="hidden lg:inline font-label text-label-md">
                            Option {letter}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Desktop Question Palette Grid */}
                <div className="hidden lg:flex flex-col gap-2 pt-3 border-t border-light-outline-variant">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-label-md text-light-on-surface">
                      Question palette
                    </span>
                    <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {answeredCount} of {totalCount} answered
                    </span>
                  </div>
                  <div className="grid grid-cols-6 gap-1.5">
                    {safeQuestions.map((q, idx) => (
                      <button
                        key={q.id || q.questionId || idx}
                        type="button"
                        onClick={() => onSelectQuestion?.(idx)}
                        aria-current={idx === safeIndex ? 'step' : undefined}
                        className={`h-9 rounded-full font-mono text-mono-sm tabular-nums transition duration-state-change ease-state-change active:scale-95 ${
                          isReview ? getReviewPillStyle(q, idx) : getAttemptPillStyle(q, idx)
                        }`}
                      >
                        {idx + 1}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Sticky Footer Navigation inside Answer Pane */}
          <footer className="shrink-0 border-t border-light-outline-variant bg-light-surface px-page-margin py-2.5 pb-safe flex items-center justify-between gap-2.5">
            <button
              type="button"
              disabled={safeIndex === 0 || totalCount === 0}
              onClick={() => onPrevious?.()}
              className="flex-1 min-h-[44px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low disabled:opacity-50 inline-flex items-center justify-center gap-1 transition duration-state-change ease-state-change active:scale-[0.98]"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                chevron_left
              </span>
              <span>Previous</span>
            </button>

            {!isReview && isLastQuestion ? (
              <button
                type="button"
                disabled={submitting || totalCount === 0}
                onClick={() => onRequestSubmit?.()}
                className="flex-1 min-h-[44px] px-4 py-2 rounded bg-light-primary text-light-on-primary shadow-sm font-label text-label-lg hover:bg-light-primary-container disabled:opacity-60 inline-flex items-center justify-center gap-1.5 transition duration-state-change ease-state-change active:scale-[0.98]"
              >
                <span>{submitting ? 'Submitting...' : 'Submit Test'}</span>
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  check_circle
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isLastQuestion || totalCount === 0}
                onClick={() => onNext?.()}
                className="flex-1 min-h-[44px] px-4 py-2 rounded bg-light-primary text-light-on-primary shadow-sm font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50 inline-flex items-center justify-center gap-1 transition duration-state-change ease-state-change active:scale-[0.98]"
              >
                <span>Next</span>
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  chevron_right
                </span>
              </button>
            )}
          </footer>
        </aside>
      </div>
    </div>
  );
}
