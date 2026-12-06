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
import { deletePdfFile, getPdfFileInfo } from '../src/services/pdfStorage.js';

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

const samplePdfBuffer = Buffer.from(
  `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >> endobj
4 0 obj << /Length 44 >> stream
BT /F1 12 Tf 72 720 Td (Delete Test PDF) Tj ET
endstream endobj
trailer << /Root 1 0 R >>
%%EOF`,
  'latin1'
);

describe('Profile Edit, Classroom Edit/Delete, Student Removal & Test Deletion', () => {
  let server;
  let baseUrl;
  const createdUserIds = [];
  const createdClassroomIds = [];
  const createdPdfFileIds = [];
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  let teacherACookie = '';
  let teacherBCookie = '';
  let student1Cookie = '';
  let student1Id = '';
  let student2Cookie = '';
  let student2Id = '';
  let classroomId = '';
  let joinCode = '';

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

    const tA = await registerUser('Teacher A', `ta_ed_${suffix}@test.local`, 'teacher');
    const tB = await registerUser('Teacher B', `tb_ed_${suffix}@test.local`, 'teacher');
    const st1 = await registerUser('Student One', `st1_ed_${suffix}@test.local`, 'student');
    const st2 = await registerUser('Student Two', `st2_ed_${suffix}@test.local`, 'student');

    teacherACookie = tA.cookie;
    teacherBCookie = tB.cookie;
    student1Cookie = st1.cookie;
    student1Id = st1.user.id;
    student2Cookie = st2.cookie;
    student2Id = st2.user.id;

    const clsRes = await fetch(`${baseUrl}/api/teacher/classrooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ name: 'Original Class', subject: 'Science' }),
    });
    assert.equal(clsRes.status, 201);
    const clsBody = await clsRes.json();
    classroomId = clsBody.classroom.id;
    joinCode = clsBody.classroom.joinCode;
    createdClassroomIds.push(classroomId);

    // Student 1 joins and gets approved; Student 2 stays pending
    const join1 = await fetch(`${baseUrl}/api/student/classrooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: student1Cookie },
      body: JSON.stringify({ joinCode }),
    });
    const join1Body = await join1.json();

    await fetch(`${baseUrl}/api/student/classrooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: student2Cookie },
      body: JSON.stringify({ joinCode }),
    });

    const appRes = await fetch(
      `${baseUrl}/api/teacher/classrooms/${classroomId}/requests/${join1Body.membership.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
        body: JSON.stringify({ status: 'approved' }),
      }
    );
    assert.equal(appRes.status, 200);
  });

  after(async () => {
    for (const fileId of createdPdfFileIds) {
      await deletePdfFile(fileId).catch(() => {});
    }
    if (createdClassroomIds.length > 0) {
      const tests = await Test.find({ classroom: { $in: createdClassroomIds } }).select('pdf');
      for (const t of tests) {
        if (t.pdf?.fileId) await deletePdfFile(t.pdf.fileId).catch(() => {});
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

  it('allows authenticated users to update profile name, email, and password safely', async () => {
    // Rejects duplicate email
    const dupRes = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: student1Cookie },
      body: JSON.stringify({ email: `st2_ed_${suffix}@test.local` }),
    });
    assert.equal(dupRes.status, 409);

    // Rejects wrong currentPassword
    const wrongPassRes = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: student1Cookie },
      body: JSON.stringify({
        currentPassword: 'WrongPassword!',
        newPassword: 'NewPassword123!',
      }),
    });
    assert.equal(wrongPassRes.status, 401);

    // Updates name, email, and password
    const newEmail = `st1_updated_${suffix}@test.local`;
    const okRes = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: student1Cookie },
      body: JSON.stringify({
        name: 'Student One Updated',
        email: newEmail,
        currentPassword: 'Password123!',
        newPassword: 'NewPassword123!',
      }),
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.user.name, 'Student One Updated');
    assert.equal(okBody.user.email, newEmail);

    // Login works with new email & password
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: newEmail, password: 'NewPassword123!' }),
    });
    assert.equal(loginRes.status, 200);
    student1Cookie = extractCookie(loginRes);
  });

  it('allows teacher to edit classroom details and remove approved students while isolating ownership', async () => {
    const otherEdit = await fetch(`${baseUrl}/api/teacher/classrooms/${classroomId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: teacherBCookie },
      body: JSON.stringify({ name: 'Hijacked' }),
    });
    assert.equal(otherEdit.status, 403);

    const editRes = await fetch(`${baseUrl}/api/teacher/classrooms/${classroomId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ name: 'Updated Class 10A', subject: 'Physics' }),
    });
    assert.equal(editRes.status, 200);
    const editBody = await editRes.json();
    assert.equal(editBody.classroom.name, 'Updated Class 10A');
    assert.equal(editBody.classroom.subject, 'Physics');

    // Non-owner cannot remove student
    const otherRemove = await fetch(
      `${baseUrl}/api/teacher/classrooms/${classroomId}/students/${student1Id}`,
      {
        method: 'DELETE',
        headers: { Cookie: teacherBCookie },
      }
    );
    assert.equal(otherRemove.status, 403);

    // Owner removes approved student 1
    const removeRes = await fetch(
      `${baseUrl}/api/teacher/classrooms/${classroomId}/students/${student1Id}`,
      {
        method: 'DELETE',
        headers: { Cookie: teacherACookie },
      }
    );
    assert.equal(removeRes.status, 200);

    // Removed student is blocked from classroom access and absent from approved list
    const studentDetailRes = await fetch(`${baseUrl}/api/student/classrooms/${classroomId}`, {
      headers: { Cookie: student1Cookie },
    });
    assert.equal(studentDetailRes.status, 403);

    const teacherDetailRes = await fetch(`${baseUrl}/api/teacher/classrooms/${classroomId}`, {
      headers: { Cookie: teacherACookie },
    });
    const teacherDetailBody = await teacherDetailRes.json();
    assert.equal(teacherDetailBody.approvedStudents.some((s) => s.id === student1Id), false);
  });

  it('allows student to cancel pending request or leave an approved classroom', async () => {
    // Student 2 cancels pending request
    const cancelRes = await fetch(`${baseUrl}/api/student/classrooms/${classroomId}`, {
      method: 'DELETE',
      headers: { Cookie: student2Cookie },
    });
    assert.equal(cancelRes.status, 200);

    const reqsRes = await fetch(`${baseUrl}/api/teacher/classrooms/${classroomId}/requests`, {
      headers: { Cookie: teacherACookie },
    });
    const reqsBody = await reqsRes.json();
    assert.equal(reqsBody.requests.length, 0);

    // Student 2 re-joins, gets approved, then leaves classroom
    const rejoin = await fetch(`${baseUrl}/api/student/classrooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: student2Cookie },
      body: JSON.stringify({ joinCode }),
    });
    const rejoinBody = await rejoin.json();
    await fetch(
      `${baseUrl}/api/teacher/classrooms/${classroomId}/requests/${rejoinBody.membership.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
        body: JSON.stringify({ status: 'approved' }),
      }
    );

    const leaveRes = await fetch(`${baseUrl}/api/student/classrooms/${classroomId}`, {
      method: 'DELETE',
      headers: { Cookie: student2Cookie },
    });
    assert.equal(leaveRes.status, 200);

    const accessAfterLeave = await fetch(`${baseUrl}/api/student/classrooms/${classroomId}`, {
      headers: { Cookie: student2Cookie },
    });
    assert.equal(accessAfterLeave.status, 403);
  });

  it('allows teacher to delete draft and closed tests (including GridFS PDF cleanup) and cascade-delete classroom', async () => {
    // Create PDF draft, upload PDF, publish, verify 409 on active published delete, close, then delete cleanly
    const createRes = await fetch(`${baseUrl}/api/teacher/classrooms/${classroomId}/tests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({
        testType: 'PDF',
        title: 'Closed PDF Deletion Test',
        durationMinutes: 15,
        totalQuestions: 1,
        answerKey: [0],
      }),
    });
    assert.equal(createRes.status, 201);
    const pdfTestId = (await createRes.json()).test.id;

    const form = new FormData();
    form.append('pdf', new Blob([samplePdfBuffer], { type: 'application/pdf' }), 'del-test.pdf');
    const upRes = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/pdf`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
      body: form,
    });
    assert.equal(upRes.status, 200);
    const fileId = (await upRes.json()).test.pdf.fileId;
    createdPdfFileIds.push(fileId);

    const pubRes = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/publish`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
    });
    assert.equal(pubRes.status, 200);

    // Active published test returns 409
    const delPublished = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}`, {
      method: 'DELETE',
      headers: { Cookie: teacherACookie },
    });
    assert.equal(delPublished.status, 409);

    // Close then delete -> 200 and GridFS file removed
    const closeRes = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}/close`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
    });
    assert.equal(closeRes.status, 200);

    const delClosed = await fetch(`${baseUrl}/api/teacher/tests/${pdfTestId}`, {
      method: 'DELETE',
      headers: { Cookie: teacherACookie },
    });
    assert.equal(delClosed.status, 200);
    assert.equal(await getPdfFileInfo(fileId), null);

    // Create another classroom with a PDF test and delete the classroom -> cascades PDF + test
    const cls2Res = await fetch(`${baseUrl}/api/teacher/classrooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ name: 'Disposable Classroom', subject: 'Math' }),
    });
    const cls2Id = (await cls2Res.json()).classroom.id;
    createdClassroomIds.push(cls2Id);

    const draft2Res = await fetch(`${baseUrl}/api/teacher/classrooms/${cls2Id}/tests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({
        testType: 'PDF',
        title: 'Cascade PDF',
        durationMinutes: 10,
        totalQuestions: 1,
        answerKey: [1],
      }),
    });
    const draft2Id = (await draft2Res.json()).test.id;
    const form2 = new FormData();
    form2.append('pdf', new Blob([samplePdfBuffer], { type: 'application/pdf' }), 'cascade.pdf');
    const up2Res = await fetch(`${baseUrl}/api/teacher/tests/${draft2Id}/pdf`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
      body: form2,
    });
    const fileId2 = (await up2Res.json()).test.pdf.fileId;
    createdPdfFileIds.push(fileId2);

    const otherDelCls = await fetch(`${baseUrl}/api/teacher/classrooms/${cls2Id}`, {
      method: 'DELETE',
      headers: { Cookie: teacherBCookie },
    });
    assert.equal(otherDelCls.status, 403);

    const delClsRes = await fetch(`${baseUrl}/api/teacher/classrooms/${cls2Id}`, {
      method: 'DELETE',
      headers: { Cookie: teacherACookie },
    });
    assert.equal(delClsRes.status, 200);
    assert.equal(await Test.findById(draft2Id), null);
    assert.equal(await Classroom.findById(cls2Id), null);
    assert.equal(await getPdfFileInfo(fileId2), null);
    assert.ok(student2Id);
  });
});
