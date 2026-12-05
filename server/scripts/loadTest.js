import assert from 'node:assert/strict';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { Attempt } from '../src/models/Attempt.js';
import { Classroom } from '../src/models/Classroom.js';
import { Membership } from '../src/models/Membership.js';
import { Test } from '../src/models/Test.js';
import { User } from '../src/models/User.js';

const STUDENT_COUNT = 100;

const percentile = (sorted, p) => {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[idx] * 100) / 100;
};

const timedFetch = async (url, options) => {
  const start = performance.now();
  const res = await fetch(url, options);
  const elapsedMs = performance.now() - start;
  const body = await res.json();
  return { status: res.status, body, elapsedMs };
};

const runLoadTest = async () => {
  await connectDB(env.mongoUri);

  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen({ port: 0, host: '127.0.0.1', backlog: 1024 }, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const createdUserIds = [];
  let classroomId = null;

  try {
    console.log(`[load-test] Provisioning teacher, classroom, test, and ${STUDENT_COUNT} students...`);

    const passwordHash = await bcrypt.hash('Password123!', 8);
    const teacher = await User.create({
      name: 'Load Test Teacher',
      email: `lt_teacher_${suffix}@test.local`,
      passwordHash,
      role: 'teacher',
    });
    createdUserIds.push(teacher._id);

    const classroom = await Classroom.create({
      name: 'Load Test Classroom 10A',
      teacher: teacher._id,
      joinCode: `LT-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    });
    classroomId = classroom._id;

    const test = await Test.create({
      classroom: classroom._id,
      teacher: teacher._id,
      title: '100-User Concurrent Load Test',
      durationMinutes: 30,
      status: 'published',
      publishedAt: new Date(),
      questions: [
        { text: 'Q1', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 0 },
        { text: 'Q2', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 1 },
        { text: 'Q3', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 2 },
        { text: 'Q4', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 3 },
        { text: 'Q5', options: ['A', 'B', 'C', 'D'], correctOptionIndex: 0 },
      ],
    });

    const studentDocs = await User.insertMany(
      Array.from({ length: STUDENT_COUNT }, (_, idx) => ({
        name: `Student ${idx + 1}`,
        email: `lt_s${idx + 1}_${suffix}@test.local`,
        passwordHash,
        role: 'student',
      }))
    );
    for (const s of studentDocs) createdUserIds.push(s._id);

    await Membership.insertMany(
      studentDocs.map((s) => ({
        classroom: classroom._id,
        student: s._id,
        status: 'approved',
        requestedAt: new Date(),
        reviewedAt: new Date(),
      }))
    );

    const students = studentDocs.map((s, idx) => {
      const token = jwt.sign({ sub: s._id.toString(), role: 'student' }, env.jwtSecret, {
        expiresIn: '1h',
      });
      // Alternate expected scores: even students score 5/5, odd students score 3/5
      const expectedCorrect = idx % 2 === 0 ? 5 : 3;
      return {
        id: s._id.toString(),
        cookie: `${env.cookieName}=${token}`,
        expectedCorrect,
      };
    });

    // 1. All 100 students concurrently start the test
    const startResponses = await Promise.all(
      students.map((st) =>
        timedFetch(`${baseUrl}/api/student/tests/${test._id.toString()}/attempts/start`, {
          method: 'POST',
          headers: { Cookie: st.cookie },
        })
      )
    );

    const startLatencies = [];
    for (let i = 0; i < students.length; i += 1) {
      const r = startResponses[i];
      assert.ok([200, 201].includes(r.status), `Start failed with ${r.status}`);
      students[i].attemptId = r.body.attempt.id;
      startLatencies.push(r.elapsedMs);
    }

    // 2. All 100 students concurrently work through 5 questions (each changing Q0 once = 600 saves)
    const questionIds = test.questions.map((q) => q._id.toString());
    const saveResults = (
      await Promise.all(
        students.map(async (st) => {
          const perStudentLatencies = [];

          const initialSave = await timedFetch(
            `${baseUrl}/api/student/attempts/${st.attemptId}/answers`,
            {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json', Cookie: st.cookie },
              body: JSON.stringify({
                questionId: questionIds[0],
                selectedOptionIndex: 2,
              }),
            }
          );
          assert.equal(initialSave.status, 200, `Initial save failed: ${initialSave.status}`);
          perStudentLatencies.push(initialSave.elapsedMs);

          for (let qIdx = 0; qIdx < 5; qIdx += 1) {
            const finalOption =
              st.expectedCorrect === 5
                ? test.questions[qIdx].correctOptionIndex
                : qIdx < 3
                ? test.questions[qIdx].correctOptionIndex
                : (test.questions[qIdx].correctOptionIndex + 1) % 4;

            const saveRes = await timedFetch(
              `${baseUrl}/api/student/attempts/${st.attemptId}/answers`,
              {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', Cookie: st.cookie },
                body: JSON.stringify({
                  questionId: questionIds[qIdx],
                  selectedOptionIndex: finalOption,
                }),
              }
            );
            assert.equal(
              saveRes.status,
              200,
              `Save failed with ${saveRes.status}: ${saveRes.body?.error}`
            );
            perStudentLatencies.push(saveRes.elapsedMs);
          }

          return perStudentLatencies;
        })
      )
    ).flat();

    const saveLatencies = saveResults;

    // 3. All 100 students concurrently submit (plus duplicate submit check on first 10)
    const submitResponses = await Promise.all([
      ...students.map((st) =>
        timedFetch(`${baseUrl}/api/student/attempts/${st.attemptId}/submit`, {
          method: 'POST',
          headers: { Cookie: st.cookie },
        })
      ),
      ...students.slice(0, 10).map((st) =>
        timedFetch(`${baseUrl}/api/student/attempts/${st.attemptId}/submit`, {
          method: 'POST',
          headers: { Cookie: st.cookie },
        })
      ),
    ]);

    const submitLatencies = [];
    for (let i = 0; i < students.length; i += 1) {
      const r = submitResponses[i];
      assert.equal(r.status, 200, `Submit failed with ${r.status}`);
      assert.equal(r.body.attempt.score, students[i].expectedCorrect);
      submitLatencies.push(r.elapsedMs);
    }
    for (let i = students.length; i < submitResponses.length; i += 1) {
      assert.equal(submitResponses[i].status, 200);
    }

    // 4. Verify zero duplicate attempts in MongoDB and exact teacher results summary
    const attemptCount = await Attempt.countDocuments({ test: test._id });
    assert.equal(attemptCount, STUDENT_COUNT);

    const teacherToken = jwt.sign({ sub: teacher._id.toString(), role: 'teacher' }, env.jwtSecret, {
      expiresIn: '1h',
    });
    const resultsRes = await timedFetch(
      `${baseUrl}/api/teacher/tests/${test._id.toString()}/results`,
      {
        headers: { Cookie: `${env.cookieName}=${teacherToken}` },
      }
    );
    assert.equal(resultsRes.status, 200);
    assert.equal(resultsRes.body.summary.submittedCount, STUDENT_COUNT);
    assert.equal(resultsRes.body.summary.averageScore, 4);

    startLatencies.sort((a, b) => a - b);
    saveLatencies.sort((a, b) => a - b);
    submitLatencies.sort((a, b) => a - b);

    console.log(`[load-test] Completed ${STUDENT_COUNT} concurrent students successfully.`);
    console.log(
      `[load-test] Start (100 reqs):  p50=${percentile(startLatencies, 50)}ms, p95=${percentile(startLatencies, 95)}ms, max=${percentile(startLatencies, 100)}ms`
    );
    console.log(
      `[load-test] Save  (600 reqs):  p50=${percentile(saveLatencies, 50)}ms, p95=${percentile(saveLatencies, 95)}ms, max=${percentile(saveLatencies, 100)}ms`
    );
    console.log(
      `[load-test] Submit (110 reqs): p50=${percentile(submitLatencies, 50)}ms, p95=${percentile(submitLatencies, 95)}ms, max=${percentile(submitLatencies, 100)}ms`
    );
    console.log(`[load-test] Teacher results fetch: ${Math.round(resultsRes.elapsedMs * 100) / 100}ms`);
  } finally {
    if (classroomId) {
      await Attempt.deleteMany({ classroom: classroomId });
      await Test.deleteMany({ classroom: classroomId });
      await Membership.deleteMany({ classroom: classroomId });
      await Classroom.deleteOne({ _id: classroomId });
    }
    if (createdUserIds.length > 0) {
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }
    await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
  }
};

runLoadTest().catch((err) => {
  console.error('[load-test] FAILED:', err);
  process.exit(1);
});
