import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { useToast } from '../context/ToastContext';
import {
  formatISTDateTime,
  getDefaultISTScheduleValue,
  istInputValueToUTC,
  utcToISTInputValue,
} from '../utils/time';

const createEmptyQuestion = () => ({
  text: '',
  options: ['', '', '', ''],
  correctOptionIndex: 0,
});

export default function TestEditorPage() {
  const { classroomId: paramClassroomId, testId } = useParams();
  const isEditing = Boolean(testId);
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [classroom, setClassroom] = useState(null);
  const [classroomId, setClassroomId] = useState(paramClassroomId || '');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(20);
  const [answerReleasePolicy, setAnswerReleasePolicy] = useState('manual');
  const [status, setStatus] = useState('draft');
  const [scheduledPublishAt, setScheduledPublishAt] = useState(null);
  const [questions, setQuestions] = useState([createEmptyQuestion()]);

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
    let active = true;
    setLoading(true);
    setError('');

    const load = async () => {
      try {
        if (isEditing) {
          const data = await apiFetch(`/teacher/tests/${testId}`);
          if (!active) return;
          if (!data?.test || !data?.classroom) {
            setError('Unable to load complete test details.');
            return;
          }
          if (data.test.testType === 'PDF') {
            active = false;
            navigate(`/teacher/tests/${testId}/edit-pdf`, { replace: true });
            return;
          }
          setClassroom(data.classroom);
          setClassroomId(data.classroom.id);
          setTitle(data.test.title || '');
          setSubject(data.test.subject || '');
          setDurationMinutes(data.test.durationMinutes ?? 20);
          setAnswerReleasePolicy(data.test.answerReleasePolicy || 'manual');
          setStatus(data.test.status || 'draft');
          setScheduledPublishAt(data.test.scheduledPublishAt || null);
          if (data.test.scheduledPublishAt) {
            setScheduleInputIST(utcToISTInputValue(data.test.scheduledPublishAt));
          }
          setQuestions(
            Array.isArray(data.test.questions) && data.test.questions.length > 0
              ? data.test.questions
              : [createEmptyQuestion()]
          );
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
          setError(err.message || 'Unable to load test editor');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    return () => {
      active = false;
    };
  }, [isEditing, navigate, paramClassroomId, testId]);

  const isLocked = status === 'published' || status === 'closed';

  const updateQuestionText = (qIndex, value) => {
    setQuestions((prev) =>
      prev.map((q, idx) => (idx === qIndex ? { ...q, text: value } : q))
    );
  };

  const updateOptionText = (qIndex, optIndex, value) => {
    setQuestions((prev) =>
      prev.map((q, idx) => {
        if (idx !== qIndex) return q;
        const nextOptions = [...q.options];
        nextOptions[optIndex] = value;
        return { ...q, options: nextOptions };
      })
    );
  };

  const updateCorrectOption = (qIndex, optIndex) => {
    setQuestions((prev) =>
      prev.map((q, idx) => (idx === qIndex ? { ...q, correctOptionIndex: optIndex } : q))
    );
  };

  const addQuestion = () => {
    setQuestions((prev) => [...prev, createEmptyQuestion()]);
  };

  const removeQuestion = (qIndex) => {
    setQuestions((prev) => prev.filter((_, idx) => idx !== qIndex));
  };

  const saveDraftInternal = async () => {
    const payload = {
      title,
      subject,
      durationMinutes: Number(durationMinutes),
      answerReleasePolicy,
      questions: questions.map((q) => ({
        text: q.text,
        options: q.options,
        correctOptionIndex: q.correctOptionIndex,
      })),
    };

    if (isEditing) {
      const data = await apiFetch(`/teacher/tests/${testId}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      return data.test;
    }

    const data = await apiFetch(`/teacher/classrooms/${classroomId}/tests`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return data.test;
  };

  const handleSaveDraft = async () => {
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const saved = await saveDraftInternal();
      setNotice('Draft saved.');
      if (!isEditing) {
        navigate(`/teacher/tests/${saved.id}/edit`, { replace: true });
      }
    } catch (err) {
      setError(err.message || 'Unable to save draft');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    setError('');
    setNotice('');
    setPublishing(true);
    try {
      const saved = await saveDraftInternal();
      await apiFetch(`/teacher/tests/${saved.id}/publish`, {
        method: 'POST',
      });
      const targetClassroomId = saved.classroomId || classroomId;
      navigate(targetClassroomId ? `/teacher/classrooms/${targetClassroomId}` : '/teacher', {
        replace: true,
      });
    } catch (err) {
      setError(err.message || 'Unable to publish test');
    } finally {
      setPublishing(false);
    }
  };

  const handleOpenScheduleModal = () => {
    setError('');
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
      setStatus(res.test.status);
      setScheduledPublishAt(res.test.scheduledPublishAt);
      setShowScheduleModal(false);
      setNotice(`Scheduled for ${formatISTDateTime(res.test.scheduledPublishAt)}.`);
      if (!isEditing) {
        navigate(`/teacher/tests/${saved.id}/edit`, { replace: true });
      }
    } catch (err) {
      setError(err.message || 'Unable to schedule test');
    } finally {
      setScheduling(false);
    }
  };

  const handleCancelSchedule = async () => {
    if (!isEditing) return;
    setError('');
    setNotice('');
    setScheduling(true);
    try {
      const res = await apiFetch(`/teacher/tests/${testId}/cancel-schedule`, {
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

  const handleDeleteTest = async () => {
    if (!isEditing) return;
    setError('');
    setDeleting(true);
    try {
      await apiFetch(`/teacher/tests/${testId}`, { method: 'DELETE' });
      showToast('Test deleted', { type: 'success' });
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
        <div className="max-w-3xl mx-auto px-page-margin h-16 flex items-center justify-between gap-3">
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
              <h1 className="font-headline text-headline-sm text-light-on-surface truncate">
                {isEditing ? 'Edit MCQ test' : 'Create MCQ test'}
              </h1>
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
                aria-label="Delete test"
                title="Delete test"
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

      <main className="flex-1 w-full max-w-3xl mx-auto px-page-margin py-6 flex flex-col gap-5">
        {loading ? (
          <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-6 font-body text-body-md text-light-on-surface-variant">
            Loading test editor...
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                  <div className="min-h-[44px] px-3.5 py-2.5 rounded bg-light-surface-container-low border border-light-outline-variant flex items-center">
                    <span className="font-body text-body-md text-light-on-surface-variant">
                      1 mark / question
                    </span>
                  </div>
                </div>
              </div>
            </section>

            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-light-on-surface">Questions</h2>
              <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                {questions.length} {questions.length === 1 ? 'question' : 'questions'} ·{' '}
                {questions.length} {questions.length === 1 ? 'mark' : 'marks'}
              </span>
            </div>

            <div className="flex flex-col gap-4">
              {questions.map((question, qIndex) => (
                <article
                  key={qIndex}
                  className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 flex flex-col gap-4"
                >
                  <header className="flex items-center justify-between gap-2">
                    <span className="font-title text-title-md text-light-primary tabular-nums">
                      Question {qIndex + 1}
                    </span>
                    {!isLocked && (
                      <button
                        type="button"
                        aria-label={`Delete question ${qIndex + 1}`}
                        onClick={() => removeQuestion(qIndex)}
                        className="w-9 h-9 inline-flex items-center justify-center rounded text-light-on-surface-variant hover:text-light-error hover:bg-light-error-container transition-colors duration-state-change ease-state-change"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          delete
                        </span>
                      </button>
                    )}
                  </header>

                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">
                      Question text
                    </span>
                    <textarea
                      rows={2}
                      disabled={isLocked}
                      value={question.text}
                      onChange={(e) => updateQuestionText(qIndex, e.target.value)}
                      placeholder="Enter question stem"
                      className="w-full px-3.5 py-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-md focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary-tint disabled:opacity-70"
                    />
                  </label>

                  <div className="flex flex-col gap-2">
                    <span className="font-label text-label-md text-light-on-surface">
                      Options (select the correct answer)
                    </span>
                    {question.options.map((optText, optIndex) => {
                      const isCorrect = question.correctOptionIndex === optIndex;
                      const letter = String.fromCharCode(65 + optIndex);
                      return (
                        <div key={optIndex} className="flex items-center gap-2.5">
                          <input
                            type="radio"
                            name={`q-${qIndex}-correct`}
                            checked={isCorrect}
                            disabled={isLocked}
                            onChange={() => updateCorrectOption(qIndex, optIndex)}
                            aria-label={`Mark option ${letter} as correct`}
                            className="w-5 h-5 text-light-primary border-light-outline-variant focus:ring-light-primary"
                          />
                          <input
                            type="text"
                            disabled={isLocked}
                            value={optText}
                            onChange={(e) => updateOptionText(qIndex, optIndex, e.target.value)}
                            placeholder={`Option ${letter}`}
                            className={`flex-1 min-h-[44px] px-3 py-2 rounded border text-light-on-surface font-body text-body-md focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary-tint disabled:opacity-70 ${
                              isCorrect
                                ? 'bg-light-primary-tint border-light-primary'
                                : 'bg-light-surface-container-lowest border-light-outline-variant'
                            }`}
                          />
                        </div>
                      );
                    })}
                  </div>
                </article>
              ))}
            </div>

            {!isLocked && (
              <button
                type="button"
                onClick={addQuestion}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded bg-light-surface-container-lowest text-light-primary border border-light-outline-variant hover:bg-light-primary-tint transition-colors duration-state-change ease-state-change"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  add
                </span>
                <span className="font-label text-label-lg">Add question</span>
              </button>
            )}
          </>
        )}
      </main>

      {!loading && !isLocked && (
        <footer className="fixed bottom-0 inset-x-0 z-20 bg-light-surface/95 backdrop-blur border-t border-light-outline-variant pb-safe">
          <div className="max-w-3xl mx-auto px-page-margin py-3 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={saving || publishing || scheduling}
              onClick={handleSaveDraft}
              className="flex-1 min-w-[120px] inline-flex items-center justify-center min-h-[44px] px-3.5 py-2.5 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low disabled:opacity-60 transition-colors duration-state-change ease-state-change font-label text-label-lg"
            >
              {saving ? 'Saving...' : 'Save as draft'}
            </button>
            <button
              type="button"
              disabled={saving || publishing || scheduling}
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
              disabled={saving || publishing || scheduling}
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
          aria-labelledby="schedule-modal-title"
        >
          <div className="w-full max-w-md bg-light-surface-container-lowest border border-light-outline-variant rounded-lg shadow-md p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2
                id="schedule-modal-title"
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
          aria-labelledby="delete-manual-test-modal-title"
        >
          <div className="w-full max-w-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-lg shadow-lg p-5 flex flex-col gap-4 animate-enter">
            <div className="flex flex-col gap-1.5">
              <h2
                id="delete-manual-test-modal-title"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                Delete test?
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Are you sure you want to permanently delete{' '}
                <strong className="font-semibold">{title || 'this test'}</strong>? This cannot be
                undone.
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
