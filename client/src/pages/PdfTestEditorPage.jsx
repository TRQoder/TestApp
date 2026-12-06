import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiFetch, apiUpload } from '../api/client';
import { useToast } from '../context/ToastContext';
import {
  formatISTDateTime,
  getDefaultISTScheduleValue,
  istInputValueToUTC,
  utcToISTInputValue,
} from '../utils/time';

const PdfPaperViewer = lazy(() => import('../components/PdfPaperViewer'));

const LETTERS = ['A', 'B', 'C', 'D'];

const formatBytes = (bytes) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const resizeAnswerKey = (prev, nextCount) => {
  const safeCount = Math.max(0, Math.min(200, nextCount));
  const next = new Array(safeCount).fill(null);
  for (let i = 0; i < Math.min(prev.length, safeCount); i += 1) {
    next[i] = prev[i];
  }
  return next;
};

export default function PdfTestEditorPage() {
  const { classroomId: paramClassroomId, testId: paramTestId } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const fileInputRef = useRef(null);
  const justCreatedIdRef = useRef('');
  const mountedRef = useRef(true);

  const [savedTestId, setSavedTestId] = useState(paramTestId || '');
  const isEditing = Boolean(savedTestId);

  const [classroom, setClassroom] = useState(null);
  const [classroomId, setClassroomId] = useState(paramClassroomId || '');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [answerReleasePolicy, setAnswerReleasePolicy] = useState('manual');
  const [status, setStatus] = useState('draft');
  const [scheduledPublishAt, setScheduledPublishAt] = useState(null);

  const [totalQuestionsInput, setTotalQuestionsInput] = useState('10');
  const [answerKey, setAnswerKey] = useState(() => new Array(10).fill(null));

  const [maxPdfSizeMb, setMaxPdfSizeMb] = useState(20);
  const [uploadedPdfMeta, setUploadedPdfMeta] = useState(null);
  const [pendingPdfFile, setPendingPdfFile] = useState(null);
  const [pdfNonce, setPdfNonce] = useState(0);
  const [showPreview, setShowPreview] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [highlightMissing, setHighlightMissing] = useState(false);

  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [scheduleInputIST, setScheduleInputIST] = useState(() => getDefaultISTScheduleValue(60));
  const [scheduling, setScheduling] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setSavedTestId(paramTestId || '');
  }, [paramTestId]);

  useEffect(() => {
    if (paramTestId && justCreatedIdRef.current === paramTestId) {
      justCreatedIdRef.current = '';
      setLoading(false);
      return undefined;
    }

    let active = true;
    setLoading(true);
    setError('');

    const load = async () => {
      try {
        if (paramTestId) {
          const data = await apiFetch(`/teacher/tests/${paramTestId}`);
          if (!active) return;
          if (!data?.test || !data?.classroom) {
            setError('Unable to load complete PDF test details.');
            return;
          }
          if (data.test.testType !== 'PDF') {
            active = false;
            navigate(`/teacher/tests/${paramTestId}/edit`, { replace: true });
            return;
          }
          setClassroom(data.classroom);
          setClassroomId(data.classroom.id);
          setTitle(data.test.title || '');
          setSubject(data.test.subject || '');
          setDurationMinutes(data.test.durationMinutes ?? 30);
          setAnswerReleasePolicy(data.test.answerReleasePolicy || 'manual');
          setStatus(data.test.status || 'draft');
          setScheduledPublishAt(data.test.scheduledPublishAt || null);
          if (data.test.scheduledPublishAt) {
            setScheduleInputIST(utcToISTInputValue(data.test.scheduledPublishAt));
          }
          const loadedQuestions = Array.isArray(data.test.questions) ? data.test.questions : [];
          setTotalQuestionsInput(String(loadedQuestions.length));
          setAnswerKey(
            loadedQuestions.map((q) =>
              Number.isInteger(q?.correctOptionIndex) &&
              q.correctOptionIndex >= 0 &&
              q.correctOptionIndex <= 3
                ? q.correctOptionIndex
                : null
            )
          );
          setUploadedPdfMeta(data.test.pdf || null);
          setPendingPdfFile(null);
          if (data.maxPdfSizeMb) setMaxPdfSizeMb(data.maxPdfSizeMb);
        } else {
          const data = await apiFetch(`/teacher/classrooms/${paramClassroomId}`);
          if (!active) return;
          if (!data?.classroom) {
            setError('Unable to load classroom details.');
            return;
          }
          setClassroom(data.classroom);
          setClassroomId(data.classroom.id);
          setSubject(data.classroom.subject || '');
        }
      } catch (err) {
        if (active) {
          setError(err.message || 'Unable to load PDF test editor');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    return () => {
      active = false;
    };
  }, [navigate, paramClassroomId, paramTestId]);

  const isLocked = status === 'published' || status === 'closed';
  const hasAttachedPdf = Boolean(uploadedPdfMeta || pendingPdfFile);
  const missingQuestionNumbers = [];
  for (let i = 0; i < answerKey.length; i += 1) {
    const val = answerKey[i];
    if (!Number.isInteger(val) || val < 0 || val > 3) {
      missingQuestionNumbers.push(i + 1);
    }
  }
  const configuredCount = answerKey.length - missingQuestionNumbers.length;
  const answerProgressPct =
    answerKey.length > 0 ? Math.round((configuredCount / answerKey.length) * 100) : 0;

  const handleTotalQuestionsChange = (rawVal) => {
    setTotalQuestionsInput(rawVal);
    if (rawVal === '') {
      setAnswerKey([]);
      return;
    }
    const parsed = Number.parseInt(rawVal, 10);
    if (Number.isInteger(parsed) && parsed >= 0) {
      const clamped = Math.min(200, parsed);
      if (parsed > 200) {
        setTotalQuestionsInput('200');
      }
      setAnswerKey((prev) => resizeAnswerKey(prev, clamped));
    }
  };

  const handleSelectAnswer = (qIndex, optIndex) => {
    if (isLocked) return;
    setAnswerKey((prev) =>
      prev.map((val, idx) => {
        if (idx !== qIndex) return val;
        return val === optIndex ? null : optIndex;
      })
    );
  };

  const uploadPdfToTest = async (targetTestId, file) => {
    const formData = new FormData();
    formData.append('pdf', file);
    setUploadingPdf(true);
    try {
      const res = await apiUpload(`/teacher/tests/${targetTestId}/pdf`, formData);
      setUploadedPdfMeta(res.test.pdf || null);
      setPendingPdfFile(null);
      setPdfNonce((n) => n + 1);
      return res.test;
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || isLocked) return;

    setError('');
    setNotice('');

    const isPdfMime =
      file.type === 'application/pdf' ||
      file.type === 'application/x-pdf' ||
      file.name.toLowerCase().endsWith('.pdf');
    if (!isPdfMime) {
      setError('Please select a valid PDF file (.pdf).');
      return;
    }

    if (file.size === 0) {
      setError('The selected PDF file is empty.');
      return;
    }

    const maxBytes = maxPdfSizeMb * 1024 * 1024;
    if (file.size > maxBytes) {
      setError(`PDF file exceeds the maximum allowed size of ${maxPdfSizeMb} MB.`);
      return;
    }

    // Quick magic byte check in browser before upload
    try {
      const headBuf = await file.slice(0, 1024).arrayBuffer();
      const headText = new TextDecoder('latin1').decode(headBuf).trimStart();
      if (!headText.startsWith('%PDF-')) {
        setError('This file does not appear to be a valid PDF document.');
        return;
      }
    } catch {
      // Fall back to server validation if slice fails
    }

    if (isEditing) {
      try {
        await uploadPdfToTest(savedTestId, file);
        setNotice('Question paper PDF uploaded.');
      } catch (err) {
        setError(err.message || 'Unable to upload PDF');
      }
    } else {
      setPendingPdfFile(file);
      setNotice('PDF selected. Save as draft, schedule, or publish to store it.');
    }
  };

  const handleRemovePdf = async () => {
    if (isLocked) return;
    setError('');
    setNotice('');

    if (pendingPdfFile && !uploadedPdfMeta) {
      setPendingPdfFile(null);
      setShowPreview(false);
      return;
    }

    if (isEditing && uploadedPdfMeta) {
      setUploadingPdf(true);
      try {
        await apiFetch(`/teacher/tests/${savedTestId}/pdf`, { method: 'DELETE' });
        setUploadedPdfMeta(null);
        setShowPreview(false);
        setNotice('Question paper PDF removed.');
      } catch (err) {
        setError(err.message || 'Unable to remove PDF');
      } finally {
        setUploadingPdf(false);
      }
    }
  };

  const saveDraftInternal = async () => {
    const parsedTotal = totalQuestionsInput === '' ? 0 : Number.parseInt(totalQuestionsInput, 10);
    if (!Number.isInteger(parsedTotal) || parsedTotal < 0 || parsedTotal > 200) {
      throw new Error('Total number of questions must be between 0 and 200.');
    }

    const payload = {
      testType: 'PDF',
      title,
      subject,
      durationMinutes: Number(durationMinutes),
      answerReleasePolicy,
      totalQuestions: parsedTotal,
      answerKey,
    };

    let testRecord;
    if (isEditing) {
      const data = await apiFetch(`/teacher/tests/${savedTestId}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      testRecord = data.test;
    } else {
      const data = await apiFetch(`/teacher/classrooms/${classroomId}/tests`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      testRecord = data.test;
      setSavedTestId(testRecord.id);
      if (data.maxPdfSizeMb) setMaxPdfSizeMb(data.maxPdfSizeMb);
    }

    if (pendingPdfFile) {
      testRecord = await uploadPdfToTest(testRecord.id, pendingPdfFile);
    }

    return testRecord;
  };

  const validateReadyForPublishOrSchedule = () => {
    if (!hasAttachedPdf) {
      return 'Please upload a question paper PDF before scheduling or publishing.';
    }
    if (answerKey.length < 1) {
      return 'Total number of questions must be at least 1.';
    }
    if (missingQuestionNumbers.length > 0) {
      setHighlightMissing(true);
      const preview = missingQuestionNumbers
        .slice(0, 8)
        .map((n) => `Q${n}`)
        .join(', ');
      const more = missingQuestionNumbers.length > 8 ? ` (+${missingQuestionNumbers.length - 8} more)` : '';
      return `Please select the correct answer for every question before continuing. Missing: ${preview}${more}`;
    }
    setHighlightMissing(false);
    return '';
  };

  const handleSaveDraft = async () => {
    setError('');
    setNotice('');
    setHighlightMissing(false);
    setSaving(true);
    try {
      const saved = await saveDraftInternal();
      if (!mountedRef.current) return;
      setStatus(saved.status || 'draft');
      setScheduledPublishAt(saved.scheduledPublishAt || null);
      setNotice('Draft saved.');
      if (!paramTestId) {
        justCreatedIdRef.current = saved.id;
        navigate(`/teacher/tests/${saved.id}/edit-pdf`, { replace: true });
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(err.message || 'Unable to save draft');
      }
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  };

  const handlePublish = async () => {
    setError('');
    setNotice('');
    const readinessError = validateReadyForPublishOrSchedule();
    if (readinessError) {
      setError(readinessError);
      return;
    }

    setPublishing(true);
    try {
      const saved = await saveDraftInternal();
      await apiFetch(`/teacher/tests/${saved.id}/publish`, {
        method: 'POST',
      });
      if (!mountedRef.current) return;
      const targetClassroomId = saved.classroomId || classroomId;
      navigate(targetClassroomId ? `/teacher/classrooms/${targetClassroomId}` : '/teacher', {
        replace: true,
      });
    } catch (err) {
      if (mountedRef.current) {
        setError(err.message || 'Unable to publish PDF test');
      }
    } finally {
      if (mountedRef.current) setPublishing(false);
    }
  };

  const handleOpenScheduleModal = () => {
    setError('');
    const readinessError = validateReadyForPublishOrSchedule();
    if (readinessError) {
      setError(readinessError);
      return;
    }
    if (!scheduleInputIST) {
      setScheduleInputIST(
        scheduledPublishAt ? utcToISTInputValue(scheduledPublishAt) : getDefaultISTScheduleValue(60)
      );
    }
    setShowScheduleModal(true);
  };

  const handleConfirmSchedule = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');

    const utcIso = istInputValueToUTC(scheduleInputIST);
    if (!utcIso) {
      setError('Please enter a valid future publication date and time in IST.');
      return;
    }

    setScheduling(true);
    try {
      const saved = await saveDraftInternal();
      const res = await apiFetch(`/teacher/tests/${saved.id}/schedule`, {
        method: 'POST',
        body: JSON.stringify({ scheduledPublishAt: utcIso }),
      });
      if (!mountedRef.current) return;
      setStatus(res.test.status);
      setScheduledPublishAt(res.test.scheduledPublishAt);
      setShowScheduleModal(false);
      setNotice(`Scheduled for ${formatISTDateTime(res.test.scheduledPublishAt)}.`);
      if (!paramTestId) {
        justCreatedIdRef.current = saved.id;
        navigate(`/teacher/tests/${saved.id}/edit-pdf`, { replace: true });
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(err.message || 'Unable to schedule test');
      }
    } finally {
      if (mountedRef.current) setScheduling(false);
    }
  };

  const handleCancelSchedule = async () => {
    if (!isEditing) return;
    setError('');
    setNotice('');
    setScheduling(true);
    try {
      const res = await apiFetch(`/teacher/tests/${savedTestId}/cancel-schedule`, {
        method: 'POST',
      });
      setStatus(res.test.status);
      setScheduledPublishAt(null);
      setNotice('Schedule cancelled. Test reverted to draft.');
    } catch (err) {
      setError(err.message || 'Unable to cancel schedule');
    } finally {
      setScheduling(false);
    }
  };

  const backPath = classroomId ? `/teacher/classrooms/${classroomId}` : '/teacher';
  const teacherPdfStreamUrl =
    isEditing && uploadedPdfMeta ? `/teacher/tests/${savedTestId}/pdf?v=${pdfNonce}` : '';

  const handleDeleteTest = async () => {
    if (!isEditing) return;
    setError('');
    setDeleting(true);
    try {
      await apiFetch(`/teacher/tests/${savedTestId}`, { method: 'DELETE' });
      showToast('PDF test deleted', { type: 'success' });
      navigate(backPath, { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to delete test');
      setShowDeleteModal(false);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col pb-24 bg-light-background">
      <header className="sticky top-0 z-20 bg-light-surface border-b border-light-outline-variant">
        <div className="max-w-4xl mx-auto px-page-margin h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to={backPath}
              aria-label="Back to classroom"
              className="inline-flex items-center justify-center w-10 h-10 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low shrink-0"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                arrow_back
              </span>
            </Link>
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="font-headline text-headline-sm text-light-on-surface truncate">
                  {isEditing ? 'Edit PDF test' : 'Create PDF test'}
                </h1>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-violet-tint text-on-violet-tint font-label text-label-sm shrink-0">
                  PDF
                </span>
              </div>
              <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                {classroom?.name || (loading ? 'Loading...' : 'Classroom')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isEditing && !isLocked && (
              <button
                type="button"
                onClick={() => setShowDeleteModal(true)}
                aria-label="Delete PDF test"
                title="Delete PDF test"
                className="inline-flex items-center justify-center w-10 h-10 rounded bg-light-surface-container-lowest text-light-error border border-light-outline-variant hover:bg-light-error-container transition-colors"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  delete
                </span>
              </button>
            )}
            <span
              className={`inline-flex items-center px-2.5 py-1 rounded-full font-label text-label-md shrink-0 capitalize ${
                status === 'published'
                  ? 'bg-light-primary-tint text-light-on-primary-tint'
                  : status === 'scheduled'
                  ? 'bg-violet-tint text-on-violet-tint'
                  : status === 'closed'
                  ? 'bg-light-surface-container text-light-on-surface-variant'
                  : 'bg-warning-container text-on-warning-container'
              }`}
            >
              {status}
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-page-margin py-6 flex flex-col gap-5">
        {loading ? (
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 font-body text-body-md text-light-on-surface-variant">
            Loading PDF test editor...
          </div>
        ) : (
          <>
            {error && (
              <div
                role="alert"
                className="p-3 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm flex items-start gap-2"
              >
                <span
                  className="material-symbols-outlined text-title-md shrink-0 mt-0.5"
                  aria-hidden="true"
                >
                  error
                </span>
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="p-3 rounded bg-success-container text-on-success-container font-body text-body-sm flex items-center gap-2"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  check_circle
                </span>
                <span>{notice}</span>
              </div>
            )}

            {status === 'scheduled' && scheduledPublishAt && (
              <div className="p-3.5 rounded bg-violet-tint text-on-violet-tint border border-light-outline-variant flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
                    schedule
                  </span>
                  <span className="font-body text-body-md">
                    Scheduled to publish automatically on{' '}
                    <strong className="font-semibold">{formatISTDateTime(scheduledPublishAt)}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  disabled={scheduling}
                  onClick={handleCancelSchedule}
                  className="min-h-[36px] px-3 py-1.5 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-md hover:bg-light-surface-container-low shrink-0"
                >
                  Cancel schedule
                </button>
              </div>
            )}

            {isLocked && (
              <div className="p-3.5 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-md text-light-on-surface-variant">
                This test is {status} and cannot be edited.
              </div>
            )}

            {/* Test Metadata */}
            <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 flex flex-col gap-4">
              <label className="flex flex-col gap-1.5 w-full">
                <span className="font-label text-label-md text-light-on-surface">Test title</span>
                <input
                  type="text"
                  value={title}
                  disabled={isLocked}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Enter test title"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-on-surface-variant font-body text-body-md focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary-tint disabled:opacity-70"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Duration (minutes)
                  </span>
                  <input
                    type="number"
                    min="1"
                    max="300"
                    step="1"
                    disabled={isLocked}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(e.target.value)}
                    inputMode="numeric"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-md tabular-nums focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary-tint disabled:opacity-70"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Subject (optional)
                  </span>
                  <input
                    type="text"
                    disabled={isLocked}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g. Physics"
                    maxLength={60}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface placeholder:text-light-on-surface-variant font-body text-body-md focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary-tint disabled:opacity-70"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Total number of questions
                  </span>
                  <input
                    type="number"
                    min="1"
                    max="200"
                    step="1"
                    disabled={isLocked}
                    value={totalQuestionsInput}
                    onChange={(e) => handleTotalQuestionsChange(e.target.value)}
                    inputMode="numeric"
                    placeholder="e.g. 20"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-md tabular-nums focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary-tint disabled:opacity-70"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Answer review policy
                  </span>
                  <select
                    disabled={isLocked}
                    value={answerReleasePolicy}
                    onChange={(e) => setAnswerReleasePolicy(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary-tint disabled:opacity-70"
                  >
                    <option value="manual">Manual release (default)</option>
                    <option value="immediate">Immediate after submission</option>
                    <option value="disabled">Disabled</option>
                  </select>
                </label>

                <div className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Scoring rule
                  </span>
                  <div className="min-h-[44px] px-3.5 py-2.5 rounded bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-2">
                    <span className="font-body text-body-md text-light-on-surface-variant">
                      1 mark / question
                    </span>
                    <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                      {answerKey.length} total marks
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* Question Paper PDF Upload & Preview (Compact Section) */}
            <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-col gap-0.5 min-w-0">
                  <h2 className="font-headline text-headline-sm text-light-on-surface">
                    Question paper PDF
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Unlocked single PDF document up to {maxPdfSizeMb} MB.
                  </p>
                </div>
                {uploadingPdf && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-light-primary-tint text-light-primary font-label text-label-sm">
                    <span className="w-3 h-3 rounded-full border-2 border-light-primary border-t-transparent animate-spin" />
                    Uploading PDF...
                  </span>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                disabled={isLocked || uploadingPdf}
                onChange={handleFileChange}
                className="sr-only"
                aria-label="Upload question paper PDF"
              />

              {!hasAttachedPdf ? (
                <button
                  type="button"
                  disabled={isLocked || uploadingPdf}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full border-2 border-dashed border-light-outline-variant hover:border-light-primary rounded-md px-4 py-4 flex items-center justify-between gap-3 text-left bg-light-surface-container-low hover:bg-light-primary-tint/40 transition-colors duration-state-change ease-state-change disabled:opacity-60"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-full bg-light-primary-tint text-light-primary flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                        upload_file
                      </span>
                    </span>
                    <div className="flex flex-col min-w-0">
                      <span className="font-title text-title-md text-light-on-surface truncate">
                        {uploadingPdf ? 'Uploading PDF...' : 'Select question paper PDF'}
                      </span>
                      <span className="font-body text-body-sm text-light-on-surface-variant">
                        Tap to browse (.pdf, max {maxPdfSizeMb} MB)
                      </span>
                    </div>
                  </div>
                  <span className="min-h-[36px] px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md shrink-0 inline-flex items-center">
                    Choose file
                  </span>
                </button>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="p-3 rounded-md border border-light-outline-variant bg-light-surface-container-low flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-10 h-10 rounded bg-light-primary-tint text-light-primary flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                          picture_as_pdf
                        </span>
                      </span>
                      <div className="flex flex-col min-w-0">
                        <span className="font-title text-title-sm text-light-on-surface truncate">
                          {pendingPdfFile?.name || uploadedPdfMeta?.originalName || 'question-paper.pdf'}
                        </span>
                        <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                          {formatBytes(pendingPdfFile?.size ?? uploadedPdfMeta?.sizeBytes ?? 0)} ·{' '}
                          {pendingPdfFile ? 'Ready to upload on save' : 'Stored securely'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowPreview((v) => !v)}
                        className="min-h-[38px] px-3 py-1.5 rounded bg-light-primary-tint text-light-primary border border-light-outline-variant hover:bg-light-surface-container font-label text-label-md inline-flex items-center gap-1.5 transition-colors duration-state-change ease-state-change"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          {showPreview ? 'visibility_off' : 'visibility'}
                        </span>
                        <span>{showPreview ? 'Hide preview' : 'Preview PDF'}</span>
                      </button>

                      {!isLocked && (
                        <>
                          <button
                            type="button"
                            disabled={uploadingPdf}
                            onClick={() => fileInputRef.current?.click()}
                            className="min-h-[38px] px-3 py-1.5 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low font-label text-label-md disabled:opacity-60 transition-colors duration-state-change ease-state-change"
                          >
                            {uploadingPdf ? 'Replacing...' : 'Replace'}
                          </button>

                          <button
                            type="button"
                            disabled={uploadingPdf || status === 'scheduled'}
                            onClick={handleRemovePdf}
                            title={
                              status === 'scheduled'
                                ? 'Cancel schedule to remove PDF, or use Replace'
                                : 'Remove question paper PDF'
                            }
                            className="min-h-[38px] px-3 py-1.5 rounded bg-light-surface-container-lowest text-light-error border border-light-outline-variant hover:bg-light-error-container font-label text-label-md disabled:opacity-50 transition-colors duration-state-change ease-state-change"
                          >
                            Remove
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {showPreview && (
                    <Suspense
                      fallback={
                        <div className="h-[420px] rounded-md border border-light-outline-variant bg-light-surface-dim flex items-center justify-center font-body text-body-md text-light-on-surface-variant">
                          Loading PDF preview...
                        </div>
                      }
                    >
                      <PdfPaperViewer
                        localFile={pendingPdfFile}
                        pdfUrl={!pendingPdfFile ? teacherPdfStreamUrl : ''}
                        title="Teacher PDF preview"
                        className="h-[460px]"
                      />
                    </Suspense>
                  )}
                </div>
              )}
            </section>

            {/* Dynamic Answer Key Rows */}
            <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 flex flex-col gap-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <h2 className="font-headline text-headline-sm text-light-on-surface">
                    Answer key
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Select one correct option (A–D) per question. Incomplete keys can be saved as a
                    draft; all answers are required to schedule or publish.
                  </p>
                </div>

                <span
                  className={`inline-flex items-center px-2.5 py-1 rounded-full font-label text-label-md tabular-nums shrink-0 ${
                    answerKey.length > 0 && configuredCount === answerKey.length
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-warning-container text-on-warning-container'
                  }`}
                >
                  {configuredCount} / {answerKey.length} configured
                </span>
              </div>

              {answerKey.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <div className="w-full h-1.5 rounded-full bg-light-surface-container overflow-hidden">
                    <div
                      className={`h-full transition-all duration-surface-enter ease-surface-enter ${
                        configuredCount === answerKey.length ? 'bg-success' : 'bg-light-primary'
                      }`}
                      style={{ width: `${answerProgressPct}%` }}
                    />
                  </div>
                  {missingQuestionNumbers.length > 0 && (
                    <p
                      className={`font-body text-body-sm ${
                        highlightMissing ? 'text-light-error font-medium' : 'text-light-on-surface-variant'
                      }`}
                    >
                      Missing answers:{' '}
                      {missingQuestionNumbers
                        .slice(0, 10)
                        .map((n) => `Q${n}`)
                        .join(', ')}
                      {missingQuestionNumbers.length > 10
                        ? ` (+${missingQuestionNumbers.length - 10} more)`
                        : ''}
                    </p>
                  )}
                </div>
              )}

              {answerKey.length === 0 ? (
                <div className="p-4 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-md text-light-on-surface-variant">
                  Enter the total number of questions above to generate answer key rows.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {answerKey.map((selectedIdx, qIndex) => {
                    const isConfigured =
                      Number.isInteger(selectedIdx) && selectedIdx >= 0 && selectedIdx <= 3;
                    return (
                      <div
                        key={qIndex}
                        className={`px-3 py-2.5 rounded-md border flex items-center justify-between gap-2 transition-colors duration-state-change ease-state-change ${
                          isConfigured
                            ? 'border-success/40 bg-success-container/25'
                            : highlightMissing
                            ? 'border-light-error bg-light-error-container/20'
                            : 'border-light-outline-variant bg-light-surface-container-lowest'
                        }`}
                      >
                        <span className="font-mono text-mono-md text-light-on-surface tabular-nums min-w-[46px]">
                          Q{qIndex + 1}:
                        </span>
                        <div
                          role="radiogroup"
                          aria-label={`Correct answer for Question ${qIndex + 1}`}
                          className="flex items-center gap-1.5"
                        >
                          {LETTERS.map((letter, optIdx) => {
                            const isSelected = selectedIdx === optIdx;
                            return (
                              <button
                                key={letter}
                                type="button"
                                role="radio"
                                aria-checked={isSelected}
                                disabled={isLocked}
                                onClick={() => handleSelectAnswer(qIndex, optIdx)}
                                className={`min-w-[44px] h-11 rounded font-mono text-mono-md transition duration-state-change ease-state-change active:scale-95 disabled:opacity-70 ${
                                  isSelected
                                    ? 'bg-success text-on-success border-2 border-success shadow-sm'
                                    : 'bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary'
                                }`}
                              >
                                {letter}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {!loading && !isLocked && (
        <footer className="fixed bottom-0 inset-x-0 z-20 bg-light-surface/95 backdrop-blur border-t border-light-outline-variant pb-safe">
          <div className="max-w-4xl mx-auto px-page-margin py-3 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={saving || publishing || scheduling || uploadingPdf}
              onClick={handleSaveDraft}
              className="flex-1 min-w-[120px] inline-flex items-center justify-center min-h-[44px] px-3.5 py-2.5 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low disabled:opacity-60 transition-colors duration-state-change ease-state-change font-label text-label-lg"
            >
              {saving ? 'Saving...' : 'Save as draft'}
            </button>
            <button
              type="button"
              disabled={saving || publishing || scheduling || uploadingPdf}
              onClick={handleOpenScheduleModal}
              className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2.5 rounded bg-violet-tint text-on-violet-tint border border-light-outline-variant hover:bg-light-tertiary-container disabled:opacity-60 transition-colors duration-state-change ease-state-change font-label text-label-lg"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                schedule
              </span>
              <span>{status === 'scheduled' ? 'Reschedule' : 'Schedule'}</span>
            </button>
            <button
              type="button"
              disabled={saving || publishing || scheduling || uploadingPdf}
              onClick={handlePublish}
              className="flex-1 min-w-[130px] inline-flex items-center justify-center min-h-[44px] px-3.5 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 transition-colors duration-state-change ease-state-change font-label text-label-lg"
            >
              {publishing ? 'Publishing...' : 'Publish now'}
            </button>
          </div>
        </footer>
      )}

      {showScheduleModal && (
        <div
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-page-margin"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pdf-schedule-modal-title"
        >
          <div className="w-full max-w-md bg-light-surface-container-lowest border border-light-outline-variant rounded-lg shadow-md p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2
                id="pdf-schedule-modal-title"
                className="font-headline text-headline-md text-light-on-surface"
              >
                {status === 'scheduled' ? 'Reschedule publication' : 'Schedule publication'}
              </h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowScheduleModal(false)}
                className="w-10 h-10 inline-flex items-center justify-center rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <form className="flex flex-col gap-4" onSubmit={handleConfirmSchedule}>
              <label className="flex flex-col gap-1.5 w-full">
                <span className="font-label text-label-md text-light-on-surface">
                  Publication date &amp; time (IST)
                </span>
                <input
                  type="datetime-local"
                  value={scheduleInputIST}
                  min={getDefaultISTScheduleValue(1)}
                  onChange={(e) => setScheduleInputIST(e.target.value)}
                  required
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-mono text-mono-md focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary-tint"
                />
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Entered in IST (UTC+05:30) and stored in UTC. Students cannot view or start the
                  test until this time.
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowScheduleModal(false)}
                  className="min-h-[44px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={scheduling}
                  className="min-h-[44px] px-5 py-2 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container disabled:opacity-60 font-label text-label-lg"
                >
                  {scheduling ? 'Scheduling...' : 'Confirm schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showDeleteModal && (
        <div
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-page-margin"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-pdf-test-modal-title"
        >
          <div className="w-full max-w-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-lg shadow-lg p-5 flex flex-col gap-4 animate-enter">
            <div className="flex flex-col gap-1.5">
              <h2
                id="delete-pdf-test-modal-title"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Delete PDF test?
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Are you sure you want to permanently delete{' '}
                <strong className="font-semibold">{title || 'this PDF test'}</strong> and its
                uploaded question paper?
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setShowDeleteModal(false)}
                className="flex-1 min-h-[42px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteTest}
                className="flex-1 min-h-[42px] px-4 py-2 rounded bg-light-error text-light-on-error font-label text-label-lg disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Delete test'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
