import mongoose from 'mongoose';
import { Attempt } from '../models/Attempt.js';
import { Membership } from '../models/Membership.js';
import { Test } from '../models/Test.js';
import { buildReviewPayload, canStudentReviewAttempt } from '../services/answerReview.js';
import { finalizeAttempt, reconcileIfExpired } from '../services/attemptScoring.js';
import { emitToTeacherTest } from '../services/realtime.js';
import {
  getPdfFileInfo,
  openPdfDownloadStream,
  sanitizePdfFilename,
} from '../services/pdfStorage.js';
import {
  computeTestRankings,
  computeTimeTakenSeconds,
  toPublicLeaderboard,
} from '../services/ranking.js';

const sanitizeAttemptTest = (test) => {
  const testType = typeof test.getNormalizedTestType === 'function' ? test.getNormalizedTestType() : 'MANUAL';
  return {
    id: test._id.toString(),
    classroomId: test.classroom?._id ? test.classroom._id.toString() : test.classroom.toString(),
    classroomName: test.classroom?.name || '',
    title: test.title,
    subject: test.subject || '',
    durationMinutes: test.durationMinutes,
    testType,
    hasPdf: typeof test.hasPdfFile === 'function' ? test.hasPdfFile() : false,
    questionCount: test.questions.length,
    status: test.status,
    questions: test.questions.map((q) => ({
      id: q._id.toString(),
      text: testType === 'PDF' ? '' : q.text,
      options: testType === 'PDF' ? ['A', 'B', 'C', 'D'] : [...q.options],
    })),
  };
};

export const startOrResumeAttempt = async (req, res, next) => {
  try {
    const test = req.test;
    const now = new Date();

    let attempt = await Attempt.findOne({
      test: test._id,
      student: req.user.id,
    });

    if (attempt) {
      attempt = await reconcileIfExpired(attempt, test, now);
      return res.status(200).json({
        attempt: attempt.toStudentAttemptPayload(now),
        test: sanitizeAttemptTest(test),
      });
    }

    if (test.status !== 'published') {
      return res.status(409).json({
        error: 'This test is closed and no longer accepts new attempts',
      });
    }

    const startedAt = now;
    const deadlineAt = new Date(startedAt.getTime() + test.durationMinutes * 60 * 1000);

    try {
      attempt = await Attempt.create({
        test: test._id,
        classroom: test.classroom._id,
        student: req.user.id,
        status: 'in_progress',
        startedAt,
        deadlineAt,
      });

      emitToTeacherTest(test._id, 'attempt:started', {
        testId: test._id.toString(),
        attemptId: attempt._id.toString(),
        studentId: req.user.id,
      });

      return res.status(201).json({
        attempt: attempt.toStudentAttemptPayload(now),
        test: sanitizeAttemptTest(test),
      });
    } catch (err) {
      if (err.code === 11000) {
        let existing = await Attempt.findOne({
          test: test._id,
          student: req.user.id,
        });
        existing = await reconcileIfExpired(existing, test, now);
        return res.status(200).json({
          attempt: existing.toStudentAttemptPayload(now),
          test: sanitizeAttemptTest(test),
        });
      }
      throw err;
    }
  } catch (err) {
    return next(err);
  }
};

export const getAttempt = async (req, res, next) => {
  try {
    const { attemptId } = req.params;
    if (!mongoose.isValidObjectId(attemptId)) {
      return res.status(400).json({ error: 'Invalid attempt ID' });
    }

    let attempt = await Attempt.findById(attemptId);
    if (!attempt) {
      return res.status(404).json({ error: 'Attempt not found' });
    }

    if (attempt.student.toString() !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you do not own this attempt' });
    }

    const isApproved = await Membership.exists({
      classroom: attempt.classroom,
      student: req.user.id,
      status: 'approved',
    });
    if (!isApproved) {
      return res.status(403).json({ error: 'Forbidden: approved classroom membership required' });
    }

    const test = await Test.findById(attempt.test).populate('classroom', 'name');
    if (!test) {
      return res.status(404).json({ error: 'Test not found' });
    }

    const now = new Date();
    attempt = await reconcileIfExpired(attempt, test, now);

    return res.status(200).json({
      attempt: attempt.toStudentAttemptPayload(now),
      test: sanitizeAttemptTest(test),
    });
  } catch (err) {
    return next(err);
  }
};

