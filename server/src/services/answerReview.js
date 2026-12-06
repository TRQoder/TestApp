import { evaluateAttemptBreakdown } from './attemptScoring.js';

export const VALID_RELEASE_POLICIES = ['immediate', 'manual', 'disabled'];

export const canStudentReviewAttempt = (test, attempt) => {
  if (!test || !attempt || attempt.status === 'in_progress') {
    return false;
  }
  const { answersReleased } = test.getEffectiveReleaseState();
  return answersReleased;
};

export const buildReviewPayload = ({ test, classroom, attempt, studentUser = null }) => {
  const { answerReleasePolicy, answersReleased } = test.getEffectiveReleaseState();
  const breakdown = evaluateAttemptBreakdown(attempt, test);

  const payload = {
    test: {
      id: test._id.toString(),
      title: test.title,
      subject: test.subject || classroom?.subject || '',
      classroomId: classroom?._id ? classroom._id.toString() : test.classroom.toString(),
      classroomName: classroom?.name || '',
      teacherName: classroom?.teacher?.name || '',
      durationMinutes: test.durationMinutes,
      testType: typeof test.getNormalizedTestType === 'function' ? test.getNormalizedTestType() : 'MANUAL',
      hasPdf: typeof test.hasPdfFile === 'function' ? test.hasPdfFile() : false,
      questionCount: test.questions.length,
      status: test.status,
      answerReleasePolicy,
      answersReleased,
    },
    attempt: {
      id: attempt._id.toString(),
      status: attempt.status,
      startedAt: attempt.startedAt.toISOString(),
      submittedAt: attempt.submittedAt ? attempt.submittedAt.toISOString() : null,
      score: attempt.score ?? breakdown.correctCount,
      totalQuestions: attempt.totalQuestions ?? test.questions.length,
      percentage:
        attempt.percentage ??
        (test.questions.length > 0
          ? Math.round((breakdown.correctCount / test.questions.length) * 10000) / 100
          : 0),
      correctCount: breakdown.correctCount,
      incorrectCount: breakdown.incorrectCount,
      skippedCount: breakdown.skippedCount,
    },
    questions: breakdown.items,
  };

  if (studentUser) {
    payload.student = {
      id: studentUser._id ? studentUser._id.toString() : studentUser.id,
      name: studentUser.name,
      email: studentUser.email,
    };
  }

  return payload;
};
