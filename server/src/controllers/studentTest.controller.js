import { Attempt } from '../models/Attempt.js';
import { reconcileIfExpired } from '../services/attemptScoring.js';

export const getStudentTestInstructions = async (req, res, next) => {
  try {
    const test = req.test;
    let attempt = await Attempt.findOne({
      test: test._id,
      student: req.user.id,
    });

    if (attempt) {
      attempt = await reconcileIfExpired(attempt, test);
    }

    return res.status(200).json({
      test: {
        ...test.toStudentSummary(),
        classroomName: test.classroom.name,
      },
      attempt: attempt
        ? {
            id: attempt._id.toString(),
            status: attempt.status,
            deadlineAt: attempt.deadlineAt.toISOString(),
          }
        : null,
    });
  } catch (err) {
    return next(err);
  }
};
