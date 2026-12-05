import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import ExcelJS from 'exceljs';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { Attempt } from '../src/models/Attempt.js';
import { Classroom } from '../src/models/Classroom.js';
import { Membership } from '../src/models/Membership.js';
import { Test } from '../src/models/Test.js';
import { User } from '../src/models/User.js';
import { generateAnswerKeyPdfBuffer } from '../src/services/answerKeyExport.js';
import { generateResultsPdfBuffer } from '../src/services/resultExport.js';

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
  { text: 'What is 2 + 2?', options: ['3', '4', '5', '6'], correctOptionIndex: 1 },
  { text: 'Capital of India?', options: ['Mumbai', 'Delhi', 'Chennai', 'Kolkata'], correctOptionIndex: 1 },
  { text: 'Water chemical formula?', options: ['H2O', 'CO2', 'O2', 'NaCl'], correctOptionIndex: 0 },
];

describe('Feature 3: Results PDF & Excel Export', () => {
  let server;
  let baseUrl;
  const createdUserIds = [];
  const createdClassroomIds = [];
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  let teacherCookie = '';
  let otherTeacherCookie = '';
  const students = {};
  let classroomId = '';
  let testId = '';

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

    teacherCookie = (await registerUser('Teacher Export', `ta_exp_${suffix}@test.local`, 'teacher')).cookie;
    otherTeacherCookie = (await registerUser('Other Export', `tb_exp_${suffix}@test.local`, 'teacher')).cookie;

    for (const key of ['aarav', 'bhavna', 'chirag']) {
      const name = key.charAt(0).toUpperCase() + key.slice(1);
      students[key] = await registerUser(name, `${key}_exp_${suffix}@test.local`, 'student');
    }

    const clsRes = await fetch(`${baseUrl}/api/teacher/classrooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherCookie },
      body: JSON.stringify({ name: 'Science Batch 1', subject: 'General Science' }),
    });
    assert.equal(clsRes.status, 201);
    const clsBody = await clsRes.json();
    classroomId = clsBody.classroom.id;
    createdClassroomIds.push(classroomId);

    for (const key of ['aarav', 'bhavna', 'chirag']) {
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

    const draftRes = await fetch(`${baseUrl}/api/teacher/classrooms/${classroomId}/tests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherCookie },
      body: JSON.stringify({
        title: 'Unit 1 Assessment',
        subject: 'General Science',
        durationMinutes: 20,
        questions: sampleQuestions,
      }),
    });
    testId = (await draftRes.json()).test.id;

    const pubRes = await fetch(`${baseUrl}/api/teacher/tests/${testId}/publish`, {
      method: 'POST',
      headers: { Cookie: teacherCookie },
    });
    const questions = (await pubRes.json()).test.questions;

    const submitScore = async (cookie, correctCount) => {
      const startRes = await fetch(`${baseUrl}/api/student/tests/${testId}/attempts/start`, {
        method: 'POST',
        headers: { Cookie: cookie },
      });
      const attemptId = (await startRes.json()).attempt.id;

      for (let i = 0; i < questions.length; i += 1) {
        const chosen =
          i < correctCount
            ? sampleQuestions[i].correctOptionIndex
            : (sampleQuestions[i].correctOptionIndex + 1) % 4;
        await fetch(`${baseUrl}/api/student/attempts/${attemptId}/answers`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({ questionId: questions[i].id, selectedOptionIndex: chosen }),
        });
      }
      await fetch(`${baseUrl}/api/student/attempts/${attemptId}/submit`, {
        method: 'POST',
        headers: { Cookie: cookie },
      });
    };

    // Aarav = 3/3 (Rank 1), Bhavna = 3/3 (Rank 1), Chirag = 1/3 (Rank 3)
    await submitScore(students.aarav.cookie, 3);
    await submitScore(students.bhavna.cookie, 3);
    await submitScore(students.chirag.cookie, 1);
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

  it('denies export endpoints to students and unauthorized teachers', async () => {
    for (const path of [`/export/pdf`, `/export/xlsx`, `/export/answer-key`]) {
      const stRes = await fetch(`${baseUrl}/api/teacher/tests/${testId}${path}`, {
        headers: { Cookie: students.aarav.cookie },
      });
      assert.equal(stRes.status, 403);

      const otherRes = await fetch(`${baseUrl}/api/teacher/tests/${testId}${path}`, {
        headers: { Cookie: otherTeacherCookie },
      });
      assert.equal(otherRes.status, 403);
    }
  });

  it('streams a valid results PDF report with metadata and paginated rows', async () => {
    const res = await fetch(`${baseUrl}/api/teacher/tests/${testId}/export/pdf`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('content-type').includes('application/pdf'));
    assert.ok(res.headers.get('content-disposition').includes('unit-1-assessment-results.pdf'));

    const arrayBuffer = await res.arrayBuffer();
    const pdfBuf = Buffer.from(arrayBuffer);
    assert.ok(pdfBuf.subarray(0, 5).toString('utf8') === '%PDF-');
    assert.ok(pdfBuf.length > 1000);

    // Verify multi-page pagination directly with 50 rows
    const manyRows = Array.from({ length: 50 }, (_, idx) => ({
      rank: idx + 1,
      studentName: `Student ${idx + 1}`,
      score: Math.max(0, 3 - (idx % 4)),
      totalMarks: 3,
      percentage: 100,
      correctCount: 3,
      incorrectCount: 0,
      timeTakenSeconds: 120 + idx,
    }));
    const multiPagePdf = await generateResultsPdfBuffer({
      test: { title: 'Long List Test', subject: 'Physics', questions: sampleQuestions },
      classroom: { name: 'Batch X', subject: 'Physics' },
      rankingData: {
        rankingStatus: 'final',
        leaderboard: manyRows,
        summary: { submittedCount: 50, averageScore: 2.1, averagePercentage: 70 },
      },
    });
    assert.ok(multiPagePdf.subarray(0, 5).toString('utf8') === '%PDF-');
    assert.ok(multiPagePdf.toString('latin1').includes('/Count 2') || multiPagePdf.length > pdfBuf.length);
  });

  it('streams a genuine formatted .xlsx workbook matching competition rankings and numeric cells', async () => {
    const res = await fetch(`${baseUrl}/api/teacher/tests/${testId}/export/xlsx`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(res.status, 200);
    assert.ok(
      res.headers
        .get('content-type')
        .includes('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    );
    assert.ok(res.headers.get('content-disposition').includes('unit-1-assessment-results.xlsx'));

    const xlsxBuf = Buffer.from(await res.arrayBuffer());
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(xlsxBuf);

    const sheet = workbook.getWorksheet('Rank-wise Results');
    assert.ok(sheet);
    assert.deepEqual(sheet.getRow(1).values.slice(1), [
      'Rank',
      'Student Name',
      'Obtained Marks',
      'Total Marks',
      'Percentage',
      'Correct Answers',
      'Incorrect Answers',
      'Time Taken',
    ]);

    // Rows 2, 3, 4 correspond to Aarav (1), Bhavna (1), Chirag (3)
    const r2 = sheet.getRow(2);
    const r3 = sheet.getRow(3);
    const r4 = sheet.getRow(4);

    assert.equal(typeof r2.getCell(1).value, 'number');
    assert.equal(r2.getCell(1).value, 1);
    assert.equal(r3.getCell(1).value, 1);
    assert.equal(r4.getCell(1).value, 3);

    assert.equal(typeof r2.getCell(3).value, 'number');
    assert.equal(r2.getCell(3).value, 3);
    assert.equal(r4.getCell(3).value, 1);
    assert.equal(r4.getCell(6).value, 1); // Correct Answers
    assert.equal(r4.getCell(7).value, 2); // Incorrect Answers

    const metaSheet = workbook.getWorksheet('Report Summary');
    assert.ok(metaSheet);
  });

  it('streams Answer Key PDF for published tests only and supports explanations and multi-page layout', async () => {
    // Draft test answer key is rejected (must correspond to published version)
    const draftRes = await fetch(`${baseUrl}/api/teacher/classrooms/${classroomId}/tests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherCookie },
      body: JSON.stringify({
        title: 'Unpublished Draft',
        durationMinutes: 10,
        questions: sampleQuestions,
      }),
    });
    const draftId = (await draftRes.json()).test.id;

    const draftKeyRes = await fetch(`${baseUrl}/api/teacher/tests/${draftId}/export/answer-key`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(draftKeyRes.status, 409);

    // Published test streams valid Answer Key PDF
    const res = await fetch(`${baseUrl}/api/teacher/tests/${testId}/export/answer-key`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('content-type').includes('application/pdf'));
    assert.ok(res.headers.get('content-disposition').includes('unit-1-assessment-answer-key.pdf'));

    const keyBuf = Buffer.from(await res.arrayBuffer());
    assert.ok(keyBuf.subarray(0, 5).toString('utf8') === '%PDF-');
    assert.ok(keyBuf.length > 1000);

    // Verify multi-page Answer Key with optional explanations
    const manyQuestions = Array.from({ length: 18 }, (_, i) => ({
      text: `Sample Question ${i + 1}: Explain standard property #${i + 1}?`,
      options: ['Option Alpha', 'Option Beta', 'Option Gamma', 'Option Delta'],
      correctOptionIndex: i % 4,
      explanation: i % 2 === 0 ? `Option ${['A', 'B', 'C', 'D'][i % 4]} is derived directly.` : '',
    }));

    const multiPageKey = await generateAnswerKeyPdfBuffer({
      test: {
        title: 'Comprehensive Exam',
        subject: 'General Science',
        durationMinutes: 45,
        status: 'closed',
        questions: manyQuestions,
      },
      classroom: { name: 'Science Batch 1', subject: 'General Science' },
    });
    assert.ok(multiPageKey.subarray(0, 5).toString('utf8') === '%PDF-');
    assert.ok(multiPageKey.length > keyBuf.length);
  });
});