export const saveAnswer = async (req, res, next) => {
  try {
    const { attemptId } = req.params;
    const questionId = typeof req.body?.questionId === 'string' ? req.body.questionId.trim() : '';
    const selectedOptionIndex = req.body?.selectedOptionIndex;

    if (!mongoose.isValidObjectId(attemptId)) {
      return res.status(400).json({ error: 'Invalid attempt ID' });
    }

    if (!questionId) {
      return res.status(400).json({ error: 'questionId is required' });
    }

    const isClear = selectedOptionIndex === null;
    if (
      !isClear &&
      (!Number.isInteger(selectedOptionIndex) ||
        selectedOptionIndex < 0 ||
        selectedOptionIndex > 3)
    ) {
      return res
        .status(400)
        .json({ error: 'selectedOptionIndex must be an integer between 0 and 3, or null to clear' });
    }

    const attempt = await Attempt.findById(attemptId);
    if (!attempt) {
      return res.status(404).json({ error: 'Attempt not found' });
    }

    if (attempt.student.toString() !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you do not own this attempt' });
    }

    const test = await Test.findById(attempt.test);
    if (!test) {
      return res.status(404).json({ error: 'Test not found' });
    }

    const validQuestion = test.questions.some((q) => q._id.toString() === questionId);
    if (!validQuestion) {
      return res.status(400).json({ error: 'Question does not belong to this test' });
    }

    const now = new Date();
    const updateOp = isClear
      ? { $unset: { [`answers.${questionId}`]: '' } }
      : { $set: { [`answers.${questionId}`]: selectedOptionIndex } };

    const updated = await Attempt.findOneAndUpdate(
      {
        _id: attempt._id,
        student: req.user.id,
        status: 'in_progress',
        deadlineAt: { $gt: now },
      },
      updateOp,
      { new: true }
    );

    if (!updated) {
      const latest = await Attempt.findById(attempt._id);
      if (latest && latest.status !== 'in_progress') {
        return res.status(409).json({
          error: 'Attempt has already been submitted',
          status: latest.status,
        });
      }

      if (latest && now >= latest.deadlineAt) {
        await reconcileIfExpired(latest, test, now);
        return res.status(409).json({
          error: 'Test time has expired',
          status: 'expired',
        });
      }

      return res.status(409).json({ error: 'Unable to save answer' });
    }

    return res.status(200).json({
      attemptId: updated._id.toString(),
      questionId,
      selectedOptionIndex,
      savedAt: now.toISOString(),
      serverNow: now.toISOString(),
    });
  } catch (err) {
    return next(err);
  }
};

export const submitAttempt = async (req, res, next) => {
  try {
    const { attemptId } = req.params;
    if (!mongoose.isValidObjectId(attemptId)) {
      return res.status(400).json({ error: 'Invalid attempt ID' });
    }

    const attempt = await Attempt.findById(attemptId);
    if (!attempt) {
      return res.status(404).json({ error: 'Attempt not found' });
    }

    if (attempt.student.toString() !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you do not own this attempt' });
    }

    const test = await Test.findById(attempt.test);
    if (!test) {
      return res.status(404).json({ error: 'Test not found' });
    }

    const now = new Date();
    const reason =
      attempt.status === 'in_progress' && now >= attempt.deadlineAt ? 'expired' : 'submitted';
    const finalNow = reason === 'expired' ? attempt.deadlineAt : now;

    const finalized = await finalizeAttempt(attempt, test, { reason, now: finalNow });

    return res.status(200).json({
      attempt: finalized.toStudentAttemptPayload(now),
    });
  } catch (err) {
    return next(err);
  }
};

export const getStudentAttemptResult = async (req, res, next) => {
  try {
    const { attemptId } = req.params;
    if (!mongoose.isValidObjectId(attemptId)) {
      return res.status(400).json({ error: 'Invalid attempt ID' });
    }

    let attempt = await Attempt.findById(attemptId);
    if (!attempt) {
      return res.status(404).json({ error: 'Attempt not found' });
    }

    if (attempt.student.toString() !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you do not own this attempt' });
    }

    const test = await Test.findById(attempt.test).populate({
      path: 'classroom',
      select: 'name subject teacher',
      populate: { path: 'teacher', select: 'name' },
    });
    if (!test) {
      return res.status(404).json({ error: 'Test not found' });
    }

    const now = new Date();
    attempt = await reconcileIfExpired(attempt, test, now);

    if (attempt.status === 'in_progress') {
      return res.status(409).json({
        error: 'Test attempt is still in progress',
        status: attempt.status,
      });
    }

    const { answerReleasePolicy, answersReleased } = test.getEffectiveReleaseState();
    const canReview = canStudentReviewAttempt(test, attempt);
    const rankingData = await computeTestRankings(test, { now });
    const ownRanked = rankingData.rankedByStudent.get(req.user.id.toString());

    return res.status(200).json({
      test: {
        id: test._id.toString(),
        classroomId: test.classroom?._id ? test.classroom._id.toString() : test.classroom.toString(),
        classroomName: test.classroom?.name || '',
        teacherName: test.classroom?.teacher?.name || '',
        subject: test.subject || test.classroom?.subject || '',
        title: test.title,
        durationMinutes: test.durationMinutes,
        testType: test.getNormalizedTestType(),
        hasPdf: test.hasPdfFile(),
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
        score: attempt.score,
        totalQuestions: attempt.totalQuestions,
        percentage: attempt.percentage,
        correctCount: ownRanked?.correctCount ?? attempt.correctCount ?? null,
        incorrectCount: ownRanked?.incorrectCount ?? attempt.incorrectCount ?? null,
        skippedCount: ownRanked?.skippedCount ?? attempt.skippedCount ?? null,
        timeTakenSeconds:
          ownRanked?.timeTakenSeconds ?? computeTimeTakenSeconds(attempt, test.durationMinutes),
      },
      ranking: {
        rank: ownRanked?.rank ?? null,
        totalParticipants: rankingData.leaderboard.length,
        rankingStatus: rankingData.rankingStatus,
        topThree: toPublicLeaderboard(rankingData.topThree, req.user.id),
      },
      canReview,
    });
  } catch (err) {
    return next(err);
  }
};

