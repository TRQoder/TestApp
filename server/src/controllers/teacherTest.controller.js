import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Attempt } from '../models/Attempt.js';
import { Membership } from '../models/Membership.js';
import { Test } from '../models/Test.js';
import { User } from '../models/User.js';
import { buildReviewPayload, VALID_RELEASE_POLICIES } from '../services/answerReview.js';
import { reconcileIfExpired } from '../services/attemptScoring.js';
import { computeTestRankings } from '../services/ranking.js';
import {
  emitToClassroom,
  emitToTeacher,
  emitToTeacherClassroom,
  emitToTeacherTest,
  emitToTest,
} from '../services/realtime.js';
import { generateAnswerKeyPdfBuffer } from '../services/answerKeyExport.js';
import {
  deletePdfFile,
  getPdfFileInfo,
  openPdfDownloadStream,
  sanitizePdfFilename,
  uploadPdfBuffer,
  validatePdfBuffer,
} from '../services/pdfStorage.js';
import {
  generateResultsExcelBuffer,
  generateResultsPdfBuffer,
  slugifyFilename,
} from '../services/resultExport.js';
import {
  buildPdfDraftQuestions,
  normalizeTestType,
  sanitizeDraftQuestions,
  validatePublishableTest,
  validateTestBase,
} from '../utils/testValidation.js';

export const createDraftTest = async (req, res, next) => {
  try {
    const testType = normalizeTestType(req.body?.testType);
    if (!testType) {
      return res.status(400).json({ error: 'testType must be MANUAL or PDF' });
    }

    const base = validateTestBase({
      title: req.body?.title,
      durationMinutes: req.body?.durationMinutes,
      subject: req.body?.subject,
      answerReleasePolicy: req.body?.answerReleasePolicy,
    });
    if (base.error) {
      return res.status(400).json({ error: base.error });
    }

    const questionsResult =
      testType === 'PDF'
        ? buildPdfDraftQuestions({
            totalQuestions: req.body?.totalQuestions,
            answerKey: req.body?.answerKey,
            questions: req.body?.questions,
          })
        : sanitizeDraftQuestions(req.body?.questions, { testType: 'MANUAL' });

    if (questionsResult.error) {
      return res.status(400).json({ error: questionsResult.error });
    }

    const isImmediate = base.policy === 'immediate';
    const test = await Test.create({
      classroom: req.classroom._id,
      teacher: req.user.id,
      title: base.cleanTitle,
      subject: base.cleanSubject,
      durationMinutes: base.parsedDuration,
      testType,
      status: 'draft',
      answerReleasePolicy: base.policy,
      answersReleased: isImmediate,
      answersReleasedAt: isImmediate ? new Date() : null,
      questions: questionsResult.sanitized,
    });

    const classroomIdStr = req.classroom._id.toString();
    emitToTeacherClassroom(classroomIdStr, 'test:updated', {
      classroomId: classroomIdStr,
      testId: test._id.toString(),
      action: 'created',
    });
    emitToTeacher(req.user.id, 'test:updated', {
      classroomId: classroomIdStr,
      testId: test._id.toString(),
      action: 'created',
    });

    return res.status(201).json({
      test: test.toTeacherDetail(),
      maxPdfSizeMb: env.pdfMaxSizeMb,
    });
  } catch (err) {
    return next(err);
  }
};

export const getTeacherTestDetail = async (req, res) => {
  const test = req.test;
  return res.status(200).json({
    classroom: {
      id: test.classroom._id.toString(),
      name: test.classroom.name,
      subject: test.classroom.subject || '',
      joinCode: test.classroom.joinCode,
    },
    test: test.toTeacherDetail(),
    maxPdfSizeMb: env.pdfMaxSizeMb,
  });
};

