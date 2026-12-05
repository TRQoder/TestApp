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

describe('Upgrade Phase 7: Answer Review & Teacher Release Controls', () => {
  let server;
  let baseUrl;
  const createdUserIds = [];
  const createdClassroomIds = [];
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  let teacherACookie = '';
  let teacherBCookie = '';
  let st1Cookie = '';
  let st2Cookie = '';
  let classroomId = '';

  let manualTestId = '';
  let manualQuestions = [];
  let manualAttemptId = '';

  let immediateTestId = '';
  let immediateQuestions = [];
  let immediateAttemptId = '';

  let disabledTestId = '';
  let disabledAttemptId = '';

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

    const tA = await registerUser('Teacher A', `ta_rev_${suffix}@test.local`, 'teacher');
    const tB = await registerUser('Teacher B', `tb_rev_${suffix}@test.local`, 'teacher');
    const s1 = await registerUser('Student 1', `s1_rev_${suffix}@test.local`, 'student');
    const s2 = await registerUser('Student 2', `s2_rev_${suffix}@test.local`, 'student');

    teacherACookie = tA.cookie;
    teacherBCookie = tB.cookie;
    st1Cookie = s1.cookie;
    st2Cookie = s2.cookie;

    const clsRes = await fetch(`${baseUrl}/api/teacher/classrooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ name: 'Class 10A — Physics', subject: 'Physics' }),
    });
    const cls = (await clsRes.json()).classroom;
    classroomId = cls.id;
    createdClassroomIds.push(classroomId);

    for (const cookie of [st1Cookie, st2Cookie]) {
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

    const createAndPublish = async (title, answerReleasePolicy) => {
      const draftRes = await fetch(`${baseUrl}/api/teacher/classrooms/${classroomId}/tests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
        body: JSON.stringify({
          title,
          durationMinutes: 15,
          ...(answerReleasePolicy ? { answerReleasePolicy } : {}),
          questions: [
            { text: 'Q1', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 0 },
            { text: 'Q2', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 1 },
            { text: 'Q3', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 2 },
          ],
        }),
      });
      assert.equal(draftRes.status, 201);
      const test = (await draftRes.json()).test;
      await fetch(`${baseUrl}/api/teacher/tests/${test.id}/publish`, {
        method: 'POST',
        headers: { Cookie: teacherACookie },
      });
      return test;
    };

    const manualTest = await createAndPublish('Manual Policy Test'); // defaults to manual
    assert.equal(manualTest.answerReleasePolicy, 'manual');
    assert.equal(manualTest.answersReleased, false);
    manualTestId = manualTest.id;
    manualQuestions = manualTest.questions;

    const immediateTest = await createAndPublish('Immediate Policy Test', 'immediate');
    assert.equal(immediateTest.answerReleasePolicy, 'immediate');
    assert.equal(immediateTest.answersReleased, true);
    immediateTestId = immediateTest.id;
    immediateQuestions = immediateTest.questions;

    const disabledTest = await createAndPublish('Disabled Policy Test', 'disabled');
    assert.equal(disabledTest.answerReleasePolicy, 'disabled');
    assert.equal(disabledTest.answersReleased, false);
    disabledTestId = disabledTest.id;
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

  it('never leaks correct answers before finalization even on immediate policy tests', async () => {
    const startRes = await fetch(`${baseUrl}/api/student/tests/${immediateTestId}/attempts/start`, {
      method: 'POST',
      headers: { Cookie: st1Cookie },
    });
    assert.equal(startRes.status, 201);
    const startBody = await startRes.json();
    immediateAttemptId = startBody.attempt.id;
    assert.equal(JSON.stringify(startBody).includes('correctOptionIndex'), false);

    // Requesting review while in_progress must fail with 409 and no answer keys
    const revInProgress = await fetch(
      `${baseUrl}/api/student/attempts/${immediateAttemptId}/review`,
      { headers: { Cookie: st1Cookie } }
    );
    assert.equal(revInProgress.status, 409);
    const revInProgressBody = await revInProgress.json();
    assert.equal(JSON.stringify(revInProgressBody).includes('correctOptionIndex'), false);

    // Save 1 correct (Q1=0), 1 incorrect (Q2=3), leave Q3 skipped, then submit
    await fetch(`${baseUrl}/api/student/attempts/${immediateAttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: st1Cookie },
      body: JSON.stringify({ questionId: immediateQuestions[0].id, selectedOptionIndex: 0 }),
    });
    await fetch(`${baseUrl}/api/student/attempts/${immediateAttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: st1Cookie },
      body: JSON.stringify({ questionId: immediateQuestions[1].id, selectedOptionIndex: 3 }),
    });
    await fetch(`${baseUrl}/api/student/attempts/${immediateAttemptId}/submit`, {
      method: 'POST',
      headers: { Cookie: st1Cookie },
    });

    // Immediate policy permits review right away with exact breakdown
    const revOk = await fetch(`${baseUrl}/api/student/attempts/${immediateAttemptId}/review`, {
      headers: { Cookie: st1Cookie },
    });
    assert.equal(revOk.status, 200);
    const revBody = await revOk.json();
    assert.equal(revBody.canReview, true);
    assert.equal(revBody.attempt.correctCount, 1);
    assert.equal(revBody.attempt.incorrectCount, 1);
    assert.equal(revBody.attempt.skippedCount, 1);
    assert.equal(revBody.questions[0].status, 'correct');
    assert.equal(revBody.questions[0].marksEarned, 1);
    assert.equal(revBody.questions[1].status, 'incorrect');
    assert.equal(revBody.questions[1].selectedOptionIndex, 3);
    assert.equal(revBody.questions[1].correctOptionIndex, 1);
    assert.equal(revBody.questions[2].status, 'skipped');
    assert.equal(revBody.questions[2].selectedOptionIndex, null);
    assert.equal(revBody.questions[2].correctOptionIndex, 2);
  });

  it('enforces manual release policy lock/unlock and prevents cross-student/cross-teacher access', async () => {
    const startRes = await fetch(`${baseUrl}/api/student/tests/${manualTestId}/attempts/start`, {
      method: 'POST',
      headers: { Cookie: st1Cookie },
    });
    manualAttemptId = (await startRes.json()).attempt.id;

    await fetch(`${baseUrl}/api/student/attempts/${manualAttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: st1Cookie },
      body: JSON.stringify({ questionId: manualQuestions[0].id, selectedOptionIndex: 0 }),
    });
    await fetch(`${baseUrl}/api/student/attempts/${manualAttemptId}/submit`, {
      method: 'POST',
      headers: { Cookie: st1Cookie },
    });

    // Initially locked
    const lockedRes = await fetch(`${baseUrl}/api/student/attempts/${manualAttemptId}/review`, {
      headers: { Cookie: st1Cookie },
    });
    assert.equal(lockedRes.status, 200);
    const lockedBody = await lockedRes.json();
    assert.equal(lockedBody.canReview, false);
    assert.equal(lockedBody.questions, undefined);
    assert.equal(JSON.stringify(lockedBody).includes('correctOptionIndex'), false);

    // Other teacher cannot change release policy
    const otherTeacherPatch = await fetch(
      `${baseUrl}/api/teacher/tests/${manualTestId}/release-policy`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: teacherBCookie },
        body: JSON.stringify({ answerReleasePolicy: 'manual', answersReleased: true }),
      }
    );
    assert.equal(otherTeacherPatch.status, 403);

    // Teacher A releases answers
    const releaseRes = await fetch(
      `${baseUrl}/api/teacher/tests/${manualTestId}/release-policy`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
        body: JSON.stringify({ answerReleasePolicy: 'manual', answersReleased: true }),
      }
    );
    assert.equal(releaseRes.status, 200);
    assert.equal((await releaseRes.json()).test.answersReleased, true);

    // Student 2 cannot review Student 1's attempt
    const otherStudentRev = await fetch(
      `${baseUrl}/api/student/attempts/${manualAttemptId}/review`,
      { headers: { Cookie: st2Cookie } }
    );
    assert.equal(otherStudentRev.status, 403);

    // Student 1 can now review
    const unlockedRes = await fetch(`${baseUrl}/api/student/attempts/${manualAttemptId}/review`, {
      headers: { Cookie: st1Cookie },
    });
    assert.equal(unlockedRes.status, 200);
    const unlockedBody = await unlockedRes.json();
    assert.equal(unlockedBody.canReview, true);
    assert.equal(unlockedBody.questions.length, 3);

    // Teacher A locks answers again
    await fetch(`${baseUrl}/api/teacher/tests/${manualTestId}/release-policy`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ answerReleasePolicy: 'manual', answersReleased: false }),
    });
    const relockedRes = await fetch(`${baseUrl}/api/student/attempts/${manualAttemptId}/review`, {
      headers: { Cookie: st1Cookie },
    });
    const relockedBody = await relockedRes.json();
    assert.equal(relockedBody.canReview, false);
    assert.equal(relockedBody.questions, undefined);
  });

  it('enforces disabled release policy and blocks releasing while disabled', async () => {
    const startRes = await fetch(`${baseUrl}/api/student/tests/${disabledTestId}/attempts/start`, {
      method: 'POST',
      headers: { Cookie: st1Cookie },
    });
    disabledAttemptId = (await startRes.json()).attempt.id;

    await fetch(`${baseUrl}/api/student/attempts/${disabledAttemptId}/submit`, {
      method: 'POST',
      headers: { Cookie: st1Cookie },
    });

    const revRes = await fetch(`${baseUrl}/api/student/attempts/${disabledAttemptId}/review`, {
      headers: { Cookie: st1Cookie },
    });
    assert.equal(revRes.status, 200);
    const revBody = await revRes.json();
    assert.equal(revBody.canReview, false);
    assert.equal(revBody.answerReleasePolicy, 'disabled');
    assert.equal(revBody.questions, undefined);

    const badToggle = await fetch(
      `${baseUrl}/api/teacher/tests/${disabledTestId}/release-policy`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
        body: JSON.stringify({ answersReleased: true }),
      }
    );
    assert.equal(badToggle.status, 409);
  });
});
