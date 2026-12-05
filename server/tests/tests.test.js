import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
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

describe('Phase 4: MCQ Test Creation & Publishing', () => {
  let server;
  let baseUrl;
  const createdUserIds = [];
  const createdClassroomIds = [];
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  let teacherACookie = '';
  let teacherBCookie = '';
  let approvedStudentCookie = '';
  let pendingStudentCookie = '';
  let classroomId = '';
  let draftTestId = '';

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

    const tA = await registerUser('Teacher A', `ta_p4_${suffix}@test.local`, 'teacher');
    const tB = await registerUser('Teacher B', `tb_p4_${suffix}@test.local`, 'teacher');
    const st1 = await registerUser('Approved Student', `st1_p4_${suffix}@test.local`, 'student');
    const st2 = await registerUser('Pending Student', `st2_p4_${suffix}@test.local`, 'student');

    teacherACookie = tA.cookie;
    teacherBCookie = tB.cookie;
    approvedStudentCookie = st1.cookie;
    pendingStudentCookie = st2.cookie;

    const clsRes = await fetch(`${baseUrl}/api/teacher/classrooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ name: 'Class 10A — Physics' }),
    });
    assert.equal(clsRes.status, 201);
    const clsBody = await clsRes.json();
    classroomId = clsBody.classroom.id;
    createdClassroomIds.push(classroomId);

    const joinRes1 = await fetch(`${baseUrl}/api/student/classrooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: approvedStudentCookie },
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

  it('rejects invalid duration and prevents publishing empty or incomplete tests', async () => {
    const badDuration = await fetch(`${baseUrl}/api/teacher/classrooms/${classroomId}/tests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({
        title: 'Invalid Duration Test',
        durationMinutes: 0,
        questions: [],
      }),
    });
    assert.equal(badDuration.status, 400);

    const emptyDraftRes = await fetch(`${baseUrl}/api/teacher/classrooms/${classroomId}/tests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({
        title: 'Work, Energy & Power',
        durationMinutes: 20,
        questions: [],
      }),
    });
    assert.equal(emptyDraftRes.status, 201);
    const emptyDraft = (await emptyDraftRes.json()).test;
    draftTestId = emptyDraft.id;

    // Cannot publish with 0 questions
    const pubEmptyRes = await fetch(`${baseUrl}/api/teacher/tests/${draftTestId}/publish`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
    });
    assert.equal(pubEmptyRes.status, 400);

    // Update draft with incomplete option
    const incompleteUpdateRes = await fetch(`${baseUrl}/api/teacher/tests/${draftTestId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({
        title: 'Work, Energy & Power',
        durationMinutes: 20,
        questions: [
          {
            text: 'What is the SI unit of work?',
            options: ['Newton', 'Joule', 'Watt', ''],
            correctOptionIndex: 1,
          },
        ],
      }),
    });
    assert.equal(incompleteUpdateRes.status, 200);

    // Cannot publish with blank option
    const pubIncompleteRes = await fetch(`${baseUrl}/api/teacher/tests/${draftTestId}/publish`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
    });
    assert.equal(pubIncompleteRes.status, 400);
  });

  it('hides draft tests from students and isolates teacher ownership', async () => {
    const studentInstrDraft = await fetch(`${baseUrl}/api/student/tests/${draftTestId}`, {
      headers: { Cookie: approvedStudentCookie },
    });
    assert.equal(studentInstrDraft.status, 404);

    const otherTeacherRead = await fetch(`${baseUrl}/api/teacher/tests/${draftTestId}`, {
      headers: { Cookie: teacherBCookie },
    });
    assert.equal(otherTeacherRead.status, 403);

    const otherTeacherEdit = await fetch(`${baseUrl}/api/teacher/tests/${draftTestId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: teacherBCookie },
      body: JSON.stringify({ title: 'Tampered', durationMinutes: 10 }),
    });
    assert.equal(otherTeacherEdit.status, 403);
  });

  it('publishes valid test, enforces immutability, denies unapproved students, and never leaks answers', async () => {
    const validUpdateRes = await fetch(`${baseUrl}/api/teacher/tests/${draftTestId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({
        title: 'Work, Energy & Power',
        durationMinutes: 25,
        questions: [
          {
            text: 'What is the SI unit of mechanical work?',
            options: ['Newton', 'Joule', 'Watt', 'Pascal'],
            correctOptionIndex: 1,
          },
          {
            text: 'If velocity doubles, kinetic energy becomes:',
            options: ['Half', 'Double', 'Four times', 'Unchanged'],
            correctOptionIndex: 2,
          },
        ],
      }),
    });
    assert.equal(validUpdateRes.status, 200);

    const publishRes = await fetch(`${baseUrl}/api/teacher/tests/${draftTestId}/publish`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
    });
    assert.equal(publishRes.status, 200);
    const published = (await publishRes.json()).test;
    assert.equal(published.status, 'published');

    // Published test cannot be edited or deleted
    const editPublishedRes = await fetch(`${baseUrl}/api/teacher/tests/${draftTestId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ title: 'Changed Title', durationMinutes: 10 }),
    });
    assert.equal(editPublishedRes.status, 409);

    const deletePublishedRes = await fetch(`${baseUrl}/api/teacher/tests/${draftTestId}`, {
      method: 'DELETE',
      headers: { Cookie: teacherACookie },
    });
    assert.equal(deletePublishedRes.status, 409);

    // Pending student denied
    const pendingInstr = await fetch(`${baseUrl}/api/student/tests/${draftTestId}`, {
      headers: { Cookie: pendingStudentCookie },
    });
    assert.equal(pendingInstr.status, 403);

    // Approved student sees test in dashboard & instructions WITHOUT answer keys
    const dashRes = await fetch(`${baseUrl}/api/student/classrooms`, {
      headers: { Cookie: approvedStudentCookie },
    });
    assert.equal(dashRes.status, 200);
    const dashBody = await dashRes.json();
    assert.equal(dashBody.availableTests.length, 1);
    assert.equal(dashBody.availableTests[0].questions, undefined);
    assert.equal(JSON.stringify(dashBody).includes('correctOptionIndex'), false);

    const instrRes = await fetch(`${baseUrl}/api/student/tests/${draftTestId}`, {
      headers: { Cookie: approvedStudentCookie },
    });
    assert.equal(instrRes.status, 200);
    const instrBody = await instrRes.json();
    assert.equal(instrBody.test.title, 'Work, Energy & Power');
    assert.equal(instrBody.test.durationMinutes, 25);
    assert.equal(instrBody.test.questionCount, 2);
    assert.equal(instrBody.test.questions, undefined);
    assert.equal(JSON.stringify(instrBody).includes('correctOptionIndex'), false);
  });

  it('closes published test and blocks re-publishing', async () => {
    const closeRes = await fetch(`${baseUrl}/api/teacher/tests/${draftTestId}/close`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
    });
    assert.equal(closeRes.status, 200);
    assert.equal((await closeRes.json()).test.status, 'closed');

    const republishRes = await fetch(`${baseUrl}/api/teacher/tests/${draftTestId}/publish`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
    });
    assert.equal(republishRes.status, 409);
  });
});
