export default function QuestionWorkspace({
  mode = 'attempt',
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
  onPrevious,
  onNext,
  onRequestSubmit,
  submitting = false,
}) {
  const isReview = mode === 'review';
  const safeQuestions = Array.isArray(questions) ? questions : [];
  const totalCount = safeQuestions.length;
  const safeIndex = totalCount > 0 ? Math.min(Math.max(0, currentIndex), totalCount - 1) : 0;
  const currentQuestion = safeQuestions[safeIndex];
  const currentOptions = Array.isArray(currentQuestion?.options) ? currentQuestion.options : [];

  const getAttemptPillStyle = (q, idx) => {
    const isCurrent = idx === currentIndex;
    const isAnswered = Number.isInteger(answers[q.id]);
    if (isCurrent) {
      return 'bg-light-primary text-light-on-primary shadow-sm';
    }
    if (isAnswered) {
      return 'bg-light-primary-tint text-light-on-primary-tint border border-light-primary';
    }
    return 'bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant';
  };

  const getReviewPillStyle = (q, idx) => {
    const isCurrent = idx === currentIndex;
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
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-md tabular-nums">
          Correct · {q.marksEarned} / {q.maxMarks} mark
        </span>
      );
    }
    if (q.status === 'incorrect') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-md tabular-nums">
          Incorrect · {q.marksEarned} / {q.maxMarks} mark
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-md tabular-nums">
        Skipped · 0 / {q.maxMarks} mark
      </span>
    );
  };

  return (
    <div className="min-h-dvh flex flex-col pb-24 bg-light-background">
      <header className="sticky top-0 z-20 bg-light-surface/95 backdrop-blur border-b border-light-outline-variant pt-safe">
        <div className="max-w-3xl mx-auto px-page-margin py-3 flex items-center justify-between gap-2.5">
          {headerLeft}
          {headerRight}
        </div>

        {progressPercent !== null && (
          <div className="w-full h-1 bg-light-surface-container">
            <div
              className="h-1 bg-gradient-to-r from-light-primary to-violet-accent transition-all duration-surface-enter ease-surface-enter"
              style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
            />
          </div>
        )}

        <nav
          aria-label={isReview ? 'Question review navigation' : 'Question navigation'}
          className="max-w-3xl mx-auto px-page-margin py-2.5 border-t border-light-outline-variant/60"
        >
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {safeQuestions.map((q, idx) => (
              <button
                key={q.id || q.questionId || idx}
                type="button"
                onClick={() => onSelectQuestion(idx)}
                aria-current={idx === safeIndex ? 'step' : undefined}
                className={`min-w-[40px] h-10 sm:min-w-[36px] sm:h-9 rounded-full font-mono text-mono-sm tabular-nums shrink-0 transition duration-state-change ease-state-change active:scale-95 ${
                  isReview ? getReviewPillStyle(q, idx) : getAttemptPillStyle(q, idx)
                }`}
              >
                {idx + 1}
              </button>
            ))}
          </div>
        </nav>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-page-margin py-5 flex flex-col gap-4 animate-enter">
        {topNotice}
        {summaryStrip}

        {currentQuestion && (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-lg text-light-primary tabular-nums">
                Question {safeIndex + 1} of {totalCount}
              </span>
              {isReview ? (
                getReviewQuestionBadge(currentQuestion)
              ) : (
                <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  1 mark
                </span>
              )}
            </div>

            <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md shadow-sm p-5 flex flex-col gap-4">
              <h2 id="question-stem" className="font-title text-title-lg text-light-on-surface">
                {currentQuestion.text}
              </h2>

              {isReview ? (
                <div className="flex flex-col gap-3">
                  {currentOptions.map((optionText, optIdx) => {
                    const letter = String.fromCharCode(65 + optIdx);
                    const isCorrectOption = optIdx === currentQuestion.correctOptionIndex;
                    const isSelectedOption = optIdx === currentQuestion.selectedOptionIndex;

                    if (isCorrectOption) {
                      return (
                        <div
                          key={optIdx}
                          className="w-full min-h-[52px] p-3.5 rounded-md border-2 border-success bg-success-container flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-8 h-8 rounded-full bg-success text-on-success font-mono text-mono-sm inline-flex items-center justify-center shrink-0">
                              {letter}
                            </span>
                            <span className="font-body text-body-lg text-light-on-surface">
                              {optionText}
                            </span>
                          </div>
                          <span className="font-label text-label-sm text-on-success-container shrink-0">
                            {isSelectedOption ? 'Your answer · Correct' : 'Correct'}
                          </span>
                        </div>
                      );
                    }

                    if (isSelectedOption) {
                      return (
                        <div
                          key={optIdx}
                          className="w-full min-h-[52px] p-3.5 rounded-md border-2 border-light-error bg-light-error-container flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-8 h-8 rounded-full bg-light-error text-light-on-error font-mono text-mono-sm inline-flex items-center justify-center shrink-0">
                              {letter}
                            </span>
                            <span className="font-body text-body-lg text-light-on-surface">
                              {optionText}
                            </span>
                          </div>
                          <span className="font-label text-label-sm text-light-on-error-container shrink-0">
                            Your answer
                          </span>
                        </div>
                      );
                    }

                    const neutralBg =
                      currentQuestion.status === 'skipped'
                        ? 'bg-light-surface-container-low'
                        : 'bg-light-surface-container-lowest';

                    return (
                      <div
                        key={optIdx}
                        className={`w-full min-h-[52px] p-3.5 rounded-md border border-light-outline-variant ${neutralBg} flex items-center gap-3`}
                      >
                        <span className="w-8 h-8 rounded-full bg-light-surface-container text-light-on-surface-variant font-mono text-mono-sm inline-flex items-center justify-center shrink-0">
                          {letter}
                        </span>
                        <span className="font-body text-body-lg text-light-on-surface">
                          {optionText}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div role="radiogroup" aria-labelledby="question-stem" className="flex flex-col gap-3">
                  {currentOptions.map((optionText, optIdx) => {
                    const selected = answers[currentQuestion.id] === optIdx;
                    const letter = String.fromCharCode(65 + optIdx);
                    return (
                      <button
                        key={optIdx}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => onSelectOption(currentQuestion.id, optIdx)}
                        className={`w-full min-h-[54px] p-3.5 rounded-md text-left flex items-center gap-3 transition duration-state-change ease-state-change active:scale-[0.99] ${
                          selected
                            ? 'border-2 border-light-primary bg-light-primary-tint'
                            : 'border border-light-outline-variant bg-light-surface-container-lowest hover:border-light-primary'
                        }`}
                      >
                        <span
                          className={`w-8 h-8 rounded-full font-mono text-mono-sm inline-flex items-center justify-center shrink-0 ${
                            selected
                              ? 'bg-light-primary text-light-on-primary'
                              : 'bg-light-surface-container text-light-on-surface-variant'
                          }`}
                        >
                          {letter}
                        </span>
                        <span className="font-body text-body-lg text-light-on-surface">
                          {optionText}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      <footer className="fixed bottom-0 inset-x-0 z-20 bg-light-surface/95 backdrop-blur border-t border-light-outline-variant pb-safe">
        <div className="max-w-3xl mx-auto px-page-margin py-3 flex items-center justify-between gap-2.5">
          <button
            type="button"
            disabled={safeIndex === 0}
            onClick={onPrevious}
            className={`${
              isReview ? 'flex-1 justify-center' : ''
            } min-h-[44px] px-4 py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container-low disabled:opacity-50 inline-flex items-center gap-1 transition duration-state-change ease-state-change active:scale-[0.98]`}
          >
            <svg
              className="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m15 18-6-6 6-6" />
            </svg>
            <span>Previous</span>
          </button>

          {!isReview && (
            <button
              type="button"
              disabled={submitting}
              onClick={onRequestSubmit}
              className="min-h-[44px] px-4 py-2 rounded bg-light-primary-tint text-light-on-primary-tint border border-light-outline-variant font-label text-label-lg hover:bg-light-surface-container disabled:opacity-60 transition duration-state-change ease-state-change active:scale-[0.98]"
            >
              Submit test
            </button>
          )}

          <button
            type="button"
            disabled={safeIndex >= totalCount - 1}
            onClick={onNext}
            className={`${
              isReview ? 'flex-1 justify-center' : ''
            } min-h-[44px] px-4 py-2 rounded bg-light-primary text-light-on-primary shadow-sm font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50 inline-flex items-center gap-1 transition duration-state-change ease-state-change active:scale-[0.98]`}
          >
            <span>Next</span>
            <svg
              className="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m9 18 6-6-6-6" />
            </svg>
          </button>
        </div>
      </footer>
    </div>
  );
}
