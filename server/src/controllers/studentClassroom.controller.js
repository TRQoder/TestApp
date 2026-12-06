import mongoose from 'mongoose';
import { Attempt } from '../models/Attempt.js';
import { Classroom } from '../models/Classroom.js';
import { Membership } from '../models/Membership.js';
import { Test } from '../models/Test.js';
import { reconcileIfExpired } from '../services/attemptScoring.js';
import {
  emitToTeacher,
  emitToTeacherClassroom,
  evictStudentFromClassroomRooms,
} from '../services/realtime.js';
import { reconcileScheduledTests } from '../services/testScheduling.js';

export const listStudentClassrooms = async (req, res, next) => {
  try {
    await reconcileScheduledTests();
    const memberships = await Membership.find({ student: req.user.id })
      .populate({
        path: 'classroom',
        populate: { path: 'teacher', select: 'name' },
      })
      .sort({ updatedAt: -1 });

    const approvedClassrooms = [];
    const pendingRequests = [];
    const rejectedRequests = [];
    const approvedClassroomMap = new Map();

    for (const membership of memberships) {
      const classroom = membership.classroom;
      if (!classroom) continue;

      const base = {
        membershipId: membership._id.toString(),
        id: classroom._id.toString(),
        name: classroom.name,
        joinCode: classroom.joinCode,
        teacherName: classroom.teacher?.name || 'Teacher',
        status: membership.status,
        requestedAt: membership.requestedAt || membership.createdAt,
      };

      if (membership.status === 'approved') {
        const entry = {
          ...base,
          availableTestCount: 0,
          completedTestCount: 0,
        };
        approvedClassrooms.push(entry);
        approvedClassroomMap.set(classroom._id.toString(), entry);
      } else if (membership.status === 'pending') {
        pendingRequests.push(base);
      } else if (membership.status === 'rejected') {
        rejectedRequests.push(base);
      }
    }

    const approvedIds = Array.from(approvedClassroomMap.keys());
    const [publishedTests, studentAttempts] = approvedIds.length
      ? await Promise.all([
          Test.find({ classroom: { $in: approvedIds }, status: 'published' }).sort({
            publishedAt: -1,
            createdAt: -1,
          }),
          Attempt.find({ classroom: { $in: approvedIds }, student: req.user.id }),
        ])
      : [[], []];

    const attemptByTest = new Map();
    for (const rawAttempt of studentAttempts) {
      const attempt = await reconcileIfExpired(rawAttempt);
      attemptByTest.set(attempt.test.toString(), attempt);
      if (attempt.status === 'submitted' || attempt.status === 'expired') {
        const clsEntry = approvedClassroomMap.get(attempt.classroom.toString());
        if (clsEntry) {
          clsEntry.completedTestCount += 1;
        }
      }
    }

    const availableTests = [];
    for (const test of publishedTests) {
      const attempt = attemptByTest.get(test._id.toString());
      const classroomInfo = approvedClassroomMap.get(test.classroom.toString());

      if (!attempt || attempt.status === 'in_progress') {
        if (classroomInfo) {
          classroomInfo.availableTestCount += 1;
        }
        availableTests.push({
          ...test.toStudentSummary(),
          classroomName: classroomInfo?.name || '',
          attemptId: attempt ? attempt._id.toString() : null,
          attemptStatus: attempt ? attempt.status : null,
        });
      }
    }

    return res.status(200).json({
      approvedClassrooms,
      pendingRequests,
      rejectedRequests,
      availableTests,
    });
  } catch (err) {
    return next(err);
  }
};

