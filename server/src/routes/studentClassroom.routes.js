import { Router } from 'express';
import {
  getStudentClassroomDetail,
  joinClassroom,
  leaveOrCancelClassroom,
  listStudentClassrooms,
} from '../controllers/studentClassroom.controller.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { requireApprovedStudentMembership } from '../middleware/classroomAccess.js';
import { joinRateLimiter } from '../middleware/rateLimit.js';

export const createStudentClassroomRouter = ({ rateLimiter = joinRateLimiter } = {}) => {
  const router = Router();

  router.use(authenticate, requireRole('student'));

  router.get('/', listStudentClassrooms);
  router.post('/join', rateLimiter, joinClassroom);
  router.get('/:classroomId', requireApprovedStudentMembership, getStudentClassroomDetail);
  router.delete('/:classroomId', leaveOrCancelClassroom);

  return router;
};

export default createStudentClassroomRouter();
