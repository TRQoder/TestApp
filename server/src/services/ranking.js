import { Attempt } from '../models/Attempt.js';
import { computeScoreFromAnswers, reconcileIfExpired } from './attemptScoring.js';

export const computeTimeTakenSeconds = (attempt, durationMinutes) => {
  const endTime = attempt.submittedAt || attempt.deadlineAt;
  if (!attempt.startedAt || !endTime) return null;
  const rawSeconds = Math.round(
    (new Date(endTime).getTime() - new Date(attempt.startedAt).getTime()) / 1000
  );
  const clampedLow = Math.max(0, rawSeconds);
  if (Number.isFinite(durationMinutes) && durationMinutes > 0) {
    return Math.min(clampedLow, durationMinutes * 60);
  }
  return clampedLow;
};

/**
 * Computes standard competition rankings (1, 1, 3, 4) across all finalized attempts
 * for a test. Reconciles overdue in-progress attempts and deduplicates by studentId.
 */
export const computeTestRankings = async (test, { now = new Date(), rawAttempts = null } = {}) => {
  const attempts =
    rawAttempts || (await Attempt.find({ test: test._id }).populate('student', 'name email'));

  const attemptByStudent = new Map();
  for (const rawAttempt of attempts) {
    const reconciled = await reconcileIfExpired(rawAttempt, test, now);
    if (!reconciled) continue;
    const studentId = reconciled.student?._id
      ? reconciled.student._id.toString()
      : reconciled.student.toString();

    const existing = attemptByStudent.get(studentId);
    if (!existing) {
      attemptByStudent.set(studentId, reconciled);
    } else {
      const existingFinal = existing.status !== 'in_progress';
      const candidateFinal = reconciled.status !== 'in_progress';
      if (candidateFinal && !existingFinal) {
        attemptByStudent.set(studentId, reconciled);
      } else if (candidateFinal && existingFinal) {
        const exTime = existing.submittedAt
          ? existing.submittedAt.getTime()
          : Number.MAX_SAFE_INTEGER;
        const candTime = reconciled.submittedAt
          ? reconciled.submittedAt.getTime()
          : Number.MAX_SAFE_INTEGER;
        if (candTime < exTime) {
          attemptByStudent.set(studentId, reconciled);
        }
      }
    }
  }

  const totalMarks = Array.isArray(test.questions) ? test.questions.length : 0;
  const finalizedRows = [];

  for (const [studentId, attempt] of attemptByStudent.entries()) {
    if (attempt.status === 'in_progress') continue;

    let score = attempt.score;
    let totalQuestions = attempt.totalQuestions ?? totalMarks;
    let percentage = attempt.percentage;
    let correctCount = attempt.correctCount;
    let incorrectCount = attempt.incorrectCount;
    let skippedCount = attempt.skippedCount;

    if (
      score === null ||
      score === undefined ||
      correctCount === null ||
      incorrectCount === null ||
      skippedCount === null
    ) {
      const derived = computeScoreFromAnswers(attempt.answersToPlainObject(), test.questions || []);
      score = score ?? derived.score;
      totalQuestions = totalQuestions || derived.totalQuestions;
      percentage = percentage ?? derived.percentage;
      correctCount = correctCount ?? derived.correctCount;
      incorrectCount = incorrectCount ?? derived.incorrectCount;
      skippedCount = skippedCount ?? derived.skippedCount;
    }

    const studentName = attempt.student?.name || 'Student';
    const studentEmail = attempt.student?.email || '';
    const timeTakenSeconds = computeTimeTakenSeconds(attempt, test.durationMinutes);
    const submittedAtIso = attempt.submittedAt ? attempt.submittedAt.toISOString() : null;

    finalizedRows.push({
      attemptId: attempt._id.toString(),
      studentId,
      studentName,
      studentEmail,
      rawStatus: attempt.status,
      score,
      totalMarks: totalQuestions,
      totalQuestions,
      percentage,
      correctCount,
      incorrectCount,
      skippedCount,
      timeTakenSeconds,
      submittedAt: submittedAtIso,
      rank: 1,
    });
  }

  // Sort by obtained marks desc, then fastest time, earlier submission, name
  finalizedRows.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const aTime = a.timeTakenSeconds ?? Number.MAX_SAFE_INTEGER;
    const bTime = b.timeTakenSeconds ?? Number.MAX_SAFE_INTEGER;
    if (aTime !== bTime) return aTime - bTime;
    const aSub = a.submittedAt ? new Date(a.submittedAt).getTime() : Number.MAX_SAFE_INTEGER;
    const bSub = b.submittedAt ? new Date(b.submittedAt).getTime() : Number.MAX_SAFE_INTEGER;
    if (aSub !== bSub) return aSub - bSub;
    const nameCmp = a.studentName.localeCompare(b.studentName);
    if (nameCmp !== 0) return nameCmp;
    return a.studentId.localeCompare(b.studentId);
  });

  // Competition ranking (1, 1, 3, 4) based on obtained marks
  let currentRank = 1;
  for (let i = 0; i < finalizedRows.length; i += 1) {
    if (i > 0 && finalizedRows[i].score < finalizedRows[i - 1].score) {
      currentRank = i + 1;
    }
    finalizedRows[i].rank = currentRank;
  }

  const rankedByStudent = new Map(finalizedRows.map((entry) => [entry.studentId, entry]));
  const topThree = finalizedRows.filter((entry) => entry.rank <= 3);
  const rankingStatus = test.status === 'closed' ? 'final' : 'provisional';

  const submittedCount = finalizedRows.length;
  let scoreSum = 0;
  let percentageSum = 0;
  for (const row of finalizedRows) {
    scoreSum += row.score;
    percentageSum += row.percentage;
  }

  const averageScore =
    submittedCount > 0 ? Math.round((scoreSum / submittedCount) * 10) / 10 : null;
  const averagePercentage =
    submittedCount > 0 ? Math.round((percentageSum / submittedCount) * 10) / 10 : null;

  return {
    rankingStatus,
    attemptByStudent,
    rankedByStudent,
    leaderboard: finalizedRows,
    topThree,
    summary: {
      submittedCount,
      averageScore,
      averagePercentage,
      highestScore: finalizedRows.length > 0 ? finalizedRows[0].score : null,
      lowestScore:
        finalizedRows.length > 0 ? finalizedRows[finalizedRows.length - 1].score : null,
    },
  };
};

export const toPublicLeaderboard = (entries, currentStudentId = null) =>
  entries.map((entry) => ({
    rank: entry.rank,
    studentName: entry.studentName,
    score: entry.score,
    totalMarks: entry.totalMarks,
    totalQuestions: entry.totalQuestions,
    percentage: entry.percentage,
    isCurrentStudent: Boolean(currentStudentId && entry.studentId === currentStudentId.toString()),
  }));
