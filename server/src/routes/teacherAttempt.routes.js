import { Router } from 'express';
import { getTeacherAttemptReview } from '../controllers/teacherTest.controller.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = Router();

router.use(authenticate, requireRole('teacher'));

router.get('/:attemptId/review', getTeacherAttemptReview);

export default router;
