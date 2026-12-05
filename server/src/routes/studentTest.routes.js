import { Router } from 'express';
import { getStudentTestInstructions } from '../controllers/studentTest.controller.js';
import { startOrResumeAttempt } from '../controllers/studentAttempt.controller.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { requireApprovedStudentForTest } from '../middleware/classroomAccess.js';

const router = Router();

router.use(authenticate, requireRole('student'));

router.get('/:testId', requireApprovedStudentForTest, getStudentTestInstructions);
router.post('/:testId/attempts/start', requireApprovedStudentForTest, startOrResumeAttempt);

export default router;
