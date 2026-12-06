import mongoose from 'mongoose';
import { Attempt } from '../models/Attempt.js';
import { Classroom } from '../models/Classroom.js';
import { Membership } from '../models/Membership.js';
import { Test } from '../models/Test.js';
import { reconcileExpiredAttempts } from '../services/attemptScoring.js';
import { deletePdfFile } from '../services/pdfStorage.js';
import {
  emitToClassroom,
  emitToTeacher,
  emitToTeacherClassroom,
  emitToUser,
  evictStudentFromClassroomRooms,
} from '../services/realtime.js';
import { reconcileScheduledTests } from '../services/testScheduling.js';
import { generateUniqueJoinCode } from '../utils/joinCode.js';

export const listTeacherClassrooms = async (req, res, next) => {
  try {
    await reconcileScheduledTests();
    const teacherObjectId = new mongoose.Types.ObjectId(req.user.id);
    const classrooms = await Classroom.find({ teacher: teacherObjectId }).sort({ createdAt: -1 });
    const classroomIds = classrooms.map((c) => c._id);

    const [membershipCounts, testCounts] = classroomIds.length
      ? await Promise.all([
          Membership.aggregate([
            { $match: { classroom: { $in: classroomIds } } },
            {
              $group: {
                _id: { classroom: '$classroom', status: '$status' },
                count: { $sum: 1 },
              },
            },
          ]),
          Test.aggregate([
            { $match: { classroom: { $in: classroomIds } } },
            {
              $group: {
                _id: { classroom: '$classroom', status: '$status' },
                count: { $sum: 1 },
              },
            },
          ]),
        ])
      : [[], []];

    const countMap = new Map();
    for (const row of membershipCounts) {
      const id = row._id.classroom.toString();
      const entry = countMap.get(id) || {
        approved: 0,
        pending: 0,
        totalTests: 0,
        publishedTests: 0,
        scheduledTests: 0,
      };
      if (row._id.status === 'approved') entry.approved = row.count;
      if (row._id.status === 'pending') entry.pending = row.count;
      countMap.set(id, entry);
    }

    for (const row of testCounts) {
      const id = row._id.classroom.toString();
      const entry = countMap.get(id) || {
        approved: 0,
        pending: 0,
        totalTests: 0,
        publishedTests: 0,
        scheduledTests: 0,
      };
      entry.totalTests += row.count;
      if (row._id.status === 'published') entry.publishedTests += row.count;
      if (row._id.status === 'scheduled') entry.scheduledTests += row.count;
      countMap.set(id, entry);
    }

    let pendingRequests = 0;
    let publishedTests = 0;
    let scheduledTests = 0;
    const items = classrooms.map((classroom) => {
      const stats = countMap.get(classroom._id.toString()) || {
        approved: 0,
        pending: 0,
        totalTests: 0,
        publishedTests: 0,
        scheduledTests: 0,
      };
      pendingRequests += stats.pending;
      publishedTests += stats.publishedTests;
      scheduledTests += stats.scheduledTests;
      return {
        ...classroom.toSummary(),
        studentCount: stats.approved,
        pendingRequestCount: stats.pending,
        testCount: stats.totalTests,
        scheduledTestCount: stats.scheduledTests,
      };
    });

    return res.status(200).json({
      classrooms: items,
      metrics: {
        totalClassrooms: items.length,
        pendingRequests,
        publishedTests,
        scheduledTests,
      },
    });
  } catch (err) {
    return next(err);
  }
};

export const createClassroom = async (req, res, next) => {
  try {
    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (rawName.length < 2 || rawName.length > 100) {
      return res.status(400).json({ error: 'Classroom name must be between 2 and 100 characters' });
    }

    const rawSubject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
    if (rawSubject.length > 60) {
      return res.status(400).json({ error: 'Subject must be at most 60 characters' });
    }

    const joinCode = await generateUniqueJoinCode(rawName);
    const classroom = await Classroom.create({
      name: rawName,
      subject: rawSubject,
      teacher: req.user.id,
      joinCode,
    });

    const summary = {
      ...classroom.toSummary(),
      studentCount: 0,
      pendingRequestCount: 0,
      testCount: 0,
    };
    emitToTeacher(req.user.id, 'classroom:created', { classroom: summary });

    return res.status(201).json({
      classroom: summary,
    });
  } catch (err) {
    return next(err);
  }
};

