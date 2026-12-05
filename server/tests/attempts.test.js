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
import { reconcileExpiredAttempts } from '../src/services/attemptScoring.js';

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

describe('Phase 5: Test Attempt, Server-Side Timer & Answer Persistence', () => {
  let server;
  let baseUrl;
  const createdUserIds = [];
  const createdClassroomIds = [];
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  let teacherCookie = '';
  let st1Cookie = '';
  let st2Cookie = '';
  let st3Cookie = '';
  let pendingCookie = '';
  let classroomId = '';
  let testId = '';
  let questions = [];
  let st1AttemptId = '';
  let st2AttemptId = '';

  before(async () => {
    await connectDB(env.mongoUri);
    const app = createApp();
    ({ server, baseUrl } = await startServer(app));

    const registerUser = async (name, email, role) => {
      const res = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password: 'Password123!', role }),
      });
      assert.equal(res.status, 201);
      const body = await res.json();
      createdUserIds.push(body.user.id);
      return { user: body.user, cookie: extractCookie(res) };
    };

    const teacher = await registerUser('Teacher P5', `t_p5_${suffix}@test.local`, 'teacher');
    const st1 = await registerUser('Student 1', `s1_p5_${suffix}@test.local`, 'student');
    const st2 = await registerUser('Student 2', `s2_p5_${suffix}@test.local`, 'student');
    const st3 = await registerUser('Student 3', `s3_p5_${suffix}@test.local`, 'student');
    const pending = await registerUser('Pending St', `sp_p5_${suffix}@test.local`, 'student');

    teacherCookie = teacher.cookie;
    st1Cookie = st1.cookie;
    st2Cookie = st2.cookie;
    st3Cookie = st3.cookie;
    pendingCookie = pending.cookie;

    const clsRes = await fetch(`${baseUrl}/api/teacher/classrooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherCookie },
      body: JSON.stringify({ name: 'Class 10A — Physics' }),
    });
    const cls = (await clsRes.json()).classroom;
    classroomId = cls.id;
    createdClassroomIds.push(classroomId);

    const joinAndMaybeApprove = async (cookie, approve) => {
      const joinRes = await fetch(`${baseUrl}/api/student/classrooms/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ joinCode: cls.joinCode }),
      });
      const memId = (await joinRes.json()).membership.id;
      if (approve) {
        await fetch(`${baseUrl}/api/teacher/classrooms/${classroomId}/requests/${memId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: teacherCookie },
          body: JSON.stringify({ status: 'approved' }),
        });
      }
    };

    await joinAndMaybeApprove(st1Cookie, true);
    await joinAndMaybeApprove(st2Cookie, true);
    await joinAndMaybeApprove(st3Cookie, true);
    await joinAndMaybeApprove(pendingCookie, false);

    const draftRes = await fetch(`${baseUrl}/api/teacher/classrooms/${classroomId}/tests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherCookie },
      body: JSON.stringify({
        title: 'Motion & Laws Unit Test',
        durationMinutes: 15,
        questions: [
          {
            text: 'SI unit of force?',
            options: ['Joule', 'Newton', 'Watt', 'Pascal'],
            correctOptionIndex: 1,
          },
          {
            text: 'F = m * ?',
            options: ['v', 'a', 't', 'd'],
            correctOptionIndex: 1,
          },
        ],
      }),
    });
    const test = (await draftRes.json()).test;
    testId = test.id;
    questions = test.questions;

    await fetch(`${baseUrl}/api/teacher/tests/${testId}/publish`, {
      method: 'POST',
      headers: { Cookie: teacherCookie },
    });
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

  it('starts attempt idempotently without answer keys and keeps deadline on double-click', async () => {
    // Pending student denied
    const pendingStart = await fetch(`${baseUrl}/api/student/tests/${testId}/attempts/start`, {
      method: 'POST',
      headers: { Cookie: pendingCookie },
    });
    assert.equal(pendingStart.status, 403);

    // Concurrent double-click start
    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/api/student/tests/${testId}/attempts/start`, {
        method: 'POST',
        headers: { Cookie: st1Cookie },
      }),
      fetch(`${baseUrl}/api/student/tests/${testId}/attempts/start`, {
        method: 'POST',
        headers: { Cookie: st1Cookie },
      }),
    ]);

    assert.ok([200, 201].includes(r1.status));
    assert.ok([200, 201].includes(r2.status));
    const b1 = await r1.json();
    const b2 = await r2.json();

    assert.equal(b1.attempt.id, b2.attempt.id);
    assert.equal(b1.attempt.deadlineAt, b2.attempt.deadlineAt);
    assert.equal(JSON.stringify(b1).includes('correctOptionIndex'), false);
    st1AttemptId = b1.attempt.id;

    const diffMs =
      new Date(b1.attempt.deadlineAt).getTime() - new Date(b1.attempt.startedAt).getTime();
    assert.equal(diffMs, 15 * 60 * 1000);
  });

  it('gives later student an independent full-duration timer and isolates attempt ownership', async () => {
    await new Promise((resolve) => setTimeout(resolve, 40));

    const st2Res = await fetch(`${baseUrl}/api/student/tests/${testId}/attempts/start`, {
      method: 'POST',
      headers: { Cookie: st2Cookie },
    });
    assert.equal(st2Res.status, 201);
    const st2Body = await st2Res.json();
    st2AttemptId = st2Body.attempt.id;

    const st1Get = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}`, {
      headers: { Cookie: st1Cookie },
    });
    const st1Body = await st1Get.json();

    assert.ok(
      new Date(st2Body.attempt.deadlineAt).getTime() >
        new Date(st1Body.attempt.deadlineAt).getTime()
    );

    // Student 2 cannot read or modify Student 1's attempt
    const crossRead = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}`, {
      headers: { Cookie: st2Cookie },
    });
    assert.equal(crossRead.status, 403);

    const crossWrite = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: st2Cookie },
      body: JSON.stringify({ questionId: questions[0].id, selectedOptionIndex: 0 }),
    });
    assert.equal(crossWrite.status, 403);
  });

  it('persists answer updates across refresh without resetting deadline', async () => {
    const beforeGet = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}`, {
      headers: { Cookie: st1Cookie },
    });
    const originalDeadline = (await beforeGet.json()).attempt.deadlineAt;

    // Select option 0 then change to option 1 for Q1; select option 1 for Q2
    const save1 = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: st1Cookie },
      body: JSON.stringify({ questionId: questions[0].id, selectedOptionIndex: 0 }),
    });
    assert.equal(save1.status, 200);

    const save1Change = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: st1Cookie },
      body: JSON.stringify({ questionId: questions[0].id, selectedOptionIndex: 1 }),
    });
    assert.equal(save1Change.status, 200);

    const save2 = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: st1Cookie },
      body: JSON.stringify({ questionId: questions[1].id, selectedOptionIndex: 1 }),
    });
    assert.equal(save2.status, 200);

    // Simulate refresh: GET attempt returns saved answers & exact original deadline
    const resumeGet = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}`, {
      headers: { Cookie: st1Cookie },
    });
    assert.equal(resumeGet.status, 200);
    const resumeBody = await resumeGet.json();
    assert.equal(resumeBody.attempt.deadlineAt, originalDeadline);
    assert.equal(resumeBody.attempt.answers[questions[0].id], 1);
    assert.equal(resumeBody.attempt.answers[questions[1].id], 1);
    assert.equal(JSON.stringify(resumeBody).includes('correctOptionIndex'), false);
  });

  it('blocks new attempts after test closes while allowing in-progress attempt to submit idempotently and reject late writes', async () => {
    // Teacher closes test
    const closeRes = await fetch(`${baseUrl}/api/teacher/tests/${testId}/close`, {
      method: 'POST',
      headers: { Cookie: teacherCookie },
    });
    assert.equal(closeRes.status, 200);

    // Student 3 cannot start new attempt
    const st3Start = await fetch(`${baseUrl}/api/student/tests/${testId}/attempts/start`, {
      method: 'POST',
      headers: { Cookie: st3Cookie },
    });
    assert.equal(st3Start.status, 409);

    // Student 1 can still submit their existing attempt
    const submit1 = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/submit`, {
      method: 'POST',
      headers: { Cookie: st1Cookie },
    });
    assert.equal(submit1.status, 200);
    const subBody1 = await submit1.json();
    assert.equal(subBody1.attempt.status, 'submitted');
    assert.equal(subBody1.attempt.score, 2);
    assert.equal(subBody1.attempt.totalQuestions, 2);
    assert.equal(subBody1.attempt.percentage, 100);

    // Duplicate submit returns exact same result
    const submit2 = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/submit`, {
      method: 'POST',
      headers: { Cookie: st1Cookie },
    });
    assert.equal(submit2.status, 200);
    const subBody2 = await submit2.json();
    assert.equal(subBody2.attempt.submittedAt, subBody1.attempt.submittedAt);
    assert.equal(subBody2.attempt.score, 2);

    // Answer write after submission is rejected
    const lateWrite = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: st1Cookie },
      body: JSON.stringify({ questionId: questions[0].id, selectedOptionIndex: 3 }),
    });
    assert.equal(lateWrite.status, 409);
  });

  it('rejects answer writes past deadline and reconciles expired attempts using last server-saved answers', async () => {
    // Save 1 correct answer for Student 2 before expiry
    const saveRes = await fetch(`${baseUrl}/api/student/attempts/${st2AttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: st2Cookie },
      body: JSON.stringify({ questionId: questions[0].id, selectedOptionIndex: 1 }),
    });
    assert.equal(saveRes.status, 200);

    // Force Student 2's deadline into the past
    await Attempt.updateOne(
      { _id: st2AttemptId },
      { $set: { deadlineAt: new Date(Date.now() - 5000) } }
    );

    // Late answer write is rejected and triggers reconciliation
    const expiredWrite = await fetch(`${baseUrl}/api/student/attempts/${st2AttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: st2Cookie },
      body: JSON.stringify({ questionId: questions[1].id, selectedOptionIndex: 1 }),
    });
    assert.equal(expiredWrite.status, 409);

    const getExpired = await fetch(`${baseUrl}/api/student/attempts/${st2AttemptId}`, {
      headers: { Cookie: st2Cookie },
    });
    assert.equal(getExpired.status, 200);
    const expiredBody = await getExpired.json();
    assert.equal(expiredBody.attempt.status, 'expired');
    assert.equal(expiredBody.attempt.score, 1);
    assert.equal(expiredBody.attempt.totalQuestions, 2);
    assert.equal(expiredBody.attempt.percentage, 50);

    // Verify background reconciliation function handles any remaining overdue in_progress attempts
    const synthetic = await Attempt.create({
      test: testId,
      classroom: classroomId,
      student: createdUserIds[3], // st3
      status: 'in_progress',
      startedAt: new Date(Date.now() - 20_000),
      deadlineAt: new Date(Date.now() - 5000),
      answers: new Map([[questions[0].id, 1]]),
    });

    const reconciledCount = await reconcileExpiredAttempts();
    assert.ok(reconciledCount >= 1);

    const reloaded = await Attempt.findById(synthetic._id);
    assert.equal(reloaded.status, 'expired');
    assert.equal(reloaded.score, 1);
    assert.equal(reloaded.totalQuestions, 2);
  });
});
