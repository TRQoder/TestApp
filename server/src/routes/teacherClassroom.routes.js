import { Router } from 'express';
import {
  createClassroom,
  getTeacherClassroomDetail,
  listJoinRequests,
  listTeacherClassrooms,
  reviewJoinRequest,
} from '../controllers/teacherClassroom.controller.js';
import { createDraftTest } from '../controllers/teacherTest.controller.js';
import { getTeacherStudentAnalytics } from '../controllers/teacherAnalytics.controller.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { requireOwnedClassroom } from '../middleware/classroomAccess.js';

const router = Router();

router.use(authenticate, requireRole('teacher'));

router.get('/', listTeacherClassrooms);
router.post('/', createClassroom);
router.get('/:classroomId', requireOwnedClassroom, getTeacherClassroomDetail);
router.post('/:classroomId/tests', requireOwnedClassroom, createDraftTest);
router.get('/:classroomId/requests', requireOwnedClassroom, listJoinRequests);
router.patch('/:classroomId/requests/:membershipId', requireOwnedClassroom, reviewJoinRequest);
router.get(
  '/:classroomId/students/:studentId/analytics',
  requireOwnedClassroom,
  getTeacherStudentAnalytics
);

export default router;
