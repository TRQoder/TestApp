import { Attempt } from '../models/Attempt.js';
import { Test } from '../models/Test.js';
import {
  emitToTeacherClassroom,
  emitToTeacherTest,
  emitToTest,
  emitToUser,
} from './realtime.js';

export const computeScoreFromAnswers = (answersObj, questions) => {
  let score = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let skippedCount = 0;
  const totalQuestions = questions.length;

  for (const question of questions) {
    const qId = question._id.toString();
    const selected = answersObj[qId];

    if (!Number.isInteger(selected) || selected < 0 || selected > 3) {
      skippedCount += 1;
    } else if (selected === question.correctOptionIndex) {
      correctCount += 1;
      score += 1;
    } else {
      incorrectCount += 1;
    }
  }

  const percentage =
    totalQuestions > 0 ? Math.round((score / totalQuestions) * 10000) / 100 : 0;

  return {
    score,
    totalQuestions,
    percentage,
    correctCount,
    incorrectCount,
    skippedCount,
  };
};

export const evaluateAttemptBreakdown = (attempt, test) => {
  const answersObj = attempt.answersToPlainObject();
  const questions = test?.questions || [];
  let correctCount = 0;
  let incorrectCount = 0;
  let skippedCount = 0;

  const items = questions.map((question, index) => {
    const qId = question._id.toString();
    const rawSelected = answersObj[qId];
    const hasSelection = Number.isInteger(rawSelected) && rawSelected >= 0 && rawSelected <= 3;
    const selectedOptionIndex = hasSelection ? rawSelected : null;

    let status = 'skipped';
    let marksEarned = 0;

    if (!hasSelection) {
      skippedCount += 1;
    } else if (selectedOptionIndex === question.correctOptionIndex) {
      status = 'correct';
      marksEarned = 1;
      correctCount += 1;
    } else {
      status = 'incorrect';
      incorrectCount += 1;
    }

    return {
      questionId: qId,
      questionNumber: index + 1,
      text: question.text,
      options: [...question.options],
      selectedOptionIndex,
      correctOptionIndex: question.correctOptionIndex,
      status,
      marksEarned,
      maxMarks: 1,
    };
  });

  return {
    correctCount,
    incorrectCount,
    skippedCount,
    items,
  };
};

export const finalizeAttempt = async (
  attempt,
  testDoc = null,
  { reason = 'submitted', now = new Date() } = {}
) => {
  if (!attempt) return null;

  const targetStatus = reason === 'expired' ? 'expired' : 'submitted';

  // Atomically claim transition out of in_progress so concurrent answer writes cannot land after finalization
  let claimedFinalization = false;
  let finalized = await Attempt.findOneAndUpdate(
    { _id: attempt._id, status: 'in_progress' },
    {
      $set: {
        status: targetStatus,
        submittedAt: now,
      },
    },
    { new: true }
  );

  if (finalized) {
    claimedFinalization = true;
  } else {
    finalized = await Attempt.findById(attempt._id);
    if (!finalized) return null;
    if (finalized.scoredAt && finalized.correctCount !== null) return finalized;
  }

  if (!finalized.scoredAt || finalized.correctCount === null) {
    const test = testDoc || (await Test.findById(finalized.test));
    if (test) {
      const answersObj = finalized.answersToPlainObject();
      const {
        score,
        totalQuestions,
        percentage,
        correctCount,
        incorrectCount,
        skippedCount,
      } = computeScoreFromAnswers(answersObj, test.questions);
      const scored = await Attempt.findOneAndUpdate(
        {
          _id: finalized._id,
          $or: [{ scoredAt: null }, { correctCount: null }],
        },
        {
          $set: {
            score,
            totalQuestions,
            percentage,
            correctCount,
            incorrectCount,
            skippedCount,
            scoredAt: finalized.scoredAt || new Date(),
          },
        },
        { new: true }
      );
      if (scored) {
        finalized = scored;
      } else {
        finalized = await Attempt.findById(finalized._id);
      }
    }
  }

  if (claimedFinalization && finalized) {
    const testIdStr = finalized.test.toString();
    const classroomIdStr = finalized.classroom.toString();
    const attemptIdStr = finalized._id.toString();
    const studentIdStr = finalized.student.toString();

    emitToTeacherTest(testIdStr, 'attempt:finalized', {
      testId: testIdStr,
      attemptId: attemptIdStr,
      studentId: studentIdStr,
      status: finalized.status,
    });
    emitToTeacherClassroom(classroomIdStr, 'attempt:finalized', {
      classroomId: classroomIdStr,
      testId: testIdStr,
      attemptId: attemptIdStr,
    });
    emitToTest(testIdStr, 'attempt:leaderboard_updated', {
      testId: testIdStr,
    });
    emitToUser(studentIdStr, 'attempt:finalized', {
      attemptId: attemptIdStr,
      testId: testIdStr,
      status: finalized.status,
    });
  }

  return finalized;
};

export const reconcileIfExpired = async (attempt, testDoc = null, now = new Date()) => {
  if (!attempt) {
    return attempt;
  }
  if (attempt.status === 'in_progress') {
    if (now < attempt.deadlineAt) {
      return attempt;
    }
    return finalizeAttempt(attempt, testDoc, { reason: 'expired', now: attempt.deadlineAt });
  }
  if (!attempt.scoredAt || attempt.correctCount === null) {
    return finalizeAttempt(attempt, testDoc, {
      reason: attempt.status === 'expired' ? 'expired' : 'submitted',
      now: attempt.submittedAt || attempt.deadlineAt,
    });
  }
  return attempt;
};

export const reconcileExpiredAttempts = async () => {
  const now = new Date();
  const expiredAttempts = await Attempt.find({
    status: 'in_progress',
    deadlineAt: { $lte: now },
  }).limit(100);

  for (const attempt of expiredAttempts) {
    await finalizeAttempt(attempt, null, { reason: 'expired', now: attempt.deadlineAt });
  }

  return expiredAttempts.length;
};