export const getTeacherClassroomDetail = async (req, res, next) => {
  try {
    const classroom = req.classroom;
    await Promise.all([reconcileExpiredAttempts(), reconcileScheduledTests()]);

    const [approvedMemberships, pendingRequestCount, tests] = await Promise.all([
      Membership.find({ classroom: classroom._id, status: 'approved' })
        .populate('student', 'name email')
        .sort({ reviewedAt: -1, createdAt: -1 }),
      Membership.countDocuments({ classroom: classroom._id, status: 'pending' }),
      Test.find({ classroom: classroom._id }).sort({ createdAt: -1 }),
    ]);

    const testIds = tests.map((t) => t._id);
    const submittedAgg = testIds.length
      ? await Attempt.aggregate([
          {
            $match: {
              test: { $in: testIds },
              status: { $in: ['submitted', 'expired'] },
            },
          },
          { $group: { _id: '$test', count: { $sum: 1 } } },
        ])
      : [];

    const submittedCountByTest = new Map(
      submittedAgg.map((row) => [row._id.toString(), row.count])
    );

    const approvedStudents = approvedMemberships
      .filter((m) => m.student)
      .map((m) => ({
        membershipId: m._id.toString(),
        id: m.student._id.toString(),
        name: m.student.name,
        email: m.student.email,
        status: m.status,
        approvedAt: m.reviewedAt || m.updatedAt,
      }));

    const testSummaries = tests.map((t) => ({
      ...t.toTeacherSummary(),
      submittedCount: submittedCountByTest.get(t._id.toString()) || 0,
    }));

    return res.status(200).json({
      classroom: {
        ...classroom.toSummary(),
        studentCount: approvedStudents.length,
        pendingRequestCount,
        testCount: testSummaries.length,
      },
      approvedStudents,
      tests: testSummaries,
    });
  } catch (err) {
    return next(err);
  }
};

export const listJoinRequests = async (req, res, next) => {
  try {
    const classroom = req.classroom;
    const pendingMemberships = await Membership.find({
      classroom: classroom._id,
      status: 'pending',
    })
      .populate('student', 'name email')
      .sort({ requestedAt: -1, createdAt: -1 });

    const requests = pendingMemberships
      .filter((m) => m.student)
      .map((m) => ({
        id: m._id.toString(),
        status: m.status,
        requestedAt: m.requestedAt || m.createdAt,
        student: {
          id: m.student._id.toString(),
          name: m.student.name,
          email: m.student.email,
        },
      }));

    return res.status(200).json({
      classroom: classroom.toSummary(),
      requests,
    });
  } catch (err) {
    return next(err);
  }
};

export const reviewJoinRequest = async (req, res, next) => {
  try {
    const { membershipId } = req.params;
    const status = req.body?.status;

    if (!mongoose.isValidObjectId(membershipId)) {
      return res.status(400).json({ error: 'Invalid request ID' });
    }

    if (status !== 'approved' && status !== 'rejected') {
      return res.status(400).json({ error: 'Status must be approved or rejected' });
    }

    const membership = await Membership.findOne({
      _id: membershipId,
      classroom: req.classroom._id,
    }).populate('student', 'name email');

    if (!membership) {
      return res.status(404).json({ error: 'Join request not found in this classroom' });
    }

    membership.status = status;
    membership.reviewedAt = new Date();
    await membership.save();

    const classroomId = req.classroom._id.toString();
    const studentId = membership.student?._id
      ? membership.student._id.toString()
      : membership.student.toString();

    emitToUser(studentId, 'membership:updated', {
      classroomId,
      classroomName: req.classroom.name,
      membershipId: membership._id.toString(),
      status: membership.status,
    });
    emitToTeacherClassroom(classroomId, 'classroom:students_changed', {
      classroomId,
      membershipId: membership._id.toString(),
      status: membership.status,
    });
    emitToTeacher(req.user.id, 'classroom:students_changed', { classroomId });

    return res.status(200).json({
      request: {
        id: membership._id.toString(),
        status: membership.status,
        reviewedAt: membership.reviewedAt,
        student: membership.student
          ? {
              id: membership.student._id.toString(),
              name: membership.student.name,
              email: membership.student.email,
            }
          : null,
      },
    });
  } catch (err) {
    return next(err);
  }
};

