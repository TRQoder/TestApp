import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { Classroom } from '../models/Classroom.js';
import { Membership } from '../models/Membership.js';
import { Test } from '../models/Test.js';
import { User } from '../models/User.js';

let ioInstance = null;

const toIdString = (value) => {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (value._id) return value._id.toString();
  if (typeof value.toString === 'function') return value.toString();
  return '';
};

const parseCookies = (cookieHeader = '') => {
  const cookies = {};
  for (const part of String(cookieHeader || '').split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  }
  return cookies;
};

const extractSocketToken = (socket) => {
  if (typeof socket.handshake?.auth?.token === 'string' && socket.handshake.auth.token.trim()) {
    return socket.handshake.auth.token.trim();
  }
  const cookies = parseCookies(socket.handshake?.headers?.cookie);
  if (cookies[env.cookieName]) {
    return cookies[env.cookieName];
  }
  const authHeader = socket.handshake?.headers?.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
};

const isAllowedSocketOrigin = (requestOrigin, hostHeader) => {
  if (!requestOrigin) return true;
  const normalizedOrigin = requestOrigin.trim().replace(/\/+$/, '');
  if (env.clientOrigins.includes(normalizedOrigin)) {
    return true;
  }
  if (hostHeader) {
    try {
      if (new URL(normalizedOrigin).host === hostHeader) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
};

export const initRealtime = (httpServer) => {
  if (ioInstance) {
    return ioInstance;
  }

  const io = new Server(httpServer, {
    cors: (req, callback) => {
      const allowed = isAllowedSocketOrigin(req.headers?.origin, req.headers?.host);
      callback(null, { origin: allowed, credentials: true });
    },
    transports: ['websocket', 'polling'],
  });

  io.use(async (socket, next) => {
    try {
      const token = extractSocketToken(socket);
      if (!token) {
        return next(new Error('Authentication required'));
      }

      const payload = jwt.verify(token, env.jwtSecret);
      const user = await User.findById(payload.sub).select('name email role createdAt');
      if (!user) {
        return next(new Error('Invalid or expired session'));
      }

      socket.data.user = user.toSafeObject();
      return next();
    } catch {
      return next(new Error('Invalid or expired session'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    if (!user) {
      socket.disconnect(true);
      return;
    }

    socket.join(`user:${user.id}`);
    if (user.role === 'teacher') {
      socket.join(`teacher:${user.id}`);
    }

    socket.on('classroom:join', async (classroomId, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        if (!mongoose.isValidObjectId(classroomId)) {
          reply({ ok: false, error: 'Invalid classroom ID' });
          return;
        }

        if (user.role === 'teacher') {
          const owned = await Classroom.exists({ _id: classroomId, teacher: user.id });
          if (!owned) {
            reply({ ok: false, error: 'Forbidden' });
            return;
          }
          await socket.join(`classroom:${classroomId}`);
          await socket.join(`teacher:classroom:${classroomId}`);
          reply({ ok: true });
          return;
        }

        const approved = await Membership.exists({
          classroom: classroomId,
          student: user.id,
          status: 'approved',
        });
        if (!approved) {
          reply({ ok: false, error: 'Forbidden' });
          return;
        }
        await socket.join(`classroom:${classroomId}`);
        reply({ ok: true });
      } catch {
        reply({ ok: false, error: 'Unable to subscribe to classroom' });
      }
    });

    socket.on('classroom:leave', async (classroomId) => {
      if (!classroomId) return;
      await socket.leave(`classroom:${classroomId}`);
      await socket.leave(`teacher:classroom:${classroomId}`);
    });

    socket.on('test:join', async (testId, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        if (!mongoose.isValidObjectId(testId)) {
          reply({ ok: false, error: 'Invalid test ID' });
          return;
        }

        const test = await Test.findById(testId).select('classroom teacher status');
        if (!test) {
          reply({ ok: false, error: 'Test not found' });
          return;
        }

        if (user.role === 'teacher') {
          if (test.teacher.toString() !== user.id) {
            reply({ ok: false, error: 'Forbidden' });
            return;
          }
          await socket.join(`test:${testId}`);
          await socket.join(`teacher:test:${testId}`);
          reply({ ok: true });
          return;
        }

        if (test.status !== 'published' && test.status !== 'closed') {
          reply({ ok: false, error: 'Forbidden' });
          return;
        }

        const approved = await Membership.exists({
          classroom: test.classroom,
          student: user.id,
          status: 'approved',
        });
        if (!approved) {
          reply({ ok: false, error: 'Forbidden' });
          return;
        }

        await socket.join(`test:${testId}`);
        reply({ ok: true });
      } catch {
        reply({ ok: false, error: 'Unable to subscribe to test' });
      }
    });

    socket.on('test:leave', async (testId) => {
      if (!testId) return;
      await socket.leave(`test:${testId}`);
      await socket.leave(`teacher:test:${testId}`);
    });
  });

  ioInstance = io;
  return io;
};

export const getIO = () => ioInstance;

export const closeRealtime = async () => {
  if (!ioInstance) return;
  const current = ioInstance;
  ioInstance = null;
  await new Promise((resolve) => current.close(() => resolve()));
};

const emitRoom = (room, event, payload) => {
  if (!ioInstance || !room) return;
  ioInstance.to(room).emit(event, payload);
};

export const emitToUser = (userId, event, payload) => {
  const id = toIdString(userId);
  if (id) emitRoom(`user:${id}`, event, payload);
};

export const emitToTeacher = (teacherId, event, payload) => {
  const id = toIdString(teacherId);
  if (id) emitRoom(`teacher:${id}`, event, payload);
};

export const emitToClassroom = (classroomId, event, payload) => {
  const id = toIdString(classroomId);
  if (id) emitRoom(`classroom:${id}`, event, payload);
};

export const emitToTeacherClassroom = (classroomId, event, payload) => {
  const id = toIdString(classroomId);
  if (id) emitRoom(`teacher:classroom:${id}`, event, payload);
};

export const emitToTest = (testId, event, payload) => {
  const id = toIdString(testId);
  if (id) emitRoom(`test:${id}`, event, payload);
};

export const emitToTeacherTest = (testId, event, payload) => {
  const id = toIdString(testId);
  if (id) emitRoom(`teacher:test:${id}`, event, payload);
};

export const evictStudentFromClassroomRooms = async (studentId, classroomId) => {
  if (!ioInstance) return;
  const cleanStudentId = toIdString(studentId);
  const cleanClassroomId = toIdString(classroomId);
  if (!cleanStudentId || !cleanClassroomId) return;

  try {
    const sockets = await ioInstance.in(`user:${cleanStudentId}`).fetchSockets();
    const testsInClassroom = await Test.find({ classroom: cleanClassroomId }).select('_id');
    for (const sock of sockets) {
      sock.leave(`classroom:${cleanClassroomId}`);
      for (const t of testsInClassroom) {
        sock.leave(`test:${t._id.toString()}`);
      }
    }
  } catch {
    // Best-effort room eviction
  }
};