export const updateDraftTest = async (req, res, next) => {
  try {
    const test = req.test;
    if (test.status !== 'draft' && test.status !== 'scheduled') {
      return res.status(409).json({
        error: 'Published or closed tests cannot be edited',
      });
    }

    const currentTestType = test.getNormalizedTestType();
    if (req.body?.testType !== undefined) {
      const requestedType = normalizeTestType(req.body.testType);
      if (!requestedType || requestedType !== currentTestType) {
        return res.status(400).json({ error: 'Test type cannot be changed after creation' });
      }
    }

    const base = validateTestBase({
      title: req.body?.title ?? test.title,
      durationMinutes: req.body?.durationMinutes ?? test.durationMinutes,
      subject: req.body?.subject ?? test.subject,
      answerReleasePolicy: req.body?.answerReleasePolicy ?? test.answerReleasePolicy ?? 'manual',
    });
    if (base.error) {
      return res.status(400).json({ error: base.error });
    }

    if (currentTestType === 'PDF') {
      if (
        req.body?.totalQuestions !== undefined ||
        req.body?.answerKey !== undefined ||
        req.body?.questions !== undefined
      ) {
        const questionsResult = buildPdfDraftQuestions({
          totalQuestions: req.body?.totalQuestions,
          answerKey: req.body?.answerKey,
          questions: req.body?.questions,
          existingQuestions: test.questions,
        });
        if (questionsResult.error) {
          return res.status(400).json({ error: questionsResult.error });
        }
        test.questions = questionsResult.sanitized;
      }
    } else if (req.body?.questions !== undefined) {
      const questionsResult = sanitizeDraftQuestions(req.body.questions, { testType: 'MANUAL' });
      if (questionsResult.error) {
        return res.status(400).json({ error: questionsResult.error });
      }
      test.questions = questionsResult.sanitized;
    }

    test.title = base.cleanTitle;
    test.subject = base.cleanSubject;
    test.durationMinutes = base.parsedDuration;
    test.answerReleasePolicy = base.policy;
    if (base.policy === 'immediate') {
      test.answersReleased = true;
      test.answersReleasedAt = test.answersReleasedAt || new Date();
    } else if (base.policy === 'disabled') {
      test.answersReleased = false;
      test.answersReleasedAt = null;
    } else if (req.body?.answerReleasePolicy === 'manual' && test.answersReleased) {
      test.answersReleased = false;
      test.answersReleasedAt = null;
    }

    await test.save();
    const classroomIdStr = test.classroom?._id
      ? test.classroom._id.toString()
      : test.classroom.toString();
    emitToTeacherClassroom(classroomIdStr, 'test:updated', {
      classroomId: classroomIdStr,
      testId: test._id.toString(),
      status: test.status,
    });

    return res.status(200).json({
      test: test.toTeacherDetail(),
    });
  } catch (err) {
    return next(err);
  }
};

export const deleteDraftTest = async (req, res, next) => {
  try {
    const test = req.test;
    if (test.status === 'published') {
      return res.status(409).json({
        error: 'Published tests must be closed before they can be deleted',
      });
    }

    const classroomIdStr = test.classroom?._id
      ? test.classroom._id.toString()
      : test.classroom.toString();
    const testIdStr = test._id.toString();
    const pdfFileId = test.pdf?.fileId || null;
    await Attempt.deleteMany({ test: test._id });
    await test.deleteOne();
    if (pdfFileId) {
      await deletePdfFile(pdfFileId).catch(() => {});
    }
    emitToClassroom(classroomIdStr, 'test:deleted', {
      classroomId: classroomIdStr,
      testId: testIdStr,
    });
    emitToTest(testIdStr, 'test:deleted', {
      classroomId: classroomIdStr,
      testId: testIdStr,
    });
    emitToTeacher(req.user.id, 'test:deleted', {
      classroomId: classroomIdStr,
      testId: testIdStr,
    });
    return res.status(200).json({ message: 'Test deleted' });
  } catch (err) {
    return next(err);
  }
};

export const uploadTestPdf = async (req, res, next) => {
  try {
    const test = req.test;
    if (test.getNormalizedTestType() !== 'PDF') {
      return res.status(400).json({
        error: 'PDF question papers can only be uploaded to PDF-based tests',
      });
    }

    if (test.status !== 'draft' && test.status !== 'scheduled') {
      return res.status(409).json({
        error: 'Published or closed tests cannot be modified',
      });
    }

    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: 'Please select a PDF file to upload' });
    }

    const validation = validatePdfBuffer(req.file.buffer, env.pdfMaxSizeBytes);
    if (!validation.valid) {
      return res.status(validation.status || 400).json({ error: validation.error });
    }

    const uploaded = await uploadPdfBuffer({
      buffer: req.file.buffer,
      filename: req.file.originalname,
      contentType: 'application/pdf',
      metadata: {
        testId: test._id.toString(),
        classroomId: test.classroom._id ? test.classroom._id.toString() : test.classroom.toString(),
        teacherId: req.user.id,
      },
    });

    const previousFileId = test.pdf?.fileId || null;
    test.pdf = {
      fileId: uploaded.fileId,
      originalName: uploaded.filename,
      mimeType: 'application/pdf',
      sizeBytes: uploaded.sizeBytes,
      uploadedAt: new Date(),
    };
    await test.save();

    if (previousFileId && previousFileId.toString() !== uploaded.fileId.toString()) {
      await deletePdfFile(previousFileId).catch(() => {});
    }

    return res.status(200).json({
      test: test.toTeacherDetail(),
    });
  } catch (err) {
    return next(err);
  }
};