export const updateClassroom = async (req, res, next) => {
  try {
    const classroom = req.classroom;
    const hasName = req.body?.name !== undefined;
    const hasSubject = req.body?.subject !== undefined;

    if (!hasName && !hasSubject) {
      return res.status(400).json({ error: 'Provide classroom name or subject to update' });
    }

    if (hasName) {
      const cleanName = typeof req.body.name === 'string' ? req.body.name.trim() : '';
      if (cleanName.length < 2 || cleanName.length > 100) {
        return res.status(400).json({ error: 'Classroom name must be between 2 and 100 characters' });
      }
      classroom.name = cleanName;
    }

    if (hasSubject) {
      const cleanSubject = typeof req.body.subject === 'string' ? req.body.subject.trim() : '';
      if (cleanSubject.length > 60) {
        return res.status(400).json({ error: 'Subject must be at most 60 characters' });
      }
      classroom.subject = cleanSubject;
    }

    await classroom.save();
    const summary = classroom.toSummary();
    emitToClassroom(classroom._id, 'classroom:updated', { classroom: summary });
    emitToTeacher(req.user.id, 'classroom:updated', { classroom: summary });

    return res.status(200).json({
      classroom: summary,
    });
  } catch (err) {
    return next(err);
  }
};

export const deleteClassroom = async (req, res, next) => {
  try {
    const classroom = req.classroom;
    const tests = await Test.find({ classroom: classroom._id }).select('pdf');
    for (const test of tests) {
      if (test.pdf?.fileId) {
        await deletePdfFile(test.pdf.fileId).catch(() => {});
      }
    }

    await Promise.all([
      Attempt.deleteMany({ classroom: classroom._id }),
      Test.deleteMany({ classroom: classroom._id }),
      Membership.deleteMany({ classroom: classroom._id }),
    ]);
    await classroom.deleteOne();
    const classroomId = classroom._id.toString();
    emitToClassroom(classroomId, 'classroom:deleted', { classroomId });
    emitToTeacher(req.user.id, 'classroom:deleted', { classroomId });

    return res.status(200).json({ message: 'Classroom deleted' });
  } catch (err) {
    return next(err);
  }
};

export const removeApprovedStudent = async (req, res, next) => {
  try {
    const { studentId } = req.params;
    if (!mongoose.isValidObjectId(studentId)) {
      return res.status(400).json({ error: 'Invalid student ID' });
    }

    const membership = await Membership.findOne({
      classroom: req.classroom._id,
      student: studentId,
      status: 'approved',
    });

    if (!membership) {
      return res.status(404).json({ error: 'Approved student not found in this classroom' });
    }

    await membership.deleteOne();
    const classroomId = req.classroom._id.toString();
    emitToUser(studentId, 'membership:removed', {
      classroomId,
      classroomName: req.classroom.name,
      reason: 'removed_by_teacher',
    });
    await evictStudentFromClassroomRooms(studentId, classroomId);
    emitToTeacherClassroom(classroomId, 'classroom:students_changed', {
      classroomId,
      removedStudentId: studentId,
    });
    emitToTeacher(req.user.id, 'classroom:students_changed', { classroomId });

    return res.status(200).json({
      message: 'Student removed from classroom',
      studentId,
    });
  } catch (err) {
    return next(err);
  }
};
