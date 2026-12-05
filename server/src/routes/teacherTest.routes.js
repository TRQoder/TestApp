import { Router } from 'express';
import {
  cancelScheduleTest,
  closeTest,
  deleteDraftTest,
  exportAnswerKeyPdf,
  exportResultsExcel,
  exportResultsPdf,
  getTeacherTestDetail,
  getTeacherTestResults,
  publishTest,
  scheduleTest,
  updateDraftTest,
  updateTestReleasePolicy,
} from '../controllers/teacherTest.controller.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { requireOwnedTest } from '../middleware/classroomAccess.js';

const router = Router();

router.use(authenticate, requireRole('teacher'));

router.get('/:testId', requireOwnedTest, getTeacherTestDetail);
router.get('/:testId/results', requireOwnedTest, getTeacherTestResults);
router.get('/:testId/export/pdf', requireOwnedTest, exportResultsPdf);
router.get('/:testId/export/xlsx', requireOwnedTest, exportResultsExcel);
router.get('/:testId/export/answer-key', requireOwnedTest, exportAnswerKeyPdf);
router.put('/:testId', requireOwnedTest, updateDraftTest);
router.delete('/:testId', requireOwnedTest, deleteDraftTest);
router.post('/:testId/publish', requireOwnedTest, publishTest);
router.post('/:testId/schedule', requireOwnedTest, scheduleTest);
router.post('/:testId/cancel-schedule', requireOwnedTest, cancelScheduleTest);
router.post('/:testId/close', requireOwnedTest, closeTest);
router.patch('/:testId/release-policy', requireOwnedTest, updateTestReleasePolicy);

export default router;
