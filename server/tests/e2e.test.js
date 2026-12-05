import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { Attempt } from '../src/models/Attempt.js';
import { Classroom } from '../src/models/Classroom.js';
import { Membership } from '../src/models/Membership.js';
import { Test } from '../src/models/Test.js';
import { User } from '../src/models/User.js';

const extractCookie = (res) => {
  const setCookie = res.headers.getSetCookie?.() || [];
  return (
    setCookie
      .map((entry) => entry.split(';')[0])
      .find((pair) => pair.startsWith(`${env.cookieName}=`)) || ''
  );
};

const startServer = async (app) => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { server, baseUrl: `http://127.0.0.1:${port}` };
};

describe('Phase 7: End-to-End Journey & Race/Input Edge Cases', () => {
  let server;
  let baseUrl;
  const createdUserIds = [];
  const createdClassroomIds = [];
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  before(async () => {
    await connectDB(env.mongoUri);
    const app = createApp();
    ({ server, baseUrl } = await startServer(app));
  });

  after(async () => {
    if (createdClassroomIds.length > 0) {
      await Attempt.deleteMany({ classroom: { $in: createdClassroomIds } });
      await Test.deleteMany({ classroom: { $in: createdClassroomIds } });
      await Membership.deleteMany({ classroom: { $in: createdClassroomIds } });
      await Classroom.deleteMany({ _id: { $in: createdClassroomIds } });
    }
    if (createdUserIds.length > 0) {
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }
    await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
  });

  it('rejects malformed JSON request bodies with 400', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"email": "bad-json',
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error, 'Invalid JSON request body');
  });

  it('completes full teacher and student MVP lifecycle and handles answer/submit race safely', async () => {
    // 1. Register teacher and student
    const tRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Mrs. Kavita Joshi',
        email: `e2e_t_${suffix}@test.local`,
        password: 'Password123!',
        role: 'teacher',
      }),
    });
    assert.equal(tRes.status, 201);
    const teacherCookie = extractCookie(tRes);
    createdUserIds.push((await tRes.json()).user.id);

    const sRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Rohan Deshmukh',
        email: `e2e_s_${suffix}@test.local`,
        password: 'Password123!',
        role: 'student',
      }),
    });
    assert.equal(sRes.status, 201);
    const studentCookie = extractCookie(sRes);
    createdUserIds.push((await sRes.json()).user.id);

    // 2. Teacher creates classroom
    const clsRes = await fetch(`${baseUrl}/api/teacher/classrooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherCookie },
      body: JSON.stringify({ name: 'Class 10A — Mathematics' }),
    });
    assert.equal(clsRes.status, 201);
    const classroom = (await clsRes.json()).classroom;
    createdClassroomIds.push(classroom.id);

    // 3. Student requests to join; teacher approves
    const joinRes = await fetch(`${baseUrl}/api/student/classrooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ joinCode: classroom.joinCode }),
    });
    assert.equal(joinRes.status, 201);
    const membershipId = (await joinRes.json()).membership.id;

    const approveRes = await fetch(
      `${baseUrl}/api/teacher/classrooms/${classroom.id}/requests/${membershipId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: teacherCookie },
        body: JSON.stringify({ status: 'approved' }),
      }
    );
    assert.equal(approveRes.status, 200);

    // 4. Teacher creates draft and publishes 2-question test
    const draftRes = await fetch(`${baseUrl}/api/teacher/classrooms/${classroom.id}/tests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherCookie },
      body: JSON.stringify({
        title: 'Algebra Basics',
        durationMinutes: 10,
        questions: [
          { text: '2 + 2 = ?', options: ['3', '4', '5', '6'], correctOptionIndex: 1 },
          { text: '3 * 3 = ?', options: ['6', '8', '9', '12'], correctOptionIndex: 2 },
        ],
      }),
    });
    assert.equal(draftRes.status, 201);
    const test = (await draftRes.json()).test;

    const pubRes = await fetch(`${baseUrl}/api/teacher/tests/${test.id}/publish`, {
      method: 'POST',
      headers: { Cookie: teacherCookie },
    });
    assert.equal(pubRes.status, 200);

    // 5. Student starts test, saves Q1, then races Q2 save against submission
    const startRes = await fetch(`${baseUrl}/api/student/tests/${test.id}/attempts/start`, {
      method: 'POST',
      headers: { Cookie: studentCookie },
    });
    assert.equal(startRes.status, 201);
    const attemptId = (await startRes.json()).attempt.id;

    const q1Save = await fetch(`${baseUrl}/api/student/attempts/${attemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ questionId: test.questions[0].id, selectedOptionIndex: 1 }),
    });
    assert.equal(q1Save.status, 200);

    // Race Q2 save with submit
    const [raceSaveRes, raceSubmitRes] = await Promise.all([
      fetch(`${baseUrl}/api/student/attempts/${attemptId}/answers`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({ questionId: test.questions[1].id, selectedOptionIndex: 2 }),
      }),
      fetch(`${baseUrl}/api/student/attempts/${attemptId}/submit`, {
        method: 'POST',
        headers: { Cookie: studentCookie },
      }),
    ]);

    assert.ok([200, 409].includes(raceSaveRes.status));
    assert.equal(raceSubmitRes.status, 200);
    const submittedBody = await raceSubmitRes.json();

    // Verify stored attempt score matches persisted answers on disk (no partial/corrupted state)
    const persisted = await Attempt.findById(attemptId);
    const persistedAnswers = persisted.answersToPlainObject();
    const expectedScore =
      (persistedAnswers[test.questions[0].id] === 1 ? 1 : 0) +
      (persistedAnswers[test.questions[1].id] === 2 ? 1 : 0);

    assert.equal(submittedBody.attempt.score, expectedScore);
    assert.equal(persisted.score, expectedScore);

    // 6. Teacher views results and closes test
    const resultsRes = await fetch(`${baseUrl}/api/teacher/tests/${test.id}/results`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(resultsRes.status, 200);
    const resultsBody = await resultsRes.json();
    assert.equal(resultsBody.summary.submittedCount, 1);
    assert.equal(resultsBody.results[0].score, expectedScore);

    const closeRes = await fetch(`${baseUrl}/api/teacher/tests/${test.id}/close`, {
      method: 'POST',
      headers: { Cookie: teacherCookie },
    });
    assert.equal(closeRes.status, 200);
    assert.equal((await closeRes.json()).test.status, 'closed');
  });
});
