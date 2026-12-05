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
import { reconcileScheduledTests } from '../src/services/testScheduling.js';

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

const validQuestions = [
  {
    text: 'Which SI unit measures electric charge?',
    options: ['Volt', 'Coulomb', 'Ampere', 'Ohm'],
    correctOptionIndex: 1,
  },
  {
    text: 'What is the speed of light in vacuum (approx)?',
    options: ['3 x 10^8 m/s', '3 x 10^6 m/s', '3 x 10^5 m/s', '3 x 10^3 m/s'],
    correctOptionIndex: 0,
  },
];

describe('Feature 1: Scheduled Test Publishing', () => {
  let server;
  let baseUrl;
  const createdUserIds = [];
  const createdClassroomIds = [];
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  let teacherACookie = '';
  let teacherBCookie = '';
  let studentCookie = '';
  let pendingStudentCookie = '';
  let classroomId = '';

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

    const tA = await registerUser('Teacher A', `ta_sched_${suffix}@test.local`, 'teacher');
    const tB = await registerUser('Teacher B', `tb_sched_${suffix}@test.local`, 'teacher');
    const st1 = await registerUser('Approved Student', `st1_sched_${suffix}@test.local`, 'student');
    const st2 = await registerUser('Pending Student', `st2_sched_${suffix}@test.local`, 'student');

    teacherACookie = tA.cookie;
    teacherBCookie = tB.cookie;
    studentCookie = st1.cookie;
    pendingStudentCookie = st2.cookie;

    const clsRes = await fetch(`${baseUrl}/api/teacher/classrooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ name: 'Physics — Batch A', subject: 'Physics' }),
    });
    assert.equal(clsRes.status, 201);
    const clsBody = await clsRes.json();
    classroomId = clsBody.classroom.id;
    createdClassroomIds.push(classroomId);

    const joinRes1 = await fetch(`${baseUrl}/api/student/classrooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ joinCode: clsBody.classroom.joinCode }),
    });
    const joinBody1 = await joinRes1.json();

    await fetch(`${baseUrl}/api/student/classrooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: pendingStudentCookie },
      body: JSON.stringify({ joinCode: clsBody.classroom.joinCode }),
    });

    await fetch(
      `${baseUrl}/api/teacher/classrooms/${classroomId}/requests/${joinBody1.membership.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
        body: JSON.stringify({ status: 'approved' }),
      }
    );
  });

  after(async () => {
    if (createdClassroomIds.length > 0) {
      const tests = await Test.find({ classroom: { $in: createdClassroomIds } }).select('_id');
      const testIds = tests.map((t) => t._id);
      if (testIds.length > 0) {
        await Attempt.deleteMany({ test: { $in: testIds } });
      }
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

  const createDraftTest = async (title, questions = validQuestions) => {
    const res = await fetch(`${baseUrl}/api/teacher/classrooms/${classroomId}/tests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({
        title,
        subject: 'Physics',
        durationMinutes: 20,
        questions,
      }),
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    return body.test.id;
  };

  it('rejects scheduling empty tests, invalid timestamps, or past timestamps', async () => {
    const emptyTestId = await createDraftTest('Empty Scheduled Attempt', []);
    const futureIso = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    const emptySched = await fetch(`${baseUrl}/api/teacher/tests/${emptyTestId}/schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ scheduledPublishAt: futureIso }),
    });
    assert.equal(emptySched.status, 400);

    const validTestId = await createDraftTest('Validation Test');

    const badDate = await fetch(`${baseUrl}/api/teacher/tests/${validTestId}/schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ scheduledPublishAt: 'not-a-date' }),
    });
    assert.equal(badDate.status, 400);

    const pastIso = new Date(Date.now() - 60 * 1000).toISOString();
    const pastSched = await fetch(`${baseUrl}/api/teacher/tests/${validTestId}/schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ scheduledPublishAt: pastIso }),
    });
    assert.equal(pastSched.status, 400);

    // Clean up draft tests from this case
    await fetch(`${baseUrl}/api/teacher/tests/${emptyTestId}`, {
      method: 'DELETE',
      headers: { Cookie: teacherACookie },
    });
    await fetch(`${baseUrl}/api/teacher/tests/${validTestId}`, {
      method: 'DELETE',
      headers: { Cookie: teacherACookie },
    });
  });

  it('enforces authorization on schedule and cancel-schedule endpoints', async () => {
    const testId = await createDraftTest('Auth Check Scheduled Test');
    const futureIso = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    const otherTeacherSched = await fetch(`${baseUrl}/api/teacher/tests/${testId}/schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherBCookie },
      body: JSON.stringify({ scheduledPublishAt: futureIso }),
    });
    assert.equal(otherTeacherSched.status, 403);

    const studentSched = await fetch(`${baseUrl}/api/teacher/tests/${testId}/schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ scheduledPublishAt: futureIso }),
    });
    assert.equal(studentSched.status, 403);

    const studentCancel = await fetch(`${baseUrl}/api/teacher/tests/${testId}/cancel-schedule`, {
      method: 'POST',
      headers: { Cookie: studentCookie },
    });
    assert.equal(studentCancel.status, 403);

    await fetch(`${baseUrl}/api/teacher/tests/${testId}`, {
      method: 'DELETE',
      headers: { Cookie: teacherACookie },
    });
  });

  it('schedules a test, hides it from students before scheduled time, and allows editing/rescheduling/canceling', async () => {
    const testId = await createDraftTest('Scheduled Electrostatics Quiz');
    const future1 = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

    const schedRes = await fetch(`${baseUrl}/api/teacher/tests/${testId}/schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ scheduledPublishAt: future1 }),
    });
    assert.equal(schedRes.status, 200);
    const schedBody = await schedRes.json();
    assert.equal(schedBody.test.status, 'scheduled');
    assert.equal(schedBody.test.scheduledPublishAt, future1);

    // Teacher dashboard & classroom detail show scheduled count
    const dashRes = await fetch(`${baseUrl}/api/teacher/classrooms`, {
      headers: { Cookie: teacherACookie },
    });
    assert.equal(dashRes.status, 200);
    const dashBody = await dashRes.json();
    assert.equal(dashBody.metrics.scheduledTests, 1);

    // Approved & pending students cannot see or access scheduled test
    const stListRes = await fetch(`${baseUrl}/api/student/classrooms/${classroomId}`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(stListRes.status, 200);
    const stListBody = await stListRes.json();
    assert.equal(stListBody.tests.some((t) => t.id === testId), false);

    const stInstRes = await fetch(`${baseUrl}/api/student/tests/${testId}`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(stInstRes.status, 404);

    const stStartRes = await fetch(`${baseUrl}/api/student/tests/${testId}/attempts/start`, {
      method: 'POST',
      headers: { Cookie: studentCookie },
    });
    assert.equal(stStartRes.status, 404);

    const pendingInstRes = await fetch(`${baseUrl}/api/student/tests/${testId}`, {
      headers: { Cookie: pendingStudentCookie },
    });
    assert.equal(pendingInstRes.status, 403);

    // Teacher can edit content while scheduled without losing scheduled status
    const editRes = await fetch(`${baseUrl}/api/teacher/tests/${testId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({
        title: 'Scheduled Electrostatics Quiz v2',
        durationMinutes: 25,
        questions: validQuestions,
      }),
    });
    assert.equal(editRes.status, 200);
    const editBody = await editRes.json();
    assert.equal(editBody.test.status, 'scheduled');
    assert.equal(editBody.test.title, 'Scheduled Electrostatics Quiz v2');

    // Teacher can reschedule to another future timestamp
    const future2 = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
    const reschedRes = await fetch(`${baseUrl}/api/teacher/tests/${testId}/schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ scheduledPublishAt: future2 }),
    });
    assert.equal(reschedRes.status, 200);
    const reschedBody = await reschedRes.json();
    assert.equal(reschedBody.test.scheduledPublishAt, future2);

    // Teacher can cancel schedule back to draft
    const cancelRes = await fetch(`${baseUrl}/api/teacher/tests/${testId}/cancel-schedule`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
    });
    assert.equal(cancelRes.status, 200);
    const cancelBody = await cancelRes.json();
    assert.equal(cancelBody.test.status, 'draft');
    assert.equal(cancelBody.test.scheduledPublishAt, null);

    // Teacher can also publish a scheduled test immediately
    const reschedAgain = await fetch(`${baseUrl}/api/teacher/tests/${testId}/schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ scheduledPublishAt: future2 }),
    });
    assert.equal(reschedAgain.status, 200);

    const publishNowRes = await fetch(`${baseUrl}/api/teacher/tests/${testId}/publish`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
    });
    assert.equal(publishNowRes.status, 200);
    const publishNowBody = await publishNowRes.json();
    assert.equal(publishNowBody.test.status, 'published');
    assert.equal(publishNowBody.test.scheduledPublishAt, null);
    assert.ok(publishNowBody.test.publishedAt);
  });

  it('auto-publishes due tests across reconciliation/restart and preserves independent student timer', async () => {
    const testId = await createDraftTest('Auto-Publish Mechanics Quiz');
    const futureIso = new Date(Date.now() + 30 * 60 * 1000).toISOString();

    const schedRes = await fetch(`${baseUrl}/api/teacher/tests/${testId}/schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ scheduledPublishAt: futureIso }),
    });
    assert.equal(schedRes.status, 200);

    // Simulate scheduled time passing while server was offline (restart recovery)
    const pastPublishTime = new Date(Date.now() - 10 * 60 * 1000);
    await Test.findByIdAndUpdate(testId, { scheduledPublishAt: pastPublishTime });

    const reconciledCount = await reconcileScheduledTests(new Date());
    assert.ok(reconciledCount >= 1);

    const dbDoc = await Test.findById(testId);
    assert.equal(dbDoc.status, 'published');
    assert.ok(dbDoc.publishedAt);
    assert.equal(dbDoc.publishedAt.toISOString(), pastPublishTime.toISOString());

    // Post-publication immutability: cannot edit, reschedule, cancel schedule, or delete
    const editPublished = await fetch(`${baseUrl}/api/teacher/tests/${testId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ title: 'Mutated', durationMinutes: 10, questions: validQuestions }),
    });
    assert.equal(editPublished.status, 409);

    const reschedulePublished = await fetch(`${baseUrl}/api/teacher/tests/${testId}/schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ scheduledPublishAt: new Date(Date.now() + 3600 * 1000).toISOString() }),
    });
    assert.equal(reschedulePublished.status, 409);

    const cancelPublished = await fetch(`${baseUrl}/api/teacher/tests/${testId}/cancel-schedule`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
    });
    assert.equal(cancelPublished.status, 409);

    // Also test direct student access auto-reconciling a due scheduled test without waiting for interval
    const testId2 = await createDraftTest('Lazy Reconcile Quiz');
    await fetch(`${baseUrl}/api/teacher/tests/${testId2}/schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ scheduledPublishAt: futureIso }),
    });
    await Test.findByIdAndUpdate(testId2, {
      scheduledPublishAt: new Date(Date.now() - 15 * 60 * 1000),
    });

    const stInstRes = await fetch(`${baseUrl}/api/student/tests/${testId2}`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(stInstRes.status, 200);
    const stInstBody = await stInstRes.json();
    assert.equal(stInstBody.test.id, testId2);

    // Student starts the test; timer must start fresh (~20 min from now, not from past scheduledPublishAt)
    const beforeStartMs = Date.now();
    const startRes = await fetch(`${baseUrl}/api/student/tests/${testId2}/attempts/start`, {
      method: 'POST',
      headers: { Cookie: studentCookie },
    });
    assert.equal(startRes.status, 201);
    const startBody = await startRes.json();
    const deadlineAtMs = new Date(startBody.attempt.deadlineAt).getTime();
    const remainingMs = deadlineAtMs - beforeStartMs;
    assert.ok(
      remainingMs >= 19 * 60 * 1000 && remainingMs <= 21 * 60 * 1000,
      `Expected ~20m remaining from start time, got ${remainingMs}ms`
    );
  });
});
