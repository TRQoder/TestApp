import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { createRateLimiter } from '../src/middleware/rateLimit.js';
import { Classroom } from '../src/models/Classroom.js';
import { Membership } from '../src/models/Membership.js';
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

describe('Phase 3: Classroom Management & Student Approval', () => {
  let server;
  let baseUrl;
  const createdUserIds = [];
  const createdClassroomIds = [];
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  let teacherACookie = '';
  let teacherBCookie = '';
  let studentCookie = '';
  let studentId = '';
  let classroomA = null;
  let membershipId = '';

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

    const tA = await registerUser('Teacher A', `ta_${suffix}@test.local`, 'teacher');
    const tB = await registerUser('Teacher B', `tb_${suffix}@test.local`, 'teacher');
    const st = await registerUser('Student One', `st_${suffix}@test.local`, 'student');

    teacherACookie = tA.cookie;
    teacherBCookie = tB.cookie;
    studentCookie = st.cookie;
    studentId = st.user.id;
  });

  after(async () => {
    if (createdClassroomIds.length > 0) {
      await Membership.deleteMany({ classroom: { $in: createdClassroomIds } });
      await Classroom.deleteMany({ _id: { $in: createdClassroomIds } });
    }
    if (createdUserIds.length > 0) {
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }
    await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
  });

  it('enforces role checks on classroom endpoints', async () => {
    const studentCreateRes = await fetch(`${baseUrl}/api/teacher/classrooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ name: 'Unauthorized Class' }),
    });
    assert.equal(studentCreateRes.status, 403);

    const teacherJoinRes = await fetch(`${baseUrl}/api/student/classrooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ joinCode: 'ABC-123-456' }),
    });
    assert.equal(teacherJoinRes.status, 403);
  });

  it('creates classroom with unique join code for teacher', async () => {
    const res = await fetch(`${baseUrl}/api/teacher/classrooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ name: 'Class 10A — Physics' }),
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    classroomA = body.classroom;
    createdClassroomIds.push(classroomA.id);

    assert.equal(classroomA.name, 'Class 10A — Physics');
    assert.match(classroomA.joinCode, /^[A-Z0-9-]+$/);

    const listRes = await fetch(`${baseUrl}/api/teacher/classrooms`, {
      headers: { Cookie: teacherACookie },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.classrooms.length, 1);
    assert.equal(listBody.metrics.totalClassrooms, 1);
  });

  it('rejects invalid join codes without creating memberships', async () => {
    const res = await fetch(`${baseUrl}/api/student/classrooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ joinCode: 'NO-SUCH-CODE' }),
    });
    assert.equal(res.status, 404);
    const count = await Membership.countDocuments({ student: studentId });
    assert.equal(count, 0);
  });

  it('handles case-insensitive join request, deduplicates pending requests, and denies unapproved classroom access', async () => {
    const joinRes = await fetch(`${baseUrl}/api/student/classrooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ joinCode: ` ${classroomA.joinCode.toLowerCase()} ` }),
    });
    assert.equal(joinRes.status, 201);
    const joinBody = await joinRes.json();
    assert.equal(joinBody.membership.status, 'pending');
    membershipId = joinBody.membership.id;

    const dupRes = await fetch(`${baseUrl}/api/student/classrooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ joinCode: classroomA.joinCode }),
    });
    assert.equal(dupRes.status, 409);
    const count = await Membership.countDocuments({ classroom: classroomA.id, student: studentId });
    assert.equal(count, 1);

    // Pending student cannot access classroom detail
    const accessRes = await fetch(`${baseUrl}/api/student/classrooms/${classroomA.id}`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(accessRes.status, 403);
  });

  it('prevents other teachers from accessing classroom or reviewing join requests', async () => {
    const otherDetail = await fetch(`${baseUrl}/api/teacher/classrooms/${classroomA.id}`, {
      headers: { Cookie: teacherBCookie },
    });
    assert.equal(otherDetail.status, 403);

    const otherRequests = await fetch(
      `${baseUrl}/api/teacher/classrooms/${classroomA.id}/requests`,
      { headers: { Cookie: teacherBCookie } }
    );
    assert.equal(otherRequests.status, 403);

    const otherApprove = await fetch(
      `${baseUrl}/api/teacher/classrooms/${classroomA.id}/requests/${membershipId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: teacherBCookie },
        body: JSON.stringify({ status: 'approved' }),
      }
    );
    assert.equal(otherApprove.status, 403);
  });

  it('allows teacher to reject, lets rejected student re-request without duplicates, and grants access once approved', async () => {
    // Reject first
    const rejectRes = await fetch(
      `${baseUrl}/api/teacher/classrooms/${classroomA.id}/requests/${membershipId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
        body: JSON.stringify({ status: 'rejected' }),
      }
    );
    assert.equal(rejectRes.status, 200);
    assert.equal((await rejectRes.json()).request.status, 'rejected');

    // Rejected student still denied access
    const deniedRes = await fetch(`${baseUrl}/api/student/classrooms/${classroomA.id}`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(deniedRes.status, 403);

    // Rejected student can request again without creating duplicate Membership
    const rejoinRes = await fetch(`${baseUrl}/api/student/classrooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
      body: JSON.stringify({ joinCode: classroomA.joinCode }),
    });
    assert.equal(rejoinRes.status, 200);
    assert.equal((await rejoinRes.json()).membership.status, 'pending');
    const countAfterRejoin = await Membership.countDocuments({
      classroom: classroomA.id,
      student: studentId,
    });
    assert.equal(countAfterRejoin, 1);

    // Teacher lists pending requests and approves
    const listReqRes = await fetch(
      `${baseUrl}/api/teacher/classrooms/${classroomA.id}/requests`,
      { headers: { Cookie: teacherACookie } }
    );
    assert.equal(listReqRes.status, 200);
    const listReqBody = await listReqRes.json();
    assert.equal(listReqBody.requests.length, 1);

    const approveRes = await fetch(
      `${baseUrl}/api/teacher/classrooms/${classroomA.id}/requests/${membershipId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
        body: JSON.stringify({ status: 'approved' }),
      }
    );
    assert.equal(approveRes.status, 200);
    assert.equal((await approveRes.json()).request.status, 'approved');

    // Approved student now sees classroom and can access classroom detail
    const studentListRes = await fetch(`${baseUrl}/api/student/classrooms`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(studentListRes.status, 200);
    const studentListBody = await studentListRes.json();
    assert.equal(studentListBody.approvedClassrooms.length, 1);
    assert.equal(studentListBody.approvedClassrooms[0].id, classroomA.id);

    const detailRes = await fetch(`${baseUrl}/api/student/classrooms/${classroomA.id}`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(detailRes.status, 200);
    assert.equal((await detailRes.json()).classroom.id, classroomA.id);

    // Teacher sees 1 approved student
    const teacherDetailRes = await fetch(`${baseUrl}/api/teacher/classrooms/${classroomA.id}`, {
      headers: { Cookie: teacherACookie },
    });
    assert.equal(teacherDetailRes.status, 200);
    const teacherDetailBody = await teacherDetailRes.json();
    assert.equal(teacherDetailBody.approvedStudents.length, 1);
    assert.equal(teacherDetailBody.approvedStudents[0].id, studentId);
  });

  it('rate-limits join classroom endpoint when limit is exceeded', async () => {
    const strictJoinLimiter = createRateLimiter({ windowMs: 60_000, max: 2 });
    const limitedApp = createApp({ joinLimiter: strictJoinLimiter });
    const { server: limitedServer, baseUrl: limitedUrl } = await startServer(limitedApp);

    try {
      const r1 = await fetch(`${limitedUrl}/api/student/classrooms/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({ joinCode: 'INVALID' }),
      });
      assert.equal(r1.status, 404);

      const r2 = await fetch(`${limitedUrl}/api/student/classrooms/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({ joinCode: 'INVALID' }),
      });
      assert.equal(r2.status, 404);

      const r3 = await fetch(`${limitedUrl}/api/student/classrooms/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: studentCookie },
        body: JSON.stringify({ joinCode: 'INVALID' }),
      });
      assert.equal(r3.status, 429);
    } finally {
      await new Promise((resolve) => limitedServer.close(resolve));
    }
  });
});
