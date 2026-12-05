import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { getTeacherStudentAnalyticsData } from '../services/studentAnalytics.js';

export const getTeacherStudentAnalytics = async (req, res, next) => {
  try {
    const { studentId } = req.params;
    if (!mongoose.isValidObjectId(studentId)) {
      return res.status(400).json({ error: 'Invalid student ID' });
    }

    const studentUser = await User.findOne({
      _id: studentId,
      role: 'student',
    }).select('name email');

    if (!studentUser) {
      return res.status(404).json({ error: 'Student not found' });
    }

    const data = await getTeacherStudentAnalyticsData({
      teacherId: req.user.id,
      entryClassroom: req.classroom,
      studentUser,
      page: req.query?.page,
      limit: req.query?.limit,
    });

    if (data.notInClassroom) {
      return res.status(404).json({ error: 'Student is not enrolled in this classroom' });
    }

    return res.status(200).json({
      entryClassroom: {
        id: req.classroom._id.toString(),
        name: req.classroom.name,
        subject: req.classroom.subject || '',
      },
      ...data,
    });
  } catch (err) {
    return next(err);
  }
};
