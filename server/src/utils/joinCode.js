import crypto from 'node:crypto';
import { Classroom } from '../models/Classroom.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const buildPrefix = (classroomName) => {
  const letters = classroomName
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 3);
  return letters.padEnd(3, 'X');
};

const randomSegment = (length) => {
  let result = '';
  for (let i = 0; i < length; i += 1) {
    const idx = crypto.randomInt(0, CODE_CHARS.length);
    result += CODE_CHARS[idx];
  }
  return result;
};

export const generateUniqueJoinCode = async (classroomName) => {
  const prefix = buildPrefix(classroomName);

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = `${prefix}-${randomSegment(3)}-${randomSegment(3)}`;
    const exists = await Classroom.exists({ joinCode: candidate });
    if (!exists) {
      return candidate;
    }
  }

  throw new Error('Failed to generate a unique classroom join code');
};
