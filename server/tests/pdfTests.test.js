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
import { deletePdfFile } from '../src/services/pdfStorage.js';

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

const makeSamplePdfBuffer = (label = 'Sample Question Paper') =>
  Buffer.from(
    `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>
endobj
4 0 obj
<< /Length 44 >>
stream
BT /F1 12 Tf 72 720 Td (${label}) Tj ET
endstream
endobj
trailer
<< /Root 1 0 R >>
%%EOF`,
    'latin1'
  );

describe('PDF-Based Test Creation, Storage, Attempt, Timer, Review & Exports', () => {
  let server;
  let baseUrl;
  const createdUserIds = [];
  const createdClassroomIds = [];
  const createdPdfFileIds = [];
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  let teacherACookie = '';
  let teacherBCookie = '';
  let st1Cookie = '';
  let st2Cookie = '';
  let pendingCookie = '';
  let st1Id = '';
  let classroomId = '';
  let pdfTestId = '';
  let legacyManualTestId = '';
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

    const tA = await registerUser('Teacher PDF A', `ta_pdf_${suffix}@test.local`, 'teacher');
    const tB = await registerUser('Teacher PDF B', `tb_pdf_${suffix}@test.local`, 'teacher');
    const s1 = await registerUser('Student PDF 1', `s1_pdf_${suffix}@test.local`, 'student');
    const s2 = await registerUser('Student PDF 2', `s2_pdf_${suffix}@test.local`, 'student');
    const sp = await registerUser('Pending PDF', `sp_pdf_${suffix}@test.local`, 'student');

    teacherACookie = tA.cookie;
    teacherBCookie = tB.cookie;
    st1Cookie = s1.cookie;
    st2Cookie = s2.cookie;
    pendingCookie = sp.cookie;
    st1Id = s1.user.id;

    const clsRes = await fetch(`${baseUrl}/api/teacher/classrooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ name: 'Class 12 — Physics', subject: 'Physics' }),
    });
    assert.equal(clsRes.status, 201);
    const cls = (await clsRes.json()).classroom;
    classroomId = cls.id;
    createdClassroomIds.push(classroomId);

    const joinAndApprove = async (cookie, approve) => {
      const jRes = await fetch(`${baseUrl}/api/student/classrooms/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ joinCode: cls.joinCode }),
      });
      const memId = (await jRes.json()).membership.id;
      if (approve) {
        await fetch(`${baseUrl}/api/teacher/classrooms/${classroomId}/requests/${memId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
          body: JSON.stringify({ status: 'approved' }),
        });
      }
    };

    await joinAndApprove(st1Cookie, true);
    await joinAndApprove(st2Cookie, true);
    await joinAndApprove(pendingCookie, false);

    // Create a legacy manual test doc without explicit testType to verify backward compatibility
    const legacyDoc = await Test.create({
      classroom: classroomId,
      teacher: tA.user.id,
      title: 'Legacy Manual Test',
      durationMinutes: 15,
      status: 'published',
      publishedAt: new Date(),
      questions: [
        { text: '1+1?', options: ['1', '2', '3', '4'], correctOptionIndex: 1 },
      ],
    });
    legacyManualTestId = legacyDoc._id.toString();
  });

  after(async () => {
    for (const fileId of createdPdfFileIds) {
      await deletePdfFile(fileId).catch(() => {});
    }
    if (createdClassroomIds.length > 0) {
      const tests = await Test.find({ classroom: { $in: createdClassroomIds } }).select('pdf');
      for (const t of tests) {
        if (t.pdf?.fileId) {
          await deletePdfFile(t.pdf.fileId).catch(() => {});
        }
      }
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

  it('preserves legacy manual tests without testType field', async () => {
    const res = await fetch(`${baseUrl}/api/student/tests/${legacyManualTestId}`, {
      headers: { Cookie: st1Cookie },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.test.testType, 'MANUAL');
    assert.equal(body.test.hasPdf, false);
  });

  it('allows incomplete answer keys in PDF drafts and enforces PDF + full key before scheduling/publishing', async () => {
    const draftRes = await fetch(`${baseUrl}/api/teacher/classrooms/${classroomId}/tests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({
        testType: 'PDF',
        title: 'Electrostatics PDF Mock',
        subject: 'Physics',
        durationMinutes: 30,
        answerReleasePolicy: 'manual',
        totalQuestions: 3,
        answerKey: [0, null, 2],
      }),
    });
    assert.equal(draftRes.status, 201);
    const draftBody = await draftRes.json();
    pdfTestId = draftBody.test.id;
    assert.equal(draftBody.test.testType, 'PDF');
    assert.equal(draftBody.test.questionCount, 3);
    assert.equal(draftBody.test.questions[1].correctOptionIndex, null);

    // Cannot publish or schedule without PDF
    const pubNoPdf = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/publish`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
    });
    assert.equal(pubNoPdf.status, 400);

    const schedNoPdf = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ scheduledPublishAt: new Date(Date.now() + 3600_000).toISOString() }),
    });
    assert.equal(schedNoPdf.status, 400);

    // Rejects spoofed non-PDF file upload
    const fakeForm = new FormData();
    fakeForm.append('pdf', new Blob(['Not a real PDF file at all'], { type: 'application/pdf' }), 'fake.pdf');
    const fakeUpload = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/pdf`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
      body: fakeForm,
    });
    assert.equal(fakeUpload.status, 400);

    // Upload valid PDF v1
    const pdfForm1 = new FormData();
    pdfForm1.append('pdf', new Blob([makeSamplePdfBuffer('Paper V1')], { type: 'application/pdf' }), 'paper-v1.pdf');
    const upRes1 = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/pdf`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
      body: pdfForm1,
    });
    assert.equal(upRes1.status, 200);
    const upBody1 = await upRes1.json();
    assert.equal(upBody1.test.hasPdf, true);
    assert.equal(upBody1.test.pdf.originalName, 'paper-v1.pdf');
    const fileId1 = upBody1.test.pdf.fileId;
    createdPdfFileIds.push(fileId1);

    // Teacher can preview PDF; other teacher gets 403
    const teacherPreview = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/pdf`, {
      headers: { Cookie: teacherACookie },
    });
    assert.equal(teacherPreview.status, 200);
    assert.ok(teacherPreview.headers.get('content-type').includes('application/pdf'));

    const otherTeacherPreview = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/pdf`, {
      headers: { Cookie: teacherBCookie },
    });
    assert.equal(otherTeacherPreview.status, 403);

    // Replace PDF with v2
    const pdfForm2 = new FormData();
    pdfForm2.append('pdf', new Blob([makeSamplePdfBuffer('Paper V2')], { type: 'application/pdf' }), 'paper-v2.pdf');
    const upRes2 = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/pdf`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
      body: pdfForm2,
    });
    assert.equal(upRes2.status, 200);
    const upBody2 = await upRes2.json();
    assert.notEqual(upBody2.test.pdf.fileId, fileId1);
    createdPdfFileIds.push(upBody2.test.pdf.fileId);

    // Cannot publish while Q2 answer key is still null
    const pubIncomplete = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/publish`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
    });
    assert.equal(pubIncomplete.status, 400);

    // Remove and re-upload PDF works cleanly in draft
    const delPdfRes = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/pdf`, {
      method: 'DELETE',
      headers: { Cookie: teacherACookie },
    });
    assert.equal(delPdfRes.status, 200);
    assert.equal((await delPdfRes.json()).test.hasPdf, false);

    const pdfForm3 = new FormData();
    pdfForm3.append('pdf', new Blob([makeSamplePdfBuffer('Paper Final')], { type: 'application/pdf' }), 'final-paper.pdf');
    const upRes3 = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/pdf`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
      body: pdfForm3,
    });
    assert.equal(upRes3.status, 200);
    createdPdfFileIds.push((await upRes3.json()).test.pdf.fileId);

    // Complete answer key: Q1=A(0), Q2=B(1), Q3=C(2)
    const updateComplete = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({
        totalQuestions: 3,
        answerKey: [0, 1, 2],
      }),
    });
    assert.equal(updateComplete.status, 200);

    // Schedule then publish now
    const schedRes = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ scheduledPublishAt: new Date(Date.now() + 3600_000).toISOString() }),
    });
    assert.equal(schedRes.status, 200);
    assert.equal((await schedRes.json()).test.status, 'scheduled');

    const pubRes = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/publish`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
    });
    assert.equal(pubRes.status, 200);
    assert.equal((await pubRes.json()).test.status, 'published');

    // Published PDF test cannot have PDF replaced or removed
    const replaceAfterPub = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/pdf`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
      body: pdfForm3,
    });
    assert.equal(replaceAfterPub.status, 409);
  });

  it('supports student PDF attempt, clear answer, refresh recovery, expiry, duplicate submit, review policy, and exports', async () => {
    // Pending student denied
    const pendingStart = await fetch(`${baseUrl}/api/student/tests/${pdfTestId}/attempts/start`, {
      method: 'POST',
      headers: { Cookie: pendingCookie },
    });
    assert.equal(pendingStart.status, 403);

    // Student 1 starts attempt; answer key never exposed
    const start1 = await fetch(`${baseUrl}/api/student/tests/${pdfTestId}/attempts/start`, {
      method: 'POST',
      headers: { Cookie: st1Cookie },
    });
    assert.equal(start1.status, 201);
    const body1 = await start1.json();
    assert.equal(body1.test.testType, 'PDF');
    assert.equal(body1.test.hasPdf, true);
    assert.equal(body1.test.questions.length, 3);
    assert.equal(JSON.stringify(body1).includes('correctOptionIndex'), false);
    st1AttemptId = body1.attempt.id;

    // Student 1 can stream PDF; Student 2 cannot access Student 1's attempt PDF
    const st1Pdf = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/pdf`, {
      headers: { Cookie: st1Cookie },
    });
    assert.equal(st1Pdf.status, 200);
    const st1PdfBytes = Buffer.from(await st1Pdf.arrayBuffer());
    assert.equal(st1PdfBytes.subarray(0, 5).toString('utf8'), '%PDF-');

    const st2StealPdf = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/pdf`, {
      headers: { Cookie: st2Cookie },
    });
    assert.equal(st2StealPdf.status, 403);

    const qs = body1.test.questions;
    // Save Q1=0 (correct), Q2=3 (incorrect), Q3=2 (correct), then clear Q2
    await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: st1Cookie },
      body: JSON.stringify({ questionId: qs[0].id, selectedOptionIndex: 0 }),
    });
    await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: st1Cookie },
      body: JSON.stringify({ questionId: qs[1].id, selectedOptionIndex: 3 }),
    });
    await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: st1Cookie },
      body: JSON.stringify({ questionId: qs[2].id, selectedOptionIndex: 2 }),
    });
    const clearRes = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: st1Cookie },
      body: JSON.stringify({ questionId: qs[1].id, selectedOptionIndex: null }),
    });
    assert.equal(clearRes.status, 200);

    // Refresh recovery: Q1=0, Q2 absent (cleared), Q3=2
    const refreshRes = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}`, {
      headers: { Cookie: st1Cookie },
    });
    const refreshBody = await refreshRes.json();
    assert.equal(refreshBody.attempt.answers[qs[0].id], 0);
    assert.equal(refreshBody.attempt.answers[qs[1].id], undefined);
    assert.equal(refreshBody.attempt.answers[qs[2].id], 2);

    // Submit & duplicate submit idempotency (score = 2/3, 2 correct, 0 incorrect, 1 skipped)
    const sub1 = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/submit`, {
      method: 'POST',
      headers: { Cookie: st1Cookie },
    });
    assert.equal(sub1.status, 200);
    const subBody1 = await sub1.json();
    assert.equal(subBody1.attempt.score, 2);
    assert.equal(subBody1.attempt.correctCount, 2);
    assert.equal(subBody1.attempt.incorrectCount, 0);
    assert.equal(subBody1.attempt.skippedCount, 1);

    const sub2 = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/submit`, {
      method: 'POST',
      headers: { Cookie: st1Cookie },
    });
    assert.equal(sub2.status, 200);
    assert.equal((await sub2.json()).attempt.submittedAt, subBody1.attempt.submittedAt);

    // Manual release policy is locked initially -> review returns canReview: false & PDF endpoint returns 403
    const lockedRev = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/review`, {
      headers: { Cookie: st1Cookie },
    });
    assert.equal(lockedRev.status, 200);
    assert.equal((await lockedRev.json()).canReview, false);

    const lockedPdf = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/pdf`, {
      headers: { Cookie: st1Cookie },
    });
    assert.equal(lockedPdf.status, 403);

    // Teacher releases answers -> student review & PDF unlocked
    await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/release-policy`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ answerReleasePolicy: 'manual', answersReleased: true }),
    });

    const unlockedRev = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/review`, {
      headers: { Cookie: st1Cookie },
    });
    const revBody = await unlockedRev.json();
    assert.equal(revBody.canReview, true);
    assert.equal(revBody.test.testType, 'PDF');
    assert.equal(revBody.questions[0].status, 'correct');
    assert.equal(revBody.questions[1].status, 'skipped');
    assert.equal(revBody.questions[2].status, 'correct');

    const unlockedPdf = await fetch(`${baseUrl}/api/student/attempts/${st1AttemptId}/pdf`, {
      headers: { Cookie: st1Cookie },
    });
    assert.equal(unlockedPdf.status, 200);

    // Student 2 timer expiry reconciliation
    const start2 = await fetch(`${baseUrl}/api/student/tests/${pdfTestId}/attempts/start`, {
      method: 'POST',
      headers: { Cookie: st2Cookie },
    });
    st2AttemptId = (await start2.json()).attempt.id;
    await fetch(`${baseUrl}/api/student/attempts/${st2AttemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: st2Cookie },
      body: JSON.stringify({ questionId: qs[0].id, selectedOptionIndex: 0 }),
    });
    await Attempt.updateOne(
      { _id: st2AttemptId },
      { $set: { deadlineAt: new Date(Date.now() - 5000) } }
    );
    const st2Result = await fetch(`${baseUrl}/api/student/attempts/${st2AttemptId}/result`, {
      headers: { Cookie: st2Cookie },
    });
    assert.equal(st2Result.status, 200);
    const st2ResultBody = await st2Result.json();
    assert.equal(st2ResultBody.attempt.status, 'expired');
    assert.equal(st2ResultBody.attempt.score, 1);
    assert.equal(st2ResultBody.attempt.correctCount, 1);
    assert.equal(st2ResultBody.attempt.incorrectCount, 0);
    assert.equal(st2ResultBody.attempt.skippedCount, 2);
    assert.equal(st2ResultBody.ranking.rank, 2);

    // Teacher results, analytics & exports (PDF, Excel, Answer Key)
    const resultsRes = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/results`, {
      headers: { Cookie: teacherACookie },
    });
    assert.equal(resultsRes.status, 200);
    const resultsBody = await resultsRes.json();
    assert.equal(resultsBody.test.testType, 'PDF');
    assert.equal(resultsBody.summary.submittedCount, 2);
    assert.equal(resultsBody.leaderboard[0].rank, 1);

    const analyticsRes = await fetch(
      `${baseUrl}/api/teacher/classrooms/${classroomId}/students/${st1Id}/analytics`,
      { headers: { Cookie: teacherACookie } }
    );
    assert.equal(analyticsRes.status, 200);
    const analyticsBody = await analyticsRes.json();
    assert.equal(analyticsBody.metrics.completedTests, 1);

    const expPdf = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/export/pdf`, {
      headers: { Cookie: teacherACookie },
    });
    assert.equal(expPdf.status, 200);
    assert.equal(Buffer.from(await expPdf.arrayBuffer()).subarray(0, 5).toString('utf8'), '%PDF-');

    const expXlsx = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/export/xlsx`, {
      headers: { Cookie: teacherACookie },
    });
    assert.equal(expXlsx.status, 200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await expXlsx.arrayBuffer()));
    assert.equal(wb.getWorksheet('Rank-wise Results').getRow(2).getCell(3).value, 2);

    const expKey = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/export/answer-key`, {
      headers: { Cookie: teacherACookie },
    });
    assert.equal(expKey.status, 200);
    assert.equal(Buffer.from(await expKey.arrayBuffer()).subarray(0, 5).toString('utf8'), '%PDF-');
  });
});
