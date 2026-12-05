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

const sampleQuestions = [
  { text: 'Q1', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 0 },
  { text: 'Q2', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 1 },
  { text: 'Q3', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 2 },
  { text: 'Q4', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 3 },
];

describe('Feature 2: Rank-wise Results & Leaderboard', () => {
  let server;
  let baseUrl;
  const createdUserIds = [];
  const createdClassroomIds = [];
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  let teacherCookie = '';
  let otherTeacherCookie = '';
  const students = {};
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

    const tA = await registerUser('Prof. Sharma', `ta_rank_${suffix}@test.local`, 'teacher');
    const tB = await registerUser('Other Teacher', `tb_rank_${suffix}@test.local`, 'teacher');
    teacherCookie = tA.cookie;
    otherTeacherCookie = tB.cookie;

    for (const key of ['alice', 'bob', 'charlie', 'diana', 'evan']) {
      const name = key.charAt(0).toUpperCase() + key.slice(1);
      students[key] = await registerUser(name, `${key}_rank_${suffix}@test.local`, 'student');
    }

    const clsRes = await fetch(`${baseUrl}/api/teacher/classrooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherCookie },
      body: JSON.stringify({ name: 'Math 101', subject: 'Mathematics' }),
    });
    assert.equal(clsRes.status, 201);
    const clsBody = await clsRes.json();
    classroomId = clsBody.classroom.id;
    createdClassroomIds.push(classroomId);

    for (const key of ['alice', 'bob', 'charlie', 'diana', 'evan']) {
      const joinRes = await fetch(`${baseUrl}/api/student/classrooms/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: students[key].cookie },
        body: JSON.stringify({ joinCode: clsBody.classroom.joinCode }),
      });
      const joinBody = await joinRes.json();
      await fetch(
        `${baseUrl}/api/teacher/classrooms/${classroomId}/requests/${joinBody.membership.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: teacherCookie },
          body: JSON.stringify({ status: 'approved' }),
        }
      );
    }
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

  const createAndPublishTest = async (title) => {
    const draftRes = await fetch(`${baseUrl}/api/teacher/classrooms/${classroomId}/tests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherCookie },
      body: JSON.stringify({
        title,
        subject: 'Mathematics',
        durationMinutes: 15,
        questions: sampleQuestions,
      }),
    });
    assert.equal(draftRes.status, 201);
    const draftBody = await draftRes.json();
    const testId = draftBody.test.id;

    const pubRes = await fetch(`${baseUrl}/api/teacher/tests/${testId}/publish`, {
      method: 'POST',
      headers: { Cookie: teacherCookie },
    });
    assert.equal(pubRes.status, 200);
    const pubBody = await pubRes.json();
    return { testId, questions: pubBody.test.questions };
  };

  const completeAttemptForStudent = async (cookie, testId, questions, numCorrect, numWrong = 0) => {
    const startRes = await fetch(`${baseUrl}/api/student/tests/${testId}/attempts/start`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    assert.equal(startRes.status, 201);
    const startBody = await startRes.json();
    const attemptId = startBody.attempt.id;

    for (let i = 0; i < numCorrect; i += 1) {
      await fetch(`${baseUrl}/api/student/attempts/${attemptId}/answers`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ questionId: questions[i].id, selectedOptionIndex: i }),
      });
    }
    for (let j = numCorrect; j < numCorrect + numWrong && j < questions.length; j += 1) {
      const wrongOption = (j + 1) % 4;
      await fetch(`${baseUrl}/api/student/attempts/${attemptId}/answers`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ questionId: questions[j].id, selectedOptionIndex: wrongOption }),
      });
    }

    const subRes = await fetch(`${baseUrl}/api/student/attempts/${attemptId}/submit`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    assert.equal(subRes.status, 200);
    return attemptId;
  };

  it('handles empty submissions safely before any student finishes', async () => {
    const { testId } = await createAndPublishTest('Empty Rankings Quiz');

    const res = await fetch(`${baseUrl}/api/teacher/tests/${testId}/results`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.rankingStatus, 'provisional');
    assert.deepEqual(body.topThree, []);
    assert.deepEqual(body.leaderboard, []);
    assert.equal(body.summary.submittedCount, 0);
    assert.equal(body.summary.averageScore, null);
  });

  it('applies competition ranking (1, 1, 3, 4), updates dynamically, switches provisional to final, and protects student privacy', async () => {
    const { testId, questions } = await createAndPublishTest('Competition Ranking Test');

    // Charlie finishes first with 3/4 -> provisionally Rank #1
    const charlieAttemptId = await completeAttemptForStudent(
      students.charlie.cookie,
      testId,
      questions,
      3,
      1
    );

    const charlieInitial = await (
      await fetch(`${baseUrl}/api/student/attempts/${charlieAttemptId}/result`, {
        headers: { Cookie: students.charlie.cookie },
      })
    ).json();
    assert.equal(charlieInitial.ranking.rank, 1);
    assert.equal(charlieInitial.ranking.totalParticipants, 1);
    assert.equal(charlieInitial.ranking.rankingStatus, 'provisional');
    assert.equal(charlieInitial.ranking.topThree.length, 1);
    assert.equal(charlieInitial.ranking.topThree[0].isCurrentStudent, true);

    // Alice (4/4), Bob (4/4), Diana (2/4) complete next -> Alice=1, Bob=1, Charlie=3, Diana=4!
    await completeAttemptForStudent(students.alice.cookie, testId, questions, 4, 0);
    await completeAttemptForStudent(students.bob.cookie, testId, questions, 4, 0);
    const dianaAttemptId = await completeAttemptForStudent(
      students.diana.cookie,
      testId,
      questions,
      2,
      2
    );

    // Teacher view reflects exact 1, 1, 3, 4 competition ranks and full metrics
    const teacherRes = await fetch(`${baseUrl}/api/teacher/tests/${testId}/results`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(teacherRes.status, 200);
    const teacherBody = await teacherRes.json();

    assert.equal(teacherBody.rankingStatus, 'provisional');
    assert.equal(teacherBody.leaderboard.length, 4);
    assert.deepEqual(
      teacherBody.leaderboard.map((e) => [e.score, e.rank]),
      [
        [4, 1],
        [4, 1],
        [3, 3],
        [2, 4],
      ]
    );
    const rankByName = new Map(teacherBody.leaderboard.map((e) => [e.studentName, e.rank]));
    assert.equal(rankByName.get('Alice'), 1);
    assert.equal(rankByName.get('Bob'), 1);
    assert.equal(rankByName.get('Charlie'), 3);
    assert.equal(rankByName.get('Diana'), 4);
    assert.equal(teacherBody.topThree.length, 3);
    assert.equal(teacherBody.topThree.every((e) => e.rank <= 3), true);

    const dianaTeacherRow = teacherBody.results.find((r) => r.name === 'Diana');
    assert.equal(dianaTeacherRow.rank, 4);
    assert.equal(dianaTeacherRow.correctCount, 2);
    assert.equal(dianaTeacherRow.incorrectCount, 2);
    assert.ok(Number.isFinite(dianaTeacherRow.timeTakenSeconds));

    // Dynamic update check: Charlie now has rank 3 of 4; Diana has rank 4 and sees ONLY topThree (not rank 4 Evan/other private data)
    const charlieUpdated = await (
      await fetch(`${baseUrl}/api/student/attempts/${charlieAttemptId}/result`, {
        headers: { Cookie: students.charlie.cookie },
      })
    ).json();
    assert.equal(charlieUpdated.ranking.rank, 3);
    assert.equal(charlieUpdated.ranking.totalParticipants, 4);

    const dianaResultRes = await fetch(`${baseUrl}/api/student/attempts/${dianaAttemptId}/result`, {
      headers: { Cookie: students.diana.cookie },
    });
    assert.equal(dianaResultRes.status, 200);
    const dianaResult = await dianaResultRes.json();
    assert.equal(dianaResult.ranking.rank, 4);
    assert.equal(dianaResult.ranking.totalParticipants, 4);
    assert.equal(dianaResult.ranking.topThree.length, 3);
    assert.equal(dianaResult.results, undefined);
    assert.equal(dianaResult.leaderboard, undefined);

    // Ensure no emails, studentIds, or attemptIds leak inside student topThree entries
    for (const entry of dianaResult.ranking.topThree) {
      assert.equal(entry.studentId, undefined);
      assert.equal(entry.studentEmail, undefined);
      assert.equal(entry.email, undefined);
      assert.equal(entry.attemptId, undefined);
      assert.equal(entry.correctCount, undefined);
      assert.equal(entry.isCurrentStudent, false);
    }

    // Close the test -> rankingStatus switches to 'final'
    const closeRes = await fetch(`${baseUrl}/api/teacher/tests/${testId}/close`, {
      method: 'POST',
      headers: { Cookie: teacherCookie },
    });
    assert.equal(closeRes.status, 200);

    const dianaFinal = await (
      await fetch(`${baseUrl}/api/student/attempts/${dianaAttemptId}/result`, {
        headers: { Cookie: students.diana.cookie },
      })
    ).json();
    assert.equal(dianaFinal.ranking.rankingStatus, 'final');

    const teacherFinal = await (
      await fetch(`${baseUrl}/api/teacher/tests/${testId}/results`, {
        headers: { Cookie: teacherCookie },
      })
    ).json();
    assert.equal(teacherFinal.rankingStatus, 'final');

    // Cross-teacher access remains forbidden
    const otherRes = await fetch(`${baseUrl}/api/teacher/tests/${testId}/results`, {
      headers: { Cookie: otherTeacherCookie },
    });
    assert.equal(otherRes.status, 403);
  });

  it('includes tied Rank 3 entries consistently in topThree leaderboard', async () => {
    const { testId, questions } = await createAndPublishTest('Tied Rank 3 Test');

    // Alice=4(1), Bob=3(2), Charlie=2(3), Diana=2(3), Evan=1(5)
    await completeAttemptForStudent(students.alice.cookie, testId, questions, 4);
    await completeAttemptForStudent(students.bob.cookie, testId, questions, 3);
    await completeAttemptForStudent(students.charlie.cookie, testId, questions, 2);
    await completeAttemptForStudent(students.diana.cookie, testId, questions, 2);
    await completeAttemptForStudent(students.evan.cookie, testId, questions, 1);

    const teacherRes = await fetch(`${baseUrl}/api/teacher/tests/${testId}/results`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(teacherRes.status, 200);
    const body = await teacherRes.json();

    assert.deepEqual(
      body.leaderboard.map((e) => e.rank),
      [1, 2, 3, 3, 5]
    );
    assert.equal(body.topThree.length, 4);
    assert.deepEqual(
      body.topThree.map((e) => e.rank),
      [1, 2, 3, 3]
    );
  });
});
