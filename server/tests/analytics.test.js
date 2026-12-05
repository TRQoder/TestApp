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

describe('Upgrade Phase 7: Individual Student Performance Analytics', () => {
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

  let st1Id = '';
  let st2Id = '';
  let st3Id = '';

  let physicsClassId = '';
  let mathClassId = '';
  let bioClassId = ''; // owned by Teacher B

  let physicsTestId = '';
  let physicsAttemptSt1 = '';
  let physicsAttemptSt3 = '';
  let bioAttemptSt1 = '';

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

    const tA = await registerUser('Teacher A', `ta_ana_${suffix}@test.local`, 'teacher');
    const tB = await registerUser('Teacher B', `tb_ana_${suffix}@test.local`, 'teacher');
    const s1 = await registerUser('Ananya Verma', `s1_ana_${suffix}@test.local`, 'student');
    const s2 = await registerUser('Zero Attempts', `s2_ana_${suffix}@test.local`, 'student');
    const s3 = await registerUser('All Skipped', `s3_ana_${suffix}@test.local`, 'student');

    teacherACookie = tA.cookie;
    teacherBCookie = tB.cookie;
    st1Cookie = s1.cookie;
    st2Cookie = s2.cookie;
    st3Cookie = s3.cookie;
    st1Id = s1.user.id;
    st2Id = s2.user.id;
    st3Id = s3.user.id;

    const createCls = async (cookie, name, subject) => {
      const res = await fetch(`${baseUrl}/api/teacher/classrooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ name, subject }),
      });
      const cls = (await res.json()).classroom;
      createdClassroomIds.push(cls.id);
      return cls;
    };

    const physicsCls = await createCls(teacherACookie, 'Class 10A — Physics', 'Physics');
    const mathCls = await createCls(teacherACookie, 'Class 10A — Math', 'Mathematics');
    const bioCls = await createCls(teacherBCookie, 'Class 10A — Bio', 'Biology');

    physicsClassId = physicsCls.id;
    mathClassId = mathCls.id;
    bioClassId = bioCls.id;

    const enroll = async (teacherCookie, classroom, studentCookie) => {
      const jRes = await fetch(`${baseUrl}/api/student/classrooms/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({ joinCode: classroom.joinCode }),
      });
      const memId = (await jRes.json()).membership.id;
      await fetch(`${baseUrl}/api/teacher/classrooms/${classroom.id}/requests/${memId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: teacherCookie },
        body: JSON.stringify({ status: 'approved' }),
      });
    };

    await enroll(teacherACookie, physicsCls, st1Cookie);
    await enroll(teacherACookie, mathCls, st1Cookie);
    await enroll(teacherBCookie, bioCls, st1Cookie);

    await enroll(teacherACookie, physicsCls, st2Cookie);
    await enroll(teacherACookie, physicsCls, st3Cookie);

    const publishTest = async (teacherCookie, clsId, title, subject) => {
      const dRes = await fetch(`${baseUrl}/api/teacher/classrooms/${clsId}/tests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: teacherCookie },
        body: JSON.stringify({
          title,
          subject,
          durationMinutes: 20,
          questions: [
            { text: 'Q1', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 0 },
            { text: 'Q2', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 1 },
            { text: 'Q3', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 2 },
            { text: 'Q4', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 3 },
          ],
        }),
      });
      const test = (await dRes.json()).test;
      await fetch(`${baseUrl}/api/teacher/tests/${test.id}/publish`, {
        method: 'POST',
        headers: { Cookie: teacherCookie },
      });
      return test;
    };

    const phyTest = await publishTest(teacherACookie, physicsClassId, 'Laws of Motion', 'Physics');
    const mathTest = await publishTest(teacherACookie, mathClassId, 'Quadratics', 'Mathematics');
    const bioTest = await publishTest(teacherBCookie, bioClassId, 'Cell Biology', 'Biology');
    physicsTestId = phyTest.id;

    // Student 1 completes Physics: 3 correct, 1 incorrect, 0 skipped -> 75% score, 75% accuracy
    physicsAttemptSt1 = (
      await (
        await fetch(`${baseUrl}/api/student/tests/${phyTest.id}/attempts/start`, {
          method: 'POST',
          headers: { Cookie: st1Cookie },
        })
      ).json()
    ).attempt.id;

    for (let i = 0; i < 3; i += 1) {
      await fetch(`${baseUrl}/api/student/attempts/${physicsAttemptSt1}/answers`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: st1Cookie },
        body: JSON.stringify({
          questionId: phyTest.questions[i].id,
          selectedOptionIndex: phyTest.questions[i].correctOptionIndex,
        }),
      });
    }
    await fetch(`${baseUrl}/api/student/attempts/${physicsAttemptSt1}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: st1Cookie },
      body: JSON.stringify({ questionId: phyTest.questions[3].id, selectedOptionIndex: 0 }),
    });
    await fetch(`${baseUrl}/api/student/attempts/${physicsAttemptSt1}/submit`, {
      method: 'POST',
      headers: { Cookie: st1Cookie },
    });

    // Simulate legacy attempt by clearing stored breakdown fields on Physics attempt to verify fallback derivation
    await Attempt.updateOne(
      { _id: physicsAttemptSt1 },
      { $set: { correctCount: null, incorrectCount: null, skippedCount: null } }
    );

    // Student 1 completes Math: 2 correct, 0 incorrect, 2 skipped -> 50% score, 100% accuracy
    const mathAttId = (
      await (
        await fetch(`${baseUrl}/api/student/tests/${mathTest.id}/attempts/start`, {
          method: 'POST',
          headers: { Cookie: st1Cookie },
        })
      ).json()
    ).attempt.id;
    for (let i = 0; i < 2; i += 1) {
      await fetch(`${baseUrl}/api/student/attempts/${mathAttId}/answers`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: st1Cookie },
        body: JSON.stringify({
          questionId: mathTest.questions[i].id,
          selectedOptionIndex: mathTest.questions[i].correctOptionIndex,
        }),
      });
    }
    await fetch(`${baseUrl}/api/student/attempts/${mathAttId}/submit`, {
      method: 'POST',
      headers: { Cookie: st1Cookie },
    });

    // Student 1 completes Biology (Teacher B's classroom - must NOT appear in Teacher A's analytics!)
    bioAttemptSt1 = (
      await (
        await fetch(`${baseUrl}/api/student/tests/${bioTest.id}/attempts/start`, {
          method: 'POST',
          headers: { Cookie: st1Cookie },
        })
      ).json()
    ).attempt.id;
    await fetch(`${baseUrl}/api/student/attempts/${bioAttemptSt1}/submit`, {
      method: 'POST',
      headers: { Cookie: st1Cookie },
    });

    // Student 3 submits Physics with all 4 skipped (0 answered)
    physicsAttemptSt3 = (
      await (
        await fetch(`${baseUrl}/api/student/tests/${phyTest.id}/attempts/start`, {
          method: 'POST',
          headers: { Cookie: st3Cookie },
        })
      ).json()
    ).attempt.id;
    await fetch(`${baseUrl}/api/student/attempts/${physicsAttemptSt3}/submit`, {
      method: 'POST',
      headers: { Cookie: st3Cookie },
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

  it('computes accurate multi-classroom metrics, subject breakdown, legacy derivation, and pagination without cross-teacher leakage', async () => {
    const res = await fetch(
      `${baseUrl}/api/teacher/classrooms/${physicsClassId}/students/${st1Id}/analytics?page=1&limit=1`,
      { headers: { Cookie: teacherACookie } }
    );
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.equal(body.student.name, 'Ananya Verma');
    // Only Teacher A's 2 classrooms (Physics + Math), never Teacher B's Biology
    assert.equal(body.student.classrooms.length, 2);
    assert.equal(JSON.stringify(body).includes('Biology'), false);

    assert.equal(body.metrics.totalAssignedTests, 2);
    assert.equal(body.metrics.completedTests, 2);
    assert.equal(body.metrics.pendingTests, 0);
    // Average of 75% and 50% = 62.5%
    assert.equal(body.metrics.averagePercentage, 62.5);
    assert.equal(body.metrics.highestPercentage, 75);
    assert.equal(body.metrics.lowestPercentage, 50);
    // 5 correct out of 6 answered (5 correct + 1 incorrect), 2 skipped -> accuracy = 83.3%
    assert.equal(body.metrics.correctCount, 5);
    assert.equal(body.metrics.incorrectCount, 1);
    assert.equal(body.metrics.skippedCount, 2);
    assert.equal(body.metrics.overallAccuracy, 83.3);

    assert.equal(body.trend.length, 2);
    assert.equal(body.subjectPerformance.length, 2);

    // Pagination check
    assert.equal(body.history.page, 1);
    assert.equal(body.history.limit, 1);
    assert.equal(body.history.totalItems, 2);
    assert.equal(body.history.totalPages, 2);
    assert.equal(body.history.items.length, 1);

    const page2Res = await fetch(
      `${baseUrl}/api/teacher/classrooms/${physicsClassId}/students/${st1Id}/analytics?page=2&limit=1`,
      { headers: { Cookie: teacherACookie } }
    );
    const page2Body = await page2Res.json();
    assert.equal(page2Body.history.page, 2);
    assert.equal(page2Body.history.items.length, 1);
  });

  it('handles zero completed tests and zero answered questions safely without division-by-zero', async () => {
    const emptyRes = await fetch(
      `${baseUrl}/api/teacher/classrooms/${physicsClassId}/students/${st2Id}/analytics`,
      { headers: { Cookie: teacherACookie } }
    );
    assert.equal(emptyRes.status, 200);
    const emptyBody = await emptyRes.json();
    assert.equal(emptyBody.metrics.totalAssignedTests, 1);
    assert.equal(emptyBody.metrics.completedTests, 0);
    assert.equal(emptyBody.metrics.pendingTests, 1);
    assert.equal(emptyBody.metrics.averagePercentage, null);
    assert.equal(emptyBody.metrics.overallAccuracy, null);
    assert.equal(emptyBody.metrics.highestPercentage, null);
    assert.equal(emptyBody.metrics.lowestPercentage, null);
    assert.deepEqual(emptyBody.trend, []);

    const zeroAnsweredRes = await fetch(
      `${baseUrl}/api/teacher/classrooms/${physicsClassId}/students/${st3Id}/analytics`,
      { headers: { Cookie: teacherACookie } }
    );
    assert.equal(zeroAnsweredRes.status, 200);
    const zeroBody = await zeroAnsweredRes.json();
    assert.equal(zeroBody.metrics.completedTests, 1);
    assert.equal(zeroBody.metrics.averagePercentage, 0);
    assert.equal(zeroBody.metrics.overallAccuracy, null);
    assert.equal(zeroBody.metrics.skippedCount, 4);
  });

  it('enforces authorization on student analytics and teacher attempt review', async () => {
    const studentTry = await fetch(
      `${baseUrl}/api/teacher/classrooms/${physicsClassId}/students/${st1Id}/analytics`,
      { headers: { Cookie: st1Cookie } }
    );
    assert.equal(studentTry.status, 403);

    const crossTeacherAnalytics = await fetch(
      `${baseUrl}/api/teacher/classrooms/${physicsClassId}/students/${st1Id}/analytics`,
      { headers: { Cookie: teacherBCookie } }
    );
    assert.equal(crossTeacherAnalytics.status, 403);

    // Student 2 is not in Math classroom -> 404
    const wrongClassroomStudent = await fetch(
      `${baseUrl}/api/teacher/classrooms/${mathClassId}/students/${st2Id}/analytics`,
      { headers: { Cookie: teacherACookie } }
    );
    assert.equal(wrongClassroomStudent.status, 404);

    // Teacher A can review Student 1's Physics attempt
    const teacherRevOk = await fetch(
      `${baseUrl}/api/teacher/attempts/${physicsAttemptSt1}/review`,
      { headers: { Cookie: teacherACookie } }
    );
    assert.equal(teacherRevOk.status, 200);
    const revBody = await teacherRevOk.json();
    assert.equal(revBody.student.name, 'Ananya Verma');
    assert.equal(revBody.attempt.correctCount, 3);
    assert.equal(revBody.attempt.incorrectCount, 1);
    assert.equal(revBody.questions.length, 4);

    // Teacher A cannot review Student 1's Biology attempt owned by Teacher B
    const crossTeacherRev = await fetch(
      `${baseUrl}/api/teacher/attempts/${bioAttemptSt1}/review`,
      { headers: { Cookie: teacherACookie } }
    );
    assert.equal(crossTeacherRev.status, 403);

    // Teacher cannot review an in-progress attempt
    const st2Start = await fetch(`${baseUrl}/api/student/tests/${physicsTestId}/attempts/start`, {
      method: 'POST',
      headers: { Cookie: st2Cookie },
    });
    const st2InProgressId = (await st2Start.json()).attempt.id;
    const inProgressRev = await fetch(
      `${baseUrl}/api/teacher/attempts/${st2InProgressId}/review`,
      { headers: { Cookie: teacherACookie } }
    );
    assert.equal(inProgressRev.status, 409);
  });
});
