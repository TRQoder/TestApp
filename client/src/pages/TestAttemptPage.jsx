import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../api/client';
import QuestionWorkspace from '../components/QuestionWorkspace';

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

  const [test, setTest] = useState(null);
  const [answers, setAnswers] = useState({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [remainingMs, setRemainingMs] = useState(null);
  const [saveState, setSaveState] = useState('saved');
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const deadlineMsRef = useRef(0);
  const clockOffsetMsRef = useRef(0);
  const pendingRetriesRef = useRef(new Map());
  const inFlightCountRef = useRef(0);
  const questionSeqRef = useRef(new Map());
  const autoSubmitTriggeredRef = useRef(false);

  const goToResult = useCallback(() => {
    navigate(`/student/attempts/${attemptId}/result`, { replace: true });
  }, [attemptId, navigate]);

  const submitFinalAttempt = useCallback(async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await apiFetch(`/student/attempts/${attemptId}/submit`, {
        method: 'POST',
      });
      goToResult();
    } catch (err) {
      setError(err.message || 'Unable to submit test');
      setSubmitting(false);
    }
  }, [attemptId, goToResult, submitting]);

  const persistAnswer = useCallback(
    async (questionId, selectedOptionIndex) => {
      const nextSeq = (questionSeqRef.current.get(questionId) || 0) + 1;
      questionSeqRef.current.set(questionId, nextSeq);

      inFlightCountRef.current += 1;
      setSaveState('saving');

      try {
        const res = await apiFetch(`/student/attempts/${attemptId}/answers`, {
          method: 'PUT',
          body: JSON.stringify({ questionId, selectedOptionIndex }),
        });

        if (res?.serverNow) {
          clockOffsetMsRef.current = new Date(res.serverNow).getTime() - Date.now();
        }

        if (questionSeqRef.current.get(questionId) === nextSeq) {
          pendingRetriesRef.current.delete(questionId);
        }
      } catch (err) {
        if (err.status === 409) {
          pendingRetriesRef.current.clear();
          goToResult();
          return;
        }
        if (questionSeqRef.current.get(questionId) === nextSeq) {
          pendingRetriesRef.current.set(questionId, selectedOptionIndex);
        }
      } finally {
        inFlightCountRef.current = Math.max(0, inFlightCountRef.current - 1);
        if (pendingRetriesRef.current.size > 0) {
          setSaveState('failed');
        } else if (inFlightCountRef.current === 0) {
          setSaveState('saved');
        }
      }
    },
    [attemptId, goToResult]
  );

  const flushPendingRetries = useCallback(async () => {
    if (pendingRetriesRef.current.size === 0) return;
    const entries = Array.from(pendingRetriesRef.current.entries());
    await Promise.all(entries.map(([qId, optIdx]) => persistAnswer(qId, optIdx)));
  }, [persistAnswer]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    apiFetch(`/student/attempts/${attemptId}`)
      .then((data) => {
        if (!active) return;
        if (data.attempt.status !== 'in_progress') {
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

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      flushPendingRetries();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [flushPendingRetries]);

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

  const handleSelectOption = (questionId, optionIndex) => {
    setAnswers((prev) => ({
      ...prev,
      [questionId]: optionIndex,
    }));
    persistAnswer(questionId, optionIndex);
  };

  const handleConfirmSubmit = async () => {
    setShowSubmitModal(false);
    if (pendingRetriesRef.current.size > 0 && navigator.onLine) {
      await flushPendingRetries();
    }
    await submitFinalAttempt();
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light-background px-page-margin">
        <span className="font-body text-body-md text-light-on-surface-variant">
          Loading test attempt...
        </span>
      </div>
    );
  }

  if (error || !test) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light-background px-page-margin">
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

  const questions = test.questions || [];
  const answeredCount = questions.filter((q) => Number.isInteger(answers[q.id])).length;
  const progressPercent = questions.length > 0 ? ((currentIndex + 1) / questions.length) * 100 : 0;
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
        ) : saveState === 'failed' ? (
          <>
            <span
              className="material-symbols-outlined text-light-error text-body-md"
              aria-hidden="true"
            >
              cloud_off
            </span>
            <span className="font-label text-label-md text-light-error">
              Save failed — retrying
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

  const offlineNotice = !isOnline ? (
    <div
      role="status"
      className="p-3 rounded-md bg-warning-container text-on-warning-container font-body text-body-sm flex items-center gap-2"
    >
      <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
        wifi_off
      </span>
      <span>
        You appear offline. Your timer keeps running and answers will retry saving automatically
        once reconnected.
      </span>
    </div>
  ) : null;

  return (
    <>
      <QuestionWorkspace
        mode="attempt"
        headerLeft={headerLeft}
        headerRight={headerRight}
        progressPercent={progressPercent}
        topNotice={offlineNotice}
        questions={questions}
        currentIndex={currentIndex}
        onSelectQuestion={setCurrentIndex}
        answers={answers}
        onSelectOption={handleSelectOption}
        onPrevious={() => setCurrentIndex((idx) => Math.max(0, idx - 1))}
        onNext={() => setCurrentIndex((idx) => Math.min(questions.length - 1, idx + 1))}
        onRequestSubmit={() => setShowSubmitModal(true)}
        submitting={submitting}
      />

      {showSubmitModal && (
        <div
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-page-margin"
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-modal-title"
        >
          <div className="w-full max-w-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-lg shadow-md p-5 flex flex-col gap-4">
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
