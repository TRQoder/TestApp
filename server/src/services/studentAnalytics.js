import mongoose from 'mongoose';
import { Attempt } from '../models/Attempt.js';
import { Classroom } from '../models/Classroom.js';
import { Membership } from '../models/Membership.js';
import { Test } from '../models/Test.js';
import { evaluateAttemptBreakdown, reconcileIfExpired } from './attemptScoring.js';
import { reconcileScheduledTests } from './testScheduling.js';

export const getTeacherStudentAnalyticsData = async ({
  teacherId,
  entryClassroom,
  studentUser,
  page = 1,
  limit = 10,
}) => {
  await reconcileScheduledTests();
  const teacherObjectId = new mongoose.Types.ObjectId(teacherId);
  const studentObjectId = new mongoose.Types.ObjectId(studentUser._id);

  // Verify student belongs to or has an attempt in the requested entry classroom
  const [entryMembership, entryAttemptExists] = await Promise.all([
    Membership.findOne({ classroom: entryClassroom._id, student: studentObjectId }).select('_id status'),
    Attempt.exists({ classroom: entryClassroom._id, student: studentObjectId }),
  ]);

  if (!entryMembership && !entryAttemptExists) {
    return { notInClassroom: true };
  }

  // Scope strictly to classrooms owned by this teacher
  const teacherClassrooms = await Classroom.find({ teacher: teacherObjectId }).select(
    'name subject joinCode'
  );
  const classroomMap = new Map(teacherClassrooms.map((c) => [c._id.toString(), c]));
  const teacherClassroomIds = teacherClassrooms.map((c) => c._id);

  const [approvedMemberships, rawAttempts] = await Promise.all([
    Membership.find({
      classroom: { $in: teacherClassroomIds },
      student: studentObjectId,
      status: 'approved',
    }).select('classroom'),
    Attempt.find({
      classroom: { $in: teacherClassroomIds },
      student: studentObjectId,
    }).sort({ submittedAt: -1, createdAt: -1 }),
  ]);

  const authorizedClassroomIdSet = new Set([entryClassroom._id.toString()]);
  for (const m of approvedMemberships) {
    authorizedClassroomIdSet.add(m.classroom.toString());
  }
  for (const a of rawAttempts) {
    authorizedClassroomIdSet.add(a.classroom.toString());
  }

  const authorizedClassroomIds = Array.from(authorizedClassroomIdSet)
    .filter((id) => classroomMap.has(id))
    .map((id) => new mongoose.Types.ObjectId(id));

  const assignedTests = await Test.find({
    classroom: { $in: authorizedClassroomIds },
    status: { $in: ['published', 'closed'] },
  }).sort({ publishedAt: -1, createdAt: -1 });

  const testMap = new Map(assignedTests.map((t) => [t._id.toString(), t]));

  // Reconcile any overdue in-progress attempts before aggregating
  const now = new Date();
  const attemptByTestId = new Map();
  for (const rawAttempt of rawAttempts) {
    if (!authorizedClassroomIdSet.has(rawAttempt.classroom.toString())) continue;
    const testDoc = testMap.get(rawAttempt.test.toString()) || null;
    const reconciled = await reconcileIfExpired(rawAttempt, testDoc, now);
    attemptByTestId.set(reconciled.test.toString(), reconciled);
  }

  // MongoDB aggregation over finalized attempts for summary stats
  const [aggSummary] = await Attempt.aggregate([
    {
      $match: {
        classroom: { $in: authorizedClassroomIds },
        student: studentObjectId,
        status: { $in: ['submitted', 'expired'] },
      },
    },
    {
      $group: {
        _id: null,
        completedTests: { $sum: 1 },
        averagePercentage: { $avg: '$percentage' },
        highestPercentage: { $max: '$percentage' },
        lowestPercentage: { $min: '$percentage' },
        highestScore: { $max: '$score' },
        lowestScore: { $min: '$score' },
      },
    },
  ]);

  let correctCount = 0;
  let incorrectCount = 0;
  let skippedCount = 0;

  const finalizedEntries = [];
  const subjectBuckets = new Map();

  for (const attempt of attemptByTestId.values()) {
    if (attempt.status !== 'submitted' && attempt.status !== 'expired') {
      continue;
    }

    const testDoc = testMap.get(attempt.test.toString()) || (await Test.findById(attempt.test));
    const classroomDoc = classroomMap.get(attempt.classroom.toString());
    if (!testDoc) continue;

    let cCount = attempt.correctCount;
    let iCount = attempt.incorrectCount;
    let sCount = attempt.skippedCount;

    if (cCount === null || iCount === null || sCount === null) {
      const breakdown = evaluateAttemptBreakdown(attempt, testDoc);
      cCount = breakdown.correctCount;
      iCount = breakdown.incorrectCount;
      sCount = breakdown.skippedCount;
    }

    correctCount += cCount;
    incorrectCount += iCount;
    skippedCount += sCount;

    const subject = (testDoc.subject || classroomDoc?.subject || '').trim();
    const percentage = attempt.percentage ?? 0;

    finalizedEntries.push({
      attemptId: attempt._id.toString(),
      testId: testDoc._id.toString(),
      title: testDoc.title,
      classroomName: classroomDoc?.name || '',
      subject,
      score: attempt.score ?? cCount,
      totalQuestions: attempt.totalQuestions ?? testDoc.questions.length,
      percentage,
      submittedAt: attempt.submittedAt ? attempt.submittedAt.toISOString() : null,
      sortTime: attempt.submittedAt ? attempt.submittedAt.getTime() : attempt.createdAt.getTime(),
    });

    if (subject) {
      const bucket = subjectBuckets.get(subject) || {
        subject,
        testCount: 0,
        percentageSum: 0,
        correctCount: 0,
        incorrectCount: 0,
        skippedCount: 0,
      };
      bucket.testCount += 1;
      bucket.percentageSum += percentage;
      bucket.correctCount += cCount;
      bucket.incorrectCount += iCount;
      bucket.skippedCount += sCount;
      subjectBuckets.set(subject, bucket);
    }
  }

  finalizedEntries.sort((a, b) => a.sortTime - b.sortTime);
  const trend = finalizedEntries.map(({ sortTime: _st, ...entry }) => entry);

  const subjectPerformance = Array.from(subjectBuckets.values()).map((bucket) => {
    const answered = bucket.correctCount + bucket.incorrectCount;
    return {
      subject: bucket.subject,
      testCount: bucket.testCount,
      averagePercentage: Math.round((bucket.percentageSum / bucket.testCount) * 10) / 10,
      correctCount: bucket.correctCount,
      incorrectCount: bucket.incorrectCount,
      skippedCount: bucket.skippedCount,
      accuracy: answered > 0 ? Math.round((bucket.correctCount / answered) * 1000) / 10 : null,
    };
  });

  // Build complete test history (finalized + in-progress + not-attempted assigned tests)
  const historyAll = assignedTests.map((testDoc) => {
    const attempt = attemptByTestId.get(testDoc._id.toString());
    const classroomDoc = classroomMap.get(testDoc.classroom.toString());
    const { answerReleasePolicy, answersReleased } = testDoc.getEffectiveReleaseState();
    const subject = (testDoc.subject || classroomDoc?.subject || '').trim();

    const testType = typeof testDoc.getNormalizedTestType === 'function' ? testDoc.getNormalizedTestType() : 'MANUAL';

    if (!attempt) {
      return {
        testId: testDoc._id.toString(),
        title: testDoc.title,
        testType,
        classroomId: testDoc.classroom.toString(),
        classroomName: classroomDoc?.name || '',
        subject,
        status: 'not_attempted',
        attemptId: null,
        score: null,
        totalQuestions: testDoc.questions.length,
        percentage: null,
        submittedAt: null,
        answerReleasePolicy,
        answersReleased,
        sortTime: testDoc.publishedAt ? testDoc.publishedAt.getTime() : testDoc.createdAt.getTime(),
      };
    }

    const isFinalized = attempt.status === 'submitted' || attempt.status === 'expired';
    return {
      testId: testDoc._id.toString(),
      title: testDoc.title,
      testType,
      classroomId: testDoc.classroom.toString(),
      classroomName: classroomDoc?.name || '',
      subject,
      status: attempt.status,
      attemptId: attempt._id.toString(),
      score: isFinalized ? attempt.score : null,
      totalQuestions: isFinalized ? attempt.totalQuestions : testDoc.questions.length,
      percentage: isFinalized ? attempt.percentage : null,
      submittedAt: attempt.submittedAt ? attempt.submittedAt.toISOString() : null,
      answerReleasePolicy,
      answersReleased,
      sortTime: attempt.submittedAt
        ? attempt.submittedAt.getTime()
        : attempt.startedAt.getTime(),
    };
  });

  historyAll.sort((a, b) => b.sortTime - a.sortTime);

  const safeLimit = Math.min(50, Math.max(1, Number.parseInt(limit, 10) || 10));
  const totalItems = historyAll.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeLimit));
  const safePage = Math.min(totalPages, Math.max(1, Number.parseInt(page, 10) || 1));
  const startIdx = (safePage - 1) * safeLimit;
  const historyItems = historyAll.slice(startIdx, startIdx + safeLimit).map(({ sortTime: _s, ...item }) => item);

  const completedTests = aggSummary?.completedTests || 0;
  const totalAssignedTests = assignedTests.length;
  const pendingTests = assignedTests.filter((t) => {
    const att = attemptByTestId.get(t._id.toString());
    return !att || att.status === 'in_progress';
  }).length;

  const answeredCount = correctCount + incorrectCount;
  const overallAccuracy =
    answeredCount > 0 ? Math.round((correctCount / answeredCount) * 1000) / 10 : null;

  const authorizedClassrooms = authorizedClassroomIds
    .map((id) => classroomMap.get(id.toString()))
    .filter(Boolean)
    .map((c) => ({
      id: c._id.toString(),
      name: c.name,
      subject: c.subject || '',
    }));

  // Highest and lowest test details for clarity
  let highestTest = null;
  let lowestTest = null;
  if (trend.length > 0) {
    highestTest = trend.reduce((best, cur) => (cur.percentage > best.percentage ? cur : best), trend[0]);
    lowestTest = trend.reduce((low, cur) => (cur.percentage < low.percentage ? cur : low), trend[0]);
  }

  return {
    student: {
      id: studentUser._id.toString(),
      name: studentUser.name,
      email: studentUser.email,
      classrooms: authorizedClassrooms,
    },
    metrics: {
      totalAssignedTests,
      completedTests,
      pendingTests,
      averagePercentage:
        completedTests > 0 && aggSummary?.averagePercentage !== null
          ? Math.round(aggSummary.averagePercentage * 10) / 10
          : null,
      highestPercentage:
        completedTests > 0 && aggSummary?.highestPercentage !== null
          ? Math.round(aggSummary.highestPercentage * 10) / 10
          : null,
      lowestPercentage:
        completedTests > 0 && aggSummary?.lowestPercentage !== null
          ? Math.round(aggSummary.lowestPercentage * 10) / 10
          : null,
      highestScore: highestTest
        ? { score: highestTest.score, totalQuestions: highestTest.totalQuestions, percentage: highestTest.percentage }
        : null,
      lowestScore: lowestTest
        ? { score: lowestTest.score, totalQuestions: lowestTest.totalQuestions, percentage: lowestTest.percentage }
        : null,
      overallAccuracy,
      correctCount,
      incorrectCount,
      skippedCount,
      answeredCount,
      totalQuestionsEvaluated: correctCount + incorrectCount + skippedCount,
    },
    trend,
    subjectPerformance,
    history: {
      page: safePage,
      limit: safeLimit,
      totalItems,
      totalPages,
      items: historyItems,
    },
  };
};
