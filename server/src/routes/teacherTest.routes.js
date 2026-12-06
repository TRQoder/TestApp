import { Router } from 'express';
import multer from 'multer';
import { env } from '../config/env.js';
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
  removeTestPdf,
  scheduleTest,
  streamTeacherTestPdf,
  updateDraftTest,
  updateTestReleasePolicy,
  uploadTestPdf,
} from '../controllers/teacherTest.controller.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { requireOwnedTest } from '../middleware/classroomAccess.js';

const router = Router();

const pdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.pdfMaxSizeBytes,
    files: 1,
  },
});

const handlePdfUploadMiddleware = (req, res, next) => {
  pdfUpload.single('pdf')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          error: `PDF file exceeds the maximum allowed size of ${env.pdfMaxSizeMb} MB`,
        });
      }
      return res.status(400).json({ error: err.message || 'Invalid file upload' });
    }
    return next(err);
  });
};

router.use(authenticate, requireRole('teacher'));

router.get('/:testId', requireOwnedTest, getTeacherTestDetail);
router.get('/:testId/pdf', requireOwnedTest, streamTeacherTestPdf);
router.post('/:testId/pdf', requireOwnedTest, handlePdfUploadMiddleware, uploadTestPdf);
router.delete('/:testId/pdf', requireOwnedTest, removeTestPdf);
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