export const removeTestPdf = async (req, res, next) => {
  try {
    const test = req.test;
    if (test.getNormalizedTestType() !== 'PDF') {
      return res.status(400).json({
        error: 'PDF controls only apply to PDF-based tests',
      });
    }

    if (test.status === 'published' || test.status === 'closed') {
      return res.status(409).json({
        error: 'Published or closed tests cannot be modified',
      });
    }

    if (test.status === 'scheduled') {
      return res.status(409).json({
        error: 'Cancel the schedule before removing the question paper PDF, or replace it directly.',
      });
    }

    const previousFileId = test.pdf?.fileId || null;
    test.pdf = null;
    await test.save();

    if (previousFileId) {
      await deletePdfFile(previousFileId).catch(() => {});
    }

    return res.status(200).json({
      test: test.toTeacherDetail(),
    });
  } catch (err) {
    return next(err);
  }
};

export const streamTeacherTestPdf = async (req, res, next) => {
  try {
    const test = req.test;
    if (test.getNormalizedTestType() !== 'PDF' || !test.pdf?.fileId) {
      return res.status(404).json({ error: 'Question paper PDF not found' });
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

export const publishTest = async (req, res, next) => {
  try {
    const test = req.test;
    if (test.status === 'closed') {
      return res.status(409).json({ error: 'Closed tests cannot be re-published' });
    }
    if (test.status === 'published') {
      return res.status(200).json({ test: test.toTeacherDetail() });
    }

    const validationError = validatePublishableTest(test);
    if (validationError) {
      return res.status(400).json({ error: validationError });
    }

    test.status = 'published';
    test.publishedAt = new Date();
    test.scheduledPublishAt = null;
    await test.save();

    const classroomIdStr = test.classroom?._id
      ? test.classroom._id.toString()
      : test.classroom.toString();
    const testIdStr = test._id.toString();
    emitToClassroom(classroomIdStr, 'test:published', {
      classroomId: classroomIdStr,
      testId: testIdStr,
      title: test.title,
    });
    emitToTest(testIdStr, 'test:updated', {
      classroomId: classroomIdStr,
      testId: testIdStr,
      status: 'published',
    });
    emitToTeacher(req.user.id, 'test:published', {
      classroomId: classroomIdStr,
      testId: testIdStr,
    });

    return res.status(200).json({
      test: test.toTeacherDetail(),
    });
  } catch (err) {
    return next(err);
  }
};

export const scheduleTest = async (req, res, next) => {
  try {
    const test = req.test;
    if (test.status === 'published' || test.status === 'closed') {
      return res.status(409).json({ error: 'Published or closed tests cannot be scheduled' });
    }

    const rawDate = req.body?.scheduledPublishAt;
    if (!rawDate) {
      return res.status(400).json({ error: 'Scheduled publication date and time are required' });
    }

    const scheduledDate = new Date(rawDate);
    if (Number.isNaN(scheduledDate.getTime())) {
      return res.status(400).json({ error: 'Invalid scheduled publication date and time' });
    }

    if (scheduledDate.getTime() <= Date.now()) {
      return res.status(400).json({
        error: 'Scheduled publication date and time must be in the future',
      });
    }

    const validationError = validatePublishableTest(test);
    if (validationError) {
      return res.status(400).json({ error: validationError });
    }

    test.status = 'scheduled';
    test.scheduledPublishAt = scheduledDate;
    test.publishedAt = null;
    await test.save();

    const classroomIdStr = test.classroom?._id
      ? test.classroom._id.toString()
      : test.classroom.toString();
    emitToTeacherClassroom(classroomIdStr, 'test:updated', {
      classroomId: classroomIdStr,
      testId: test._id.toString(),
      status: 'scheduled',
    });
    emitToTeacher(req.user.id, 'test:updated', {
      classroomId: classroomIdStr,
      testId: test._id.toString(),
      status: 'scheduled',
    });

    return res.status(200).json({
      test: test.toTeacherDetail(),
    });
  } catch (err) {
    return next(err);
  }
};

export const cancelScheduleTest = async (req, res, next) => {
  try {
    const test = req.test;
    if (test.status === 'published' || test.status === 'closed') {
      return res.status(409).json({ error: 'Published or closed tests cannot be unscheduled' });
    }
    if (test.status === 'draft') {
      return res.status(200).json({ test: test.toTeacherDetail() });
    }

    test.status = 'draft';
    test.scheduledPublishAt = null;
    await test.save();

    const classroomIdStr = test.classroom?._id
      ? test.classroom._id.toString()
      : test.classroom.toString();
    emitToTeacherClassroom(classroomIdStr, 'test:updated', {
      classroomId: classroomIdStr,
      testId: test._id.toString(),
      status: 'draft',
    });
    emitToTeacher(req.user.id, 'test:updated', {
      classroomId: classroomIdStr,
      testId: test._id.toString(),
      status: 'draft',
    });

    return res.status(200).json({
      test: test.toTeacherDetail(),
    });
  } catch (err) {
    return next(err);
  }
};

export const closeTest = async (req, res, next) => {
  try {
    const test = req.test;
    if (test.status === 'draft' || test.status === 'scheduled') {
      return res.status(409).json({ error: 'Tests must be published before closing' });
    }
    if (test.status === 'closed') {
      return res.status(200).json({ test: test.toTeacherDetail() });
    }

    test.status = 'closed';
    test.closedAt = new Date();
    await test.save();

    const classroomIdStr = test.classroom?._id
      ? test.classroom._id.toString()
      : test.classroom.toString();
    const testIdStr = test._id.toString();
    emitToClassroom(classroomIdStr, 'test:closed', {
      classroomId: classroomIdStr,
      testId: testIdStr,
      title: test.title,
    });
    emitToTest(testIdStr, 'test:updated', {
      classroomId: classroomIdStr,
      testId: testIdStr,
      status: 'closed',
    });
    emitToTeacherTest(testIdStr, 'test:updated', {
      classroomId: classroomIdStr,
      testId: testIdStr,
      status: 'closed',
    });
    emitToTeacher(req.user.id, 'test:closed', {
      classroomId: classroomIdStr,
      testId: testIdStr,
    });

    return res.status(200).json({
      test: test.toTeacherDetail(),
    });
  } catch (err) {
    return next(err);
  }
};

export const getTeacherTestResults = async (req, res, next) => {
  try {
    const test = req.test;
    const now = new Date();

    const approvedMemberships = await Membership.find({
      classroom: test.classroom._id,
      status: 'approved',
    }).populate('student', 'name email');

    const rankingData = await computeTestRankings(test, { now });
    const { attemptByStudent, rankedByStudent, leaderboard, topThree, rankingStatus } = rankingData;

    const seenStudentIds = new Set();
    const studentEntries = [];

    for (const membership of approvedMemberships) {
      if (!membership.student) continue;
      const sid = membership.student._id.toString();
      seenStudentIds.add(sid);
      studentEntries.push({
        id: sid,
        name: membership.student.name,
        email: membership.student.email,
      });
    }

    for (const [sid, attempt] of attemptByStudent.entries()) {
      if (!seenStudentIds.has(sid) && attempt.student) {
        studentEntries.push({
          id: sid,
          name: attempt.student.name,
          email: attempt.student.email,
        });
      }
    }

    let inProgressCount = 0;
    let notAttemptedCount = 0;

    const results = studentEntries.map((student) => {
      const attempt = attemptByStudent.get(student.id);

      if (!attempt) {
        notAttemptedCount += 1;
        return {
          studentId: student.id,
          name: student.name,
          email: student.email,
          status: 'not_attempted',
          rawStatus: null,
          rank: null,
          score: null,
          totalMarks: test.questions.length,
          totalQuestions: test.questions.length,
          percentage: null,
          correctCount: null,
          incorrectCount: null,
          skippedCount: null,
          timeTakenSeconds: null,
          submittedAt: null,
          remainingSeconds: null,
        };
      }

      if (attempt.status === 'in_progress') {
        inProgressCount += 1;
        const remainingSeconds = Math.max(
          0,
          Math.ceil((attempt.deadlineAt.getTime() - now.getTime()) / 1000)
        );
        return {
          studentId: student.id,
          name: student.name,
          email: student.email,
          status: 'in_progress',
          rawStatus: 'in_progress',
          rank: null,
          score: null,
          totalMarks: test.questions.length,
          totalQuestions: test.questions.length,
          percentage: null,
          correctCount: null,
          incorrectCount: null,
          skippedCount: null,
          timeTakenSeconds: null,
          submittedAt: null,
          remainingSeconds,
        };
      }

      const ranked = rankedByStudent.get(student.id);
      return {
        studentId: student.id,
        attemptId: attempt._id.toString(),
        name: student.name,
        email: student.email,
        status: 'submitted',
        rawStatus: attempt.status,
        rank: ranked?.rank ?? null,
        score: ranked?.score ?? attempt.score ?? 0,
        totalMarks: ranked?.totalMarks ?? attempt.totalQuestions ?? test.questions.length,
        totalQuestions: ranked?.totalQuestions ?? attempt.totalQuestions ?? test.questions.length,
        percentage: ranked?.percentage ?? attempt.percentage ?? 0,
        correctCount: ranked?.correctCount ?? attempt.correctCount ?? 0,
        incorrectCount: ranked?.incorrectCount ?? attempt.incorrectCount ?? 0,
        skippedCount: ranked?.skippedCount ?? attempt.skippedCount ?? 0,
        timeTakenSeconds: ranked?.timeTakenSeconds ?? null,
        submittedAt: ranked?.submittedAt ?? (attempt.submittedAt ? attempt.submittedAt.toISOString() : null),
        remainingSeconds: null,
      };
    });

    // Order submitted students by rank ascending, then in_progress, then not_attempted alphabetically
    const statusOrder = { submitted: 0, in_progress: 1, not_attempted: 2 };
    results.sort((a, b) => {
      const sCmp = statusOrder[a.status] - statusOrder[b.status];
      if (sCmp !== 0) return sCmp;
      if (a.status === 'submitted' && b.status === 'submitted') {
        if ((a.rank ?? Number.MAX_SAFE_INTEGER) !== (b.rank ?? Number.MAX_SAFE_INTEGER)) {
          return (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER);
        }
        const aTime = a.timeTakenSeconds ?? Number.MAX_SAFE_INTEGER;
        const bTime = b.timeTakenSeconds ?? Number.MAX_SAFE_INTEGER;
        if (aTime !== bTime) return aTime - bTime;
      }
      return a.name.localeCompare(b.name);
    });

    const { answerReleasePolicy, answersReleased } = test.getEffectiveReleaseState();

    return res.status(200).json({
      classroom: {
        id: test.classroom._id.toString(),
        name: test.classroom.name,
        subject: test.classroom.subject || '',
        joinCode: test.classroom.joinCode,
      },
      test: {
        id: test._id.toString(),
        title: test.title,
        subject: test.subject || '',
        durationMinutes: test.durationMinutes,
        testType: test.getNormalizedTestType(),
        hasPdf: test.hasPdfFile(),
        questionCount: test.questions.length,
        maximumMarks: test.questions.length,
        status: test.status,
        answerReleasePolicy,
        answersReleased,
        answersReleasedAt: test.answersReleasedAt,
      },
      rankingStatus,
      topThree,
      leaderboard,
      summary: {
        totalStudents: results.length,
        submittedCount: rankingData.summary.submittedCount,
        inProgressCount,
        notAttemptedCount,
        averageScore: rankingData.summary.averageScore,
        averagePercentage: rankingData.summary.averagePercentage,
        highestScore: rankingData.summary.highestScore,
        lowestScore: rankingData.summary.lowestScore,
      },
      results,
    });
  } catch (err) {
    return next(err);
  }
};

export const updateTestReleasePolicy = async (req, res, next) => {
  try {
    const test = req.test;
    const { answerReleasePolicy, answersReleased } = req.body || {};

    if (answerReleasePolicy === undefined && answersReleased === undefined) {
      return res.status(400).json({
        error: 'Provide answerReleasePolicy or answersReleased to update',
      });
    }

    if (answerReleasePolicy !== undefined) {
      if (!VALID_RELEASE_POLICIES.includes(answerReleasePolicy)) {
        return res.status(400).json({
          error: 'Answer release policy must be immediate, manual, or disabled',
        });
      }
      test.answerReleasePolicy = answerReleasePolicy;
    }

    const effectivePolicy = test.answerReleasePolicy || 'manual';

    if (effectivePolicy === 'immediate') {
      test.answersReleased = true;
      test.answersReleasedAt = test.answersReleasedAt || new Date();
    } else if (effectivePolicy === 'disabled') {
      if (answersReleased === true && answerReleasePolicy === undefined) {
        return res.status(409).json({
          error: 'Answer review is disabled for this test. Switch policy to manual or immediate first.',
        });
      }
      test.answersReleased = false;
      test.answersReleasedAt = null;
    } else {
      // manual policy
      if (answersReleased !== undefined) {
        if (typeof answersReleased !== 'boolean') {
          return res.status(400).json({ error: 'answersReleased must be a boolean' });
        }
        test.answersReleased = answersReleased;
        test.answersReleasedAt = answersReleased ? new Date() : null;
      } else if (answerReleasePolicy === 'manual') {
        test.answersReleased = false;
        test.answersReleasedAt = null;
      }
    }

    await test.save();
    const classroomIdStr = test.classroom?._id
      ? test.classroom._id.toString()
      : test.classroom.toString();
    const testIdStr = test._id.toString();
    const releaseState = test.getEffectiveReleaseState();
    emitToClassroom(classroomIdStr, 'test:release_updated', {
      classroomId: classroomIdStr,
      testId: testIdStr,
      ...releaseState,
    });
    emitToTest(testIdStr, 'test:release_updated', {
      classroomId: classroomIdStr,
      testId: testIdStr,
      ...releaseState,
    });

    return res.status(200).json({
      test: test.toTeacherSummary(),
    });
  } catch (err) {
    return next(err);
  }
};

export const getTeacherAttemptReview = async (req, res, next) => {
  try {
    const { attemptId } = req.params;
    if (!mongoose.isValidObjectId(attemptId)) {
      return res.status(400).json({ error: 'Invalid attempt ID' });
    }

    let attempt = await Attempt.findById(attemptId);
    if (!attempt) {
      return res.status(404).json({ error: 'Attempt not found' });
    }

    const test = await Test.findById(attempt.test).populate({
      path: 'classroom',
      select: 'name subject teacher',
      populate: { path: 'teacher', select: 'name' },
    });

    if (!test || !test.classroom) {
      return res.status(404).json({ error: 'Test not found' });
    }

    if (test.classroom.teacher._id.toString() !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you do not own this classroom' });
    }

    attempt = await reconcileIfExpired(attempt, test);
    if (attempt.status === 'in_progress') {
      return res.status(409).json({
        error: 'This attempt is still in progress and cannot be reviewed yet',
      });
    }

    const studentUser = await User.findById(attempt.student).select('name email');

    return res.status(200).json(
      buildReviewPayload({
        test,
        classroom: test.classroom,
        attempt,
        studentUser,
      })
    );
  } catch (err) {
    return next(err);
  }
};

export const exportResultsPdf = async (req, res, next) => {
  try {
    const test = req.test;
    const now = new Date();
    const rankingData = await computeTestRankings(test, { now });
    const pdfBuffer = await generateResultsPdfBuffer({
      test,
      classroom: test.classroom,
      rankingData,
      generatedAt: now,
    });

    const filename = `${slugifyFilename(test.title, 'test')}-results.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(pdfBuffer.length));
    return res.status(200).send(pdfBuffer);
  } catch (err) {
    return next(err);
  }
};

export const exportResultsExcel = async (req, res, next) => {
  try {
    const test = req.test;
    const now = new Date();
    const rankingData = await computeTestRankings(test, { now });
    const xlsxBuffer = await generateResultsExcelBuffer({
      test,
      classroom: test.classroom,
      rankingData,
      generatedAt: now,
    });

    const filename = `${slugifyFilename(test.title, 'test')}-results.xlsx`;
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(xlsxBuffer.length));
    return res.status(200).send(xlsxBuffer);
  } catch (err) {
    return next(err);
  }
};

export const exportAnswerKeyPdf = async (req, res, next) => {
  try {
    const test = req.test;
    if (test.status !== 'published' && test.status !== 'closed') {
      return res.status(409).json({
        error: 'Answer key can only be downloaded for published or closed tests',
      });
    }

    const pdfBuffer = await generateAnswerKeyPdfBuffer({
      test,
      classroom: test.classroom,
      generatedAt: new Date(),
    });

    const filename = `${slugifyFilename(test.title, 'test')}-answer-key.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(pdfBuffer.length));
    return res.status(200).send(pdfBuffer);
  } catch (err) {
    return next(err);
  }
};
