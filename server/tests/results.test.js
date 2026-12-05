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

describe('Phase 6: Automatic Scoring & Result Dashboard', () => {
  let server;
  let baseUrl;
  const createdUserIds = [];
  const createdClassroomIds = [];
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  let teacherACookie = '';
  let teacherBCookie = '';
  let st1Cookie = '';
  let st2Cookie = '';
  let st3Cookie = '';
  let classroomId = '';
  let testId = '';
  let questions = [];
  let st1AttemptId = '';
  let st2AttemptId = '';
  let st3AttemptId = '';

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

    const tA = await registerUser('Teacher A', `ta_p6_${suffix}@test.local`, 'teacher');
    const tB = await registerUser('Teacher B', `tb_p6_${suffix}@test.local`, 'teacher');
    const st1 = await registerUser('Alice', `s1_p6_${suffix}@test.local`, 'student');
    const st2 = await registerUser('Bob', `s2_p6_${suffix}@test.local`, 'student');
    const st3 = await registerUser('Charlie', `s3_p6_${suffix}@test.local`, 'student');
    const st4 = await registerUser('Diana', `s4_p6_${suffix}@test.local`, 'student');

    teacherACookie = tA.cookie;
    teacherBCookie = tB.cookie;
    st1Cookie = st1.cookie;
    st2Cookie = st2.cookie;
    st3Cookie = st3.cookie;

    const clsRes = await fetch(`${baseUrl}/api/teacher/classrooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ name: 'Class 12A — Mechanics' }),
    });
    const cls = (await clsRes.json()).classroom;
    classroomId = cls.id;
    createdClassroomIds.push(classroomId);

    for (const cookie of [st1.cookie, st2.cookie, st3.cookie, st4.cookie]) {
      const jRes = await fetch(`${baseUrl}/api/student/classrooms/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ joinCode: cls.joinCode }),
      });
      const memId = (await jRes.json()).membership.id;
      await fetch(`${baseUrl}/api/teacher/classrooms/${classroomId}/requests/${memId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
        body: JSON.stringify({ status: 'approved' }),
      });
    }

    const draftRes = await fetch(`${baseUrl}/api/teacher/classrooms/${classroomId}/tests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({
        title: 'Kinematics Test',
        durationMinutes: 20,
        questions: [
          { text: 'Q1', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 0 },
          { text: 'Q2', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 1 },
          { text: 'Q3', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 2 },
        ],
      }),
    });
    const test = (await draftRes.json()).test;
    testId = test.id;
    questions = test.questions;

    await fetch(`${baseUrl}/api/teacher/tests/${testId}/publish`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
    });

    // Start attempts for st1, st2, st3 (st4 stays not_attempted)
    st1AttemptId = (
      await (
        await fetch(`${baseUrl}/api/student/tests/${testId}/attempts/start`, {
          method: 'POST',
          headers: { Cookie: st1Cookie },
        })
      ).json()
    ).attempt.id;

    st2AttemptId = (
      await (
        await fetch(`${baseUrl}/api/student/tests/${testId}/attempts/start`, {
          method: 'POST',
          headers: { Cookie: st2Cookie },
        })
      ).json()
    ).attempt.id;

    st3AttemptId = (
      await (
        await fetch(`${baseUrl}/api/student/tests/${testId}/attempts/start`, {
          method: 'POST',
          headers: { Cookie: st3Cookie },
        })
      ).json()
    ).attempt.id;

    // Student 1: 2 correct, 1 wrong -> 2/3 (66.67%)
    await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: st1Cookie },
      body: JSON.stringify({ questionId: questions[0].id, selectedOptionIndex: 0 }),
    });
    await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: st1Cookie },
      body: JSON.stringify({ questionId: questions[1].id, selectedOptionIndex: 1 }),
    });
    await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: st1Cookie },
      body: JSON.stringify({ questionId: questions[2].id, selectedOptionIndex: 0 }),
    });
    await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/submit`, {
      method: 'POST',
      headers: { Cookie: st1Cookie },
    });

    // Student 2: 1 correct, 2 unanswered -> 1/3 (33.33%)
    await fetch(`${baseUrl}/api/student/attempts/${st2AttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: st2Cookie },
      body: JSON.stringify({ questionId: questions[0].id, selectedOptionIndex: 0 }),
    });
    await fetch(`${baseUrl}/api/student/attempts/${st2AttemptId}/submit`, {
      method: 'POST',
      headers: { Cookie: st2Cookie },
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

  it('returns finalized student score without answer keys and enforces result authorization', async () => {
    // In-progress attempt cannot fetch finalized result
    const inProgressRes = await fetch(`${baseUrl}/api/student/attempts/${st3AttemptId}/result`, {
      headers: { Cookie: st3Cookie },
    });
    assert.equal(inProgressRes.status, 409);

    // Student 2 cannot view Student 1's result
    const crossStudentRes = await fetch(
      `${baseUrl}/api/student/attempts/${st1AttemptId}/result`,
      { headers: { Cookie: st2Cookie } }
    );
    assert.equal(crossStudentRes.status, 403);

    // Student 1 sees own finalized result without answer keys
    const st1ResultRes = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/result`, {
      headers: { Cookie: st1Cookie },
    });
    assert.equal(st1ResultRes.status, 200);
    const st1Result = await st1ResultRes.json();
    assert.equal(st1Result.attempt.score, 2);
    assert.equal(st1Result.attempt.totalQuestions, 3);
    assert.equal(st1Result.attempt.percentage, 66.67);
    assert.equal(st1Result.test.questions, undefined);
    assert.equal(JSON.stringify(st1Result).includes('correctOptionIndex'), false);

    // Student 2 sees 1/3 (33.33%)
    const st2ResultRes = await fetch(`${baseUrl}/api/student/attempts/${st2AttemptId}/result`, {
      headers: { Cookie: st2Cookie },
    });
    assert.equal(st2ResultRes.status, 200);
    const st2Result = await st2ResultRes.json();
    assert.equal(st2Result.attempt.score, 1);
    assert.equal(st2Result.attempt.percentage, 33.33);
  });

  it('returns accurate teacher results dashboard, averages, and status breakdown while denying unauthorized access', async () => {
    const studentTry = await fetch(`${baseUrl}/api/teacher/tests/${testId}/results`, {
      headers: { Cookie: st1Cookie },
    });
    assert.equal(studentTry.status, 403);

    const otherTeacherTry = await fetch(`${baseUrl}/api/teacher/tests/${testId}/results`, {
      headers: { Cookie: teacherBCookie },
    });
    assert.equal(otherTeacherTry.status, 403);

    const res = await fetch(`${baseUrl}/api/teacher/tests/${testId}/results`, {
      headers: { Cookie: teacherACookie },
    });
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.equal(body.summary.totalStudents, 4);
    assert.equal(body.summary.submittedCount, 2);
    assert.equal(body.summary.inProgressCount, 1);
    assert.equal(body.summary.notAttemptedCount, 1);
    assert.equal(body.summary.averageScore, 1.5);
    assert.equal(body.summary.averagePercentage, 50);

    const byName = new Map(body.results.map((r) => [r.name, r]));
    assert.equal(byName.get('Alice').status, 'submitted');
    assert.equal(byName.get('Alice').score, 2);
    assert.equal(byName.get('Bob').status, 'submitted');
    assert.equal(byName.get('Bob').score, 1);
    assert.equal(byName.get('Charlie').status, 'in_progress');
    assert.ok(byName.get('Charlie').remainingSeconds > 0);
    assert.equal(byName.get('Diana').status, 'not_attempted');

    // Classroom detail reflects submittedCount: 2
    const clsDetail = await (
      await fetch(`${baseUrl}/api/teacher/classrooms/${classroomId}`, {
        headers: { Cookie: teacherACookie },
      })
    ).json();
    assert.equal(clsDetail.tests[0].submittedCount, 2);
  });
});
