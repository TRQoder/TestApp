import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../api/client';
import QuestionWorkspace from '../components/QuestionWorkspace';
import { PageSkeleton } from '../components/SkeletonLoaders';
import { usePwa } from '../context/PwaContext';
import { useSocketEvent } from '../context/SocketContext';

const PdfQuestionWorkspace = lazy(() => import('../components/PdfQuestionWorkspace'));

const formatCountdown = (ms) => {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
};

export default function TestAttemptPage() {
  const { attemptId } = useParams();
  const navigate = useNavigate();
  const { setExamLock } = usePwa();

  const [test, setTest] = useState(null);
  const [answers, setAnswers] = useState({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [remainingMs, setRemainingMs] = useState(null);
  const [saveState, setSaveState] = useState('saved');
  const [pendingCount, setPendingCount] = useState(0);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitWarning, setSubmitWarning] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const deadlineMsRef = useRef(0);
  const clockOffsetMsRef = useRef(0);
  const pendingRetriesRef = useRef(new Map());
  const desiredAnswerRef = useRef(new Map());
  const inFlightQuestionsRef = useRef(new Set());
  const autoSubmitTriggeredRef = useRef(false);
  const submittingRef = useRef(false);
  const channelRef = useRef(null);

  const goToResult = useCallback(() => {
    setExamLock({ active: false, pendingWrites: 0 });
    navigate(`/student/attempts/${attemptId}/result`, { replace: true });
  }, [attemptId, navigate, setExamLock]);

  // Keep PWA lifecycle informed about active exam & unsynced answers
  useEffect(() => {
    setExamLock({
      active: Boolean(test) && !loading && !submitting,
      pendingWrites: pendingCount,
    });
  }, [loading, pendingCount, setExamLock, submitting, test]);

  useEffect(
    () => () => {
      setExamLock({ active: false, pendingWrites: 0 });
    },
    [setExamLock]
  );

  const updateSaveIndicators = useCallback(() => {
    const queued = pendingRetriesRef.current.size;
    setPendingCount(queued);
    if (queued > 0) {
      setSaveState(navigator.onLine ? 'failed' : 'queued_offline');
    } else if (inFlightQuestionsRef.current.size > 0 || desiredAnswerRef.current.size > 0) {
      setSaveState('saving');
    } else {
      setSaveState('saved');
    }
  }, []);

  const submitFinalAttempt = useCallback(async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitWarning('');

    try {
      await apiFetch(`/student/attempts/${attemptId}/submit`, {
        method: 'POST',
      });
      channelRef.current?.postMessage({ type: 'ATTEMPT_SUBMITTED', attemptId });
      goToResult();
    } catch (err) {
      setSubmitWarning(err.message || 'Unable to submit test. Please try again.');
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [attemptId, goToResult]);

  const persistAnswer = useCallback(
    async (questionId, selectedOptionIndex) => {
      desiredAnswerRef.current.set(questionId, selectedOptionIndex);

      if (!navigator.onLine) {
        pendingRetriesRef.current.set(questionId, selectedOptionIndex);
        desiredAnswerRef.current.delete(questionId);
        updateSaveIndicators();
        return;
      }

      if (inFlightQuestionsRef.current.has(questionId)) {
        updateSaveIndicators();
        return;
      }

      inFlightQuestionsRef.current.add(questionId);
      setSaveState('saving');

      try {
        while (desiredAnswerRef.current.has(questionId)) {
          if (!navigator.onLine) {
            pendingRetriesRef.current.set(questionId, desiredAnswerRef.current.get(questionId));
            desiredAnswerRef.current.delete(questionId);
            break;
          }

          const targetOptionIndex = desiredAnswerRef.current.get(questionId);
          desiredAnswerRef.current.delete(questionId);

          try {
            const res = await apiFetch(`/student/attempts/${attemptId}/answers`, {
              method: 'PUT',
              body: JSON.stringify({ questionId, selectedOptionIndex: targetOptionIndex }),
            });

            if (res?.serverNow) {
              clockOffsetMsRef.current = new Date(res.serverNow).getTime() - Date.now();
            }

            if (!desiredAnswerRef.current.has(questionId)) {
              pendingRetriesRef.current.delete(questionId);
              channelRef.current?.postMessage({
                type: 'ANSWER_SYNCED',
                attemptId,
                questionId,
                selectedOptionIndex: targetOptionIndex,
              });
            }
          } catch (err) {
            if (err.status === 409) {
              desiredAnswerRef.current.clear();
              pendingRetriesRef.current.clear();
              setPendingCount(0);
              channelRef.current?.postMessage({ type: 'ATTEMPT_SUBMITTED', attemptId });
              goToResult();
              return;
            }
            if (!desiredAnswerRef.current.has(questionId)) {
              pendingRetriesRef.current.set(questionId, targetOptionIndex);
            }
            break;
          }
        }
      } finally {
        inFlightQuestionsRef.current.delete(questionId);
        updateSaveIndicators();
      }
    },
    [attemptId, goToResult, updateSaveIndicators]
  );

  const flushPendingRetries = useCallback(async () => {
    if (pendingRetriesRef.current.size === 0 || !navigator.onLine) return;
    const entries = Array.from(pendingRetriesRef.current.entries());
    await Promise.all(entries.map(([qId, optIdx]) => persistAnswer(qId, optIdx)));
  }, [persistAnswer]);

  const syncWithServer = useCallback(async () => {
    if (!navigator.onLine) return;
    try {
      const data = await apiFetch(`/student/attempts/${attemptId}`);
      if (data.attempt.status !== 'in_progress') {
        goToResult();
        return;
      }
      const serverNowMs = new Date(data.attempt.serverNow).getTime();
      const deadlineMs = new Date(data.attempt.deadlineAt).getTime();
      clockOffsetMsRef.current = serverNowMs - Date.now();
      deadlineMsRef.current = deadlineMs;
      setRemainingMs(Math.max(0, deadlineMs - serverNowMs));

      // Preserve any locally queued unsent answers on top of server state
      setAnswers((prev) => {
        const merged = { ...(data.attempt.answers || {}) };
        for (const [qId, optIdx] of pendingRetriesRef.current.entries()) {
          if (optIdx === null) {
            delete merged[qId];
          } else {
            merged[qId] = optIdx;
          }
        }
        return merged;
      });
    } catch {
      // Ignore background sync errors; timer and retry queue remain active
    }
  }, [attemptId, goToResult]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    apiFetch(`/student/attempts/${attemptId}`)
      .then((data) => {
        if (!active) return;
        if (!data?.attempt || !data?.test) {
          setError('Unable to load test attempt details.');
          return;
        }
        if (data.attempt.status !== 'in_progress') {
          active = false;
          goToResult();
          return;
        }
        setTest(data.test);
        setAnswers(data.attempt.answers || {});
        const serverNowMs = new Date(data.attempt.serverNow).getTime();
        const deadlineMs = new Date(data.attempt.deadlineAt).getTime();
        clockOffsetMsRef.current = serverNowMs - Date.now();
        deadlineMsRef.current = deadlineMs;
        setRemainingMs(Math.max(0, deadlineMs - serverNowMs));
        setSaveState('saved');
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || 'Unable to load test attempt');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [attemptId, goToResult]);

  // Multi-tab / multi-window coordination
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;
    const channel = new BroadcastChannel('classtest_attempt_sync');
    channelRef.current = channel;

    channel.onmessage = (event) => {
      const msg = event.data;
      if (!msg || msg.attemptId !== attemptId) return;
      if (msg.type === 'ATTEMPT_SUBMITTED') {
        pendingRetriesRef.current.clear();
        goToResult();
      } else if (msg.type === 'ANSWER_SYNCED' && msg.questionId) {
        if (!pendingRetriesRef.current.has(msg.questionId)) {
          setAnswers((prev) => {
            if (msg.selectedOptionIndex === null) {
              const next = { ...prev };
              delete next[msg.questionId];
              return next;
            }
            return {
              ...prev,
              [msg.questionId]: msg.selectedOptionIndex,
            };
          });
        }
      }
    };

    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [attemptId, goToResult]);

  useSocketEvent('attempt:finalized', (payload) => {
    if (payload?.attemptId === attemptId) {
      pendingRetriesRef.current.clear();
      goToResult();
    }
  });

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      flushPendingRetries().then(() => syncWithServer());
    };
    const handleOffline = () => {
      setIsOnline(false);
      updateSaveIndicators();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [flushPendingRetries, syncWithServer, updateSaveIndicators]);

  // Recalculate timer & re-sync with server when PWA returns from background/minimize
  useEffect(() => {
    if (loading || !test) return undefined;

    const handleResume = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      const serverEstimatedNow = Date.now() + clockOffsetMsRef.current;
      const nextRemaining = Math.max(0, deadlineMsRef.current - serverEstimatedNow);
      setRemainingMs(nextRemaining);
      if (nextRemaining <= 0 && !autoSubmitTriggeredRef.current && navigator.onLine) {
        autoSubmitTriggeredRef.current = true;
        submitFinalAttempt();
        return;
      }
      if (navigator.onLine) {
        flushPendingRetries();
        syncWithServer();
      }
    };

    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleResume);
    return () => {
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleResume);
    };
  }, [flushPendingRetries, loading, submitFinalAttempt, syncWithServer, test]);

  useEffect(() => {
    if (loading || !test) return undefined;

    const tick = setInterval(() => {
      const serverEstimatedNow = Date.now() + clockOffsetMsRef.current;
      const nextRemaining = Math.max(0, deadlineMsRef.current - serverEstimatedNow);
      setRemainingMs(nextRemaining);

      if (nextRemaining <= 0 && !autoSubmitTriggeredRef.current) {
        autoSubmitTriggeredRef.current = true;
        submitFinalAttempt();
      }
    }, 250);

    const retryInterval = setInterval(() => {
      if (navigator.onLine && pendingRetriesRef.current.size > 0) {
        flushPendingRetries();
      }
    }, 3000);

    return () => {
      clearInterval(tick);
      clearInterval(retryInterval);
    };
  }, [flushPendingRetries, loading, submitFinalAttempt, test]);

  const handleSelectOption = useCallback(
    (questionId, optionIndex) => {
      setAnswers((prev) => ({
        ...prev,
        [questionId]: optionIndex,
      }));
      persistAnswer(questionId, optionIndex);
    },
    [persistAnswer]
  );

  const handleClearAnswer = useCallback(
    (questionId) => {
      setAnswers((prev) => {
        if (!(questionId in prev)) return prev;
        const next = { ...prev };
        delete next[questionId];
        return next;
      });
      persistAnswer(questionId, null);
    },
    [persistAnswer]
  );

  const handleConfirmSubmit = async () => {
    setSubmitWarning('');
    if (!navigator.onLine) {
      setSubmitWarning(
        'You are offline. Reconnect to the internet so all answers can sync before submitting.'
      );
      return;
    }

    const waitDeadline = Date.now() + 3000;
    while (
      (inFlightQuestionsRef.current.size > 0 || desiredAnswerRef.current.size > 0) &&
      Date.now() < waitDeadline
    ) {
      await new Promise((r) => setTimeout(r, 80));
    }

    if (pendingRetriesRef.current.size > 0) {
      await flushPendingRetries();
      if (pendingRetriesRef.current.size > 0) {
        setSubmitWarning(
          `${pendingRetriesRef.current.size} answer(s) are still pending sync. Please wait a moment and try again.`
        );
        return;
      }
    }

    setShowSubmitModal(false);
    await submitFinalAttempt();
  };

  if (loading) {
    return <PageSkeleton />;
  }

  if (error || !test) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-light-background px-page-margin">
        <div className="w-full max-w-md bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 flex flex-col gap-3">
          <p className="font-body text-body-md text-light-error">{error || 'Attempt unavailable'}</p>
          <button
            type="button"
            onClick={() => navigate('/student')}
            className="min-h-[44px] px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg"
          >
            Back to dashboard
          </button>
        </div>
      </div>
    );
  }

  const questions = Array.isArray(test.questions) ? test.questions : [];
  const safeCurrentIndex =
    questions.length > 0 ? Math.min(Math.max(0, currentIndex), questions.length - 1) : 0;
  const answeredCount = questions.filter((q) => q && Number.isInteger(answers[q.id])).length;
  const progressPercent = questions.length > 0 ? ((safeCurrentIndex + 1) / questions.length) * 100 : 0;
  const isCriticalTime = remainingMs !== null && remainingMs <= 30_000;
  const isWarningTime = remainingMs !== null && remainingMs <= 120_000 && !isCriticalTime;

  const headerLeft = (
    <div className="flex flex-col min-w-0">
      <h1 className="font-title text-title-md text-light-on-surface truncate">{test.title}</h1>
      <div className="flex items-center gap-1.5">
        {saveState === 'saving' ? (
          <>
            <span className="material-symbols-outlined text-warning text-body-md" aria-hidden="true">
              sync
            </span>
            <span className="font-label text-label-md text-warning">Saving...</span>
          </>
        ) : saveState === 'queued_offline' ? (
          <>
            <span className="material-symbols-outlined text-warning text-body-md" aria-hidden="true">
              cloud_off
            </span>
            <span className="font-label text-label-md text-warning tabular-nums">
              Queued ({pendingCount} pending)
            </span>
          </>
        ) : saveState === 'failed' ? (
          <>
            <span
              className="material-symbols-outlined text-light-error text-body-md"
              aria-hidden="true"
            >
              cloud_off
            </span>
            <span className="font-label text-label-md text-light-error tabular-nums">
              Retrying ({pendingCount} pending)
            </span>
          </>
        ) : (
          <>
            <svg
              className="w-3.5 h-3.5 text-success"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
            <span className="font-label text-label-md text-success">Saved</span>
          </>
        )}
      </div>
    </div>
  );

  const headerRight = (
    <div
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md border shrink-0 ${
        isCriticalTime
          ? 'bg-light-error-container border-light-error/40 text-light-on-error-container'
          : isWarningTime
          ? 'bg-warning-container border-warning/40 text-on-warning-container'
          : 'bg-light-primary-tint border-light-outline-variant text-light-primary'
      }`}
      role="timer"
      aria-live="off"
    >
      <svg
        className="w-4 h-4"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" />
        <polyline points="12 6 12 12 16 14" />
      </svg>
      <span className="font-mono text-mono-lg tabular-nums">
        {formatCountdown(remainingMs ?? 0)}
      </span>
    </div>
  );

  const offlineNotice =
    !isOnline || pendingCount > 0 ? (
      <div
        role="status"
        className="p-3 rounded-md bg-warning-container text-on-warning-container font-body text-body-sm flex items-center justify-between gap-2"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
            wifi_off
          </span>
          <span>
            {!isOnline
              ? 'You appear offline. Your server timer keeps running; selections are queued and will sync automatically when online.'
              : `${pendingCount} answer(s) pending server sync — retrying automatically.`}
          </span>
        </div>
        {isOnline && pendingCount > 0 && (
          <button
            type="button"
            onClick={flushPendingRetries}
            className="min-h-[36px] px-2.5 py-1 rounded bg-light-surface text-on-warning-container border border-warning/30 font-label text-label-sm shrink-0"
          >
            Sync now
          </button>
        )}
      </div>
    ) : null;

  const isPdfTest = test.testType === 'PDF';
  const pdfAttemptUrl = isPdfTest ? `/student/attempts/${attemptId}/pdf` : '';

  return (
    <>
      {isPdfTest ? (
        <Suspense fallback={<PageSkeleton />}>
          <PdfQuestionWorkspace
            mode="attempt"
            pdfUrl={pdfAttemptUrl}
            headerLeft={headerLeft}
            headerRight={headerRight}
            progressPercent={progressPercent}
            topNotice={offlineNotice}
            questions={questions}
            currentIndex={safeCurrentIndex}
            onSelectQuestion={setCurrentIndex}
            answers={answers}
            onSelectOption={handleSelectOption}
            onClearAnswer={handleClearAnswer}
            onPrevious={() => setCurrentIndex((idx) => Math.max(0, idx - 1))}
            onNext={() => setCurrentIndex((idx) => Math.min(Math.max(0, questions.length - 1), idx + 1))}
            onRequestSubmit={() => {
              setSubmitWarning('');
              setShowSubmitModal(true);
            }}
            submitting={submitting}
          />
        </Suspense>
      ) : (
        <QuestionWorkspace
          mode="attempt"
          headerLeft={headerLeft}
          headerRight={headerRight}
          progressPercent={progressPercent}
          topNotice={offlineNotice}
          questions={questions}
          currentIndex={safeCurrentIndex}
          onSelectQuestion={setCurrentIndex}
          answers={answers}
          onSelectOption={handleSelectOption}
          onPrevious={() => setCurrentIndex((idx) => Math.max(0, idx - 1))}
          onNext={() => setCurrentIndex((idx) => Math.min(Math.max(0, questions.length - 1), idx + 1))}
          onRequestSubmit={() => {
            setSubmitWarning('');
            setShowSubmitModal(true);
          }}
          submitting={submitting}
        />
      )}

      {showSubmitModal && (
        <div
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-end sm:items-center justify-center p-0 sm:p-page-margin"
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-modal-title"
        >
          <div className="w-full sm:max-w-sm bg-light-surface-container-lowest border-t sm:border border-light-outline-variant rounded-t-xl sm:rounded-lg shadow-xl p-5 pb-safe flex flex-col gap-4 animate-enter">
            <div className="w-10 h-1 rounded-full bg-light-outline-variant mx-auto sm:hidden" />

            <div className="flex flex-col gap-1.5">
              <h2
                id="submit-modal-title"
                className="font-headline text-headline-md text-light-on-surface"
              >
                Submit test?
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
                You have answered {answeredCount} of {questions.length} questions. Once submitted,
                you cannot change your answers.
              </p>
            </div>

            {submitWarning && (
              <div
                role="alert"
                className="p-3 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm"
              >
                {submitWarning}
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="flex-1 min-h-[44px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg"
              >
                Keep reviewing
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmSubmit}
                className="flex-1 min-h-[44px] px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg disabled:opacity-60"
              >
                {submitting ? 'Submitting...' : 'Confirm submit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