export const joinClassroom = async (req, res, next) => {
  try {
    const rawCode = typeof req.body?.joinCode === 'string' ? req.body.joinCode.trim().toUpperCase() : '';
    if (!rawCode) {
      return res.status(400).json({ error: 'Join code is required' });
    }

    const classroom = await Classroom.findOne({ joinCode: rawCode }).populate('teacher', 'name');
    if (!classroom) {
      return res.status(404).json({ error: 'Invalid classroom join code. Please check with your teacher.' });
    }

    const existing = await Membership.findOne({
      classroom: classroom._id,
      student: req.user.id,
    });

    if (existing) {
      if (existing.status === 'approved') {
        return res.status(409).json({ error: 'You are already approved in this classroom' });
      }
      if (existing.status === 'pending') {
        return res.status(409).json({ error: 'Your join request for this classroom is already pending approval' });
      }

      // Rejected students may request again (PRD default)
      existing.status = 'pending';
      existing.requestedAt = new Date();
      existing.reviewedAt = null;
      await existing.save();

      const classroomIdStr = classroom._id.toString();
      const teacherIdStr = classroom.teacher?._id
        ? classroom.teacher._id.toString()
        : classroom.teacher?.toString();
      emitToTeacherClassroom(classroomIdStr, 'classroom:request_created', {
        classroomId: classroomIdStr,
        membershipId: existing._id.toString(),
        studentName: req.user.name,
      });
      if (teacherIdStr) {
        emitToTeacher(teacherIdStr, 'classroom:request_created', { classroomId: classroomIdStr });
      }

      return res.status(200).json({
        membership: {
          id: existing._id.toString(),
          status: existing.status,
          requestedAt: existing.requestedAt,
        },
        classroom: {
          id: classroom._id.toString(),
          name: classroom.name,
          joinCode: classroom.joinCode,
          teacherName: classroom.teacher?.name || 'Teacher',
        },
      });
    }

    const membership = await Membership.create({
      classroom: classroom._id,
      student: req.user.id,
      status: 'pending',
      requestedAt: new Date(),
    });

    const classroomIdStr = classroom._id.toString();
    const teacherIdStr = classroom.teacher?._id
      ? classroom.teacher._id.toString()
      : classroom.teacher?.toString();
    emitToTeacherClassroom(classroomIdStr, 'classroom:request_created', {
      classroomId: classroomIdStr,
      membershipId: membership._id.toString(),
      studentName: req.user.name,
    });
    if (teacherIdStr) {
      emitToTeacher(teacherIdStr, 'classroom:request_created', { classroomId: classroomIdStr });
    }

    return res.status(201).json({
      membership: {
        id: membership._id.toString(),
        status: membership.status,
        requestedAt: membership.requestedAt,
      },
      classroom: {
        id: classroom._id.toString(),
        name: classroom.name,
        joinCode: classroom.joinCode,
        teacherName: classroom.teacher?.name || 'Teacher',
      },
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'Join request already exists for this classroom' });
    }
    return next(err);
  }
};

export const getStudentClassroomDetail = async (req, res, next) => {
  try {
    await reconcileScheduledTests();
    const classroom = req.classroom;
    const [tests, attempts] = await Promise.all([
      Test.find({
        classroom: classroom._id,
        status: { $in: ['published', 'closed'] },
      }).sort({ publishedAt: -1, createdAt: -1 }),
      Attempt.find({ classroom: classroom._id, student: req.user.id }),
    ]);

    const attemptByTest = new Map();
    for (const rawAttempt of attempts) {
      const attempt = await reconcileIfExpired(rawAttempt);
      attemptByTest.set(attempt.test.toString(), attempt);
    }

    return res.status(200).json({
      classroom: {
        id: classroom._id.toString(),
        name: classroom.name,
        joinCode: classroom.joinCode,
        teacherName: classroom.teacher?.name || 'Teacher',
      },
      tests: tests.map((t) => {
        const attempt = attemptByTest.get(t._id.toString());
        const { answersReleased } = t.getEffectiveReleaseState();
        const isFinalized =
          attempt && (attempt.status === 'submitted' || attempt.status === 'expired');
        return {
          ...t.toStudentSummary(),
          attemptId: attempt ? attempt._id.toString() : null,
          attemptStatus: attempt ? attempt.status : null,
          canReview: Boolean(isFinalized && answersReleased),
        };
      }),
    });
  } catch (err) {
    return next(err);
  }
};

export const leaveOrCancelClassroom = async (req, res, next) => {
  try {
    const { classroomId } = req.params;
    if (!mongoose.isValidObjectId(classroomId)) {
      return res.status(400).json({ error: 'Invalid classroom ID' });
    }

    const membership = await Membership.findOne({
      classroom: classroomId,
      student: req.user.id,
    });

    if (!membership) {
      return res.status(404).json({ error: 'Classroom membership not found' });
    }

    const classroom = await Classroom.findById(classroomId).select('teacher');
    await membership.deleteOne();
    await evictStudentFromClassroomRooms(req.user.id, classroomId);
    emitToTeacherClassroom(classroomId, 'classroom:students_changed', {
      classroomId,
      studentId: req.user.id,
    });
    if (classroom?.teacher) {
      emitToTeacher(classroom.teacher, 'classroom:students_changed', { classroomId });
    }

    return res.status(200).json({
      message: 'Removed from classroom',
      classroomId,
    });
  } catch (err) {
    return next(err);
  }
};