export const getStudentAttemptReview = async (req, res, next) => {
  try {
    const { attemptId } = req.params;
    if (!mongoose.isValidObjectId(attemptId)) {
      return res.status(400).json({ error: 'Invalid attempt ID' });
    }

    let attempt = await Attempt.findById(attemptId);
    if (!attempt) {
      return res.status(404).json({ error: 'Attempt not found' });
    }

    if (attempt.student.toString() !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you do not own this attempt' });
    }

    const test = await Test.findById(attempt.test).populate({
      path: 'classroom',
      select: 'name subject teacher',
      populate: { path: 'teacher', select: 'name' },
    });
    if (!test) {
      return res.status(404).json({ error: 'Test not found' });
    }

    const now = new Date();
    attempt = await reconcileIfExpired(attempt, test, now);

    if (attempt.status === 'in_progress') {
      return res.status(409).json({
        error: 'Answer review is only available after the attempt is submitted',
        status: attempt.status,
      });
    }

    const { answerReleasePolicy, answersReleased } = test.getEffectiveReleaseState();
    const canReview = canStudentReviewAttempt(test, attempt);

    if (!canReview) {
      return res.status(200).json({
        canReview: false,
        answerReleasePolicy,
        answersReleased: false,
        test: {
          id: test._id.toString(),
          classroomId: test.classroom?._id ? test.classroom._id.toString() : test.classroom.toString(),
          classroomName: test.classroom?.name || '',
          teacherName: test.classroom?.teacher?.name || '',
          subject: test.subject || test.classroom?.subject || '',
          title: test.title,
          testType: test.getNormalizedTestType(),
          hasPdf: test.hasPdfFile(),
          questionCount: test.questions.length,
        },
        attempt: {
          id: attempt._id.toString(),
          status: attempt.status,
          submittedAt: attempt.submittedAt ? attempt.submittedAt.toISOString() : null,
          score: attempt.score,
          totalQuestions: attempt.totalQuestions,
          percentage: attempt.percentage,
        },
      });
    }

    return res.status(200).json({
      canReview: true,
      ...buildReviewPayload({
        test,
        classroom: test.classroom,
        attempt,
      }),
    });
  } catch (err) {
    return next(err);
  }
};

export const streamStudentAttemptPdf = async (req, res, next) => {
  try {
    const { attemptId } = req.params;
    if (!mongoose.isValidObjectId(attemptId)) {
      return res.status(400).json({ error: 'Invalid attempt ID' });
    }

    let attempt = await Attempt.findById(attemptId);
    if (!attempt) {
      return res.status(404).json({ error: 'Attempt not found' });
    }

    if (attempt.student.toString() !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you do not own this attempt' });
    }

    const isApproved = await Membership.exists({
      classroom: attempt.classroom,
      student: req.user.id,
      status: 'approved',
    });
    if (!isApproved) {
      return res.status(403).json({ error: 'Forbidden: approved classroom membership required' });
    }

    const test = await Test.findById(attempt.test);
    if (!test) {
      return res.status(404).json({ error: 'Test not found' });
    }

    if (test.status !== 'published' && test.status !== 'closed') {
      return res.status(404).json({ error: 'Test not found' });
    }

    attempt = await reconcileIfExpired(attempt, test, new Date());

    if (attempt.status !== 'in_progress' && !canStudentReviewAttempt(test, attempt)) {
      return res.status(403).json({
        error: 'Question paper PDF is locked until answer review is released',
      });
    }

    if (test.getNormalizedTestType() !== 'PDF' || !test.pdf?.fileId) {
      return res.status(404).json({ error: 'Question paper PDF not found for this test' });
    }

    const fileInfo = await getPdfFileInfo(test.pdf.fileId);
    if (!fileInfo) {
      return res.status(404).json({ error: 'Question paper PDF file is missing from storage' });
    }

    const etag = `"${test.pdf.fileId.toString()}"`;
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    const safeName = sanitizePdfFilename(test.pdf.originalName);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.setHeader('Content-Length', String(fileInfo.length));
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('ETag', etag);

    const downloadStream = openPdfDownloadStream(test.pdf.fileId);
    downloadStream.on('error', (streamErr) => {
      if (!res.headersSent) {
        next(streamErr);
      } else {
        res.destroy(streamErr);
      }
    });
    return downloadStream.pipe(res);
  } catch (err) {
    return next(err);
  }
};
