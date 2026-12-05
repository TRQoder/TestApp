import mongoose from 'mongoose';
import { Classroom } from '../models/Classroom.js';
import { Membership } from '../models/Membership.js';
import { Test } from '../models/Test.js';
import { reconcileSingleScheduledTest } from '../services/testScheduling.js';

export const requireOwnedClassroom = async (req, res, next) => {
  try {
    const { classroomId } = req.params;
    if (!mongoose.isValidObjectId(classroomId)) {
      return res.status(400).json({ error: 'Invalid classroom ID' });
    }

    const classroom = await Classroom.findById(classroomId);
    if (!classroom) {
      return res.status(404).json({ error: 'Classroom not found' });
    }

    if (classroom.teacher.toString() !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you do not own this classroom' });
    }

    req.classroom = classroom;
    return next();
  } catch (err) {
    return next(err);
  }
};

export const requireApprovedStudentMembership = async (req, res, next) => {
  try {
    const { classroomId } = req.params;
    if (!mongoose.isValidObjectId(classroomId)) {
      return res.status(400).json({ error: 'Invalid classroom ID' });
    }

    const classroom = await Classroom.findById(classroomId).populate('teacher', 'name');
    if (!classroom) {
      return res.status(404).json({ error: 'Classroom not found' });
    }

    const membership = await Membership.findOne({
      classroom: classroom._id,
      student: req.user.id,
      status: 'approved',
    });

    if (!membership) {
      return res.status(403).json({ error: 'Forbidden: approved classroom membership required' });
    }

    req.classroom = classroom;
    req.membership = membership;
    return next();
  } catch (err) {
    return next(err);
  }
};

export const requireOwnedTest = async (req, res, next) => {
  try {
    const { testId } = req.params;
    if (!mongoose.isValidObjectId(testId)) {
      return res.status(400).json({ error: 'Invalid test ID' });
    }

    const test = await Test.findById(testId).populate('classroom', 'name subject joinCode');
    if (!test) {
      return res.status(404).json({ error: 'Test not found' });
    }

    if (test.teacher.toString() !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you do not own this test' });
    }

    req.test = await reconcileSingleScheduledTest(test);
    return next();
  } catch (err) {
    return next(err);
  }
};

export const requireApprovedStudentForTest = async (req, res, next) => {
  try {
    const { testId } = req.params;
    if (!mongoose.isValidObjectId(testId)) {
      return res.status(400).json({ error: 'Invalid test ID' });
    }

    let test = await Test.findById(testId).populate('classroom', 'name subject joinCode');
    if (!test) {
      return res.status(404).json({ error: 'Test not found' });
    }

    const membership = await Membership.findOne({
      classroom: test.classroom._id,
      student: req.user.id,
      status: 'approved',
    });

    if (!membership) {
      return res.status(403).json({ error: 'Forbidden: approved classroom membership required' });
    }

    test = await reconcileSingleScheduledTest(test);

    if (test.status !== 'published' && test.status !== 'closed') {
      return res.status(404).json({ error: 'Test not found' });
    }

    req.test = test;
    req.membership = membership;
    return next();
  } catch (err) {
    return next(err);
  }
};
