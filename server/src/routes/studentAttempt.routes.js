import { Router } from 'express';
import {
  getAttempt,
  getStudentAttemptResult,
  getStudentAttemptReview,
  saveAnswer,
  streamStudentAttemptPdf,
  submitAttempt,
} from '../controllers/studentAttempt.controller.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = Router();

router.use(authenticate, requireRole('student'));

router.get('/:attemptId', getAttempt);
router.get('/:attemptId/pdf', streamStudentAttemptPdf);
router.get('/:attemptId/result', getStudentAttemptResult);
router.get('/:attemptId/review', getStudentAttemptReview);
router.put('/:attemptId/answers', saveAnswer);
router.post('/:attemptId/submit', submitAttempt);

export default router;
