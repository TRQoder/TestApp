import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { io as ioc } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { Attempt } from '../src/models/Attempt.js';
import { Classroom } from '../src/models/Classroom.js';
import { Membership } from '../src/models/Membership.js';
import { Test } from '../src/models/Test.js';
import { User } from '../src/models/User.js';
import { closeRealtime, initRealtime } from '../src/services/realtime.js';

const extractCookie = (res) => {
  const setCookie = res.headers.getSetCookie?.() || [];
  return (
    setCookie
      .map((entry) => entry.split(';')[0])
      .find((pair) => pair.startsWith(`${env.cookieName}=`)) || ''
  );
};

const connectSocket = (baseUrl, cookie, authToken) =>
  new Promise((resolve, reject) => {
    const client = ioc(baseUrl, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      auth: authToken ? { token: authToken } : undefined,
      extraHeaders: cookie ? { Cookie: cookie } : undefined,
    });
    const timer = setTimeout(() => {
      client.disconnect();
      reject(new Error('Timed out connecting socket'));
    }, 5000);
    client.once('connect', () => {
      clearTimeout(timer);
      resolve(client);
    });
    client.once('connect_error', (err) => {
      clearTimeout(timer);
      client.disconnect();
      reject(err);
    });
  });

const emitAck = (socket, event, arg) =>
  new Promise((resolve) => {
    socket.emit(event, arg, (response) => resolve(response));
  });

const waitForEvent = (socket, event, timeoutMs = 4000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for socket event "${event}"`));
    }, timeoutMs);
    const handler = (payload) => {
      clearTimeout(timer);
      resolve(payload);
    };
    socket.once(event, handler);
  });

describe('Socket.IO Realtime Subscriptions, Authorizations & Lifecycle Events', () => {
  let server;
  let baseUrl;
  const openSockets = [];
  const createdUserIds = [];
  const createdClassroomIds = [];
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  let teacherACookie = '';
  let teacherBCookie = '';
  let student1Cookie = '';
  let student1Id = '';
  let classroomId = '';
  let joinCode = '';
  let testId = '';
  let questionId = '';

  let teacherASocket;
  let teacherBSocket;
  let student1Socket;

  before(async () => {
    await connectDB(env.mongoUri);
    const app = createApp();
    server = http.createServer(app);
    initRealtime(server);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;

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

    const tA = await registerUser('Teacher RT A', `ta_rt_${suffix}@test.local`, 'teacher');
    const tB = await registerUser('Teacher RT B', `tb_rt_${suffix}@test.local`, 'teacher');
    const st1 = await registerUser('Student RT 1', `st1_rt_${suffix}@test.local`, 'student');

    teacherACookie = tA.cookie;
    teacherBCookie = tB.cookie;
    student1Cookie = st1.cookie;
    student1Id = st1.user.id;

    const clsRes = await fetch(`${baseUrl}/api/teacher/classrooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ name: 'Realtime Physics', subject: 'Physics' }),
    });
    assert.equal(clsRes.status, 201);
    const clsBody = await clsRes.json();
    classroomId = clsBody.classroom.id;
    joinCode = clsBody.classroom.joinCode;
    createdClassroomIds.push(classroomId);
  });

  after(async () => {
    for (const sock of openSockets) {
      try {
        sock.disconnect();
      } catch {
        // Ignore
      }
    }
    await closeRealtime();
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

  it('rejects unauthenticated handshakes and authenticates valid cookie sessions', async () => {
    await assert.rejects(() => connectSocket(baseUrl, ''), /Authentication|session/i);

    teacherASocket = await connectSocket(baseUrl, teacherACookie);
    teacherBSocket = await connectSocket(baseUrl, teacherBCookie);
    student1Socket = await connectSocket(baseUrl, student1Cookie);
    openSockets.push(teacherASocket, teacherBSocket, student1Socket);

    assert.equal(teacherASocket.connected, true);
    assert.equal(teacherBSocket.connected, true);
    assert.equal(student1Socket.connected, true);
  });

  it('enforces room ACLs and streams join request & approval events in real time', async () => {
    // Non-owner teacher and unapproved student cannot subscribe to Classroom A
    const tBJoin = await emitAck(teacherBSocket, 'classroom:join', classroomId);
    assert.deepEqual(tBJoin, { ok: false, error: 'Forbidden' });

    const s1PreJoin = await emitAck(student1Socket, 'classroom:join', classroomId);
    assert.deepEqual(s1PreJoin, { ok: false, error: 'Forbidden' });

    const tAJoin = await emitAck(teacherASocket, 'classroom:join', classroomId);
    assert.deepEqual(tAJoin, { ok: true });

    // Student submits join request -> Teacher A receives classroom:request_created
    const reqEventPromise = waitForEvent(teacherASocket, 'classroom:request_created');
    const joinRes = await fetch(`${baseUrl}/api/student/classrooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: student1Cookie },
      body: JSON.stringify({ joinCode }),
    });
    assert.equal(joinRes.status, 201);
    const membershipId = (await joinRes.json()).membership.id;

    const reqPayload = await reqEventPromise;
    assert.equal(reqPayload.classroomId, classroomId);
    assert.equal(reqPayload.membershipId, membershipId);

    // Teacher approves -> Student 1 receives membership:updated and can now subscribe
    const approvedPromise = waitForEvent(student1Socket, 'membership:updated');
    const approveRes = await fetch(
      `${baseUrl}/api/teacher/classrooms/${classroomId}/requests/${membershipId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
        body: JSON.stringify({ status: 'approved' }),
      }
    );
    assert.equal(approveRes.status, 200);

    const approvedPayload = await approvedPromise;
    assert.equal(approvedPayload.classroomId, classroomId);
    assert.equal(approvedPayload.status, 'approved');

    const s1PostJoin = await emitAck(student1Socket, 'classroom:join', classroomId);
    assert.deepEqual(s1PostJoin, { ok: true });
  });

  it('broadcasts test publish, attempt start/finalized, leaderboard, and answer release without leaking keys', async () => {
    const draftRes = await fetch(`${baseUrl}/api/teacher/classrooms/${classroomId}/tests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({
        title: 'Realtime Quiz 1',
        durationMinutes: 15,
        answerReleasePolicy: 'manual',
        questions: [
          {
            text: '2 + 2 = ?',
            options: ['3', '4', '5', '6'],
            correctOptionIndex: 1,
          },
        ],
      }),
    });
    assert.equal(draftRes.status, 201);
    const draftBody = await draftRes.json();
    testId = draftBody.test.id;
    questionId = draftBody.test.questions[0].id;

    // Draft test cannot be joined by student yet
    const s1DraftTestJoin = await emitAck(student1Socket, 'test:join', testId);
    assert.deepEqual(s1DraftTestJoin, { ok: false, error: 'Forbidden' });

    // Teacher publishes test -> student receives test:published without correctOptionIndex
    const publishedPromise = waitForEvent(student1Socket, 'test:published');
    const pubRes = await fetch(`${baseUrl}/api/teacher/tests/${testId}/publish`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
    });
    assert.equal(pubRes.status, 200);

    const publishedPayload = await publishedPromise;
    assert.equal(publishedPayload.testId, testId);
    assert.equal(publishedPayload.classroomId, classroomId);
    assert.equal('correctOptionIndex' in publishedPayload, false);
    assert.equal('answerKey' in publishedPayload, false);

    assert.deepEqual(await emitAck(teacherASocket, 'test:join', testId), { ok: true });
    assert.deepEqual(await emitAck(student1Socket, 'test:join', testId), { ok: true });
    assert.deepEqual(await emitAck(teacherBSocket, 'test:join', testId), {
      ok: false,
      error: 'Forbidden',
    });

    // Student starts attempt -> Teacher receives attempt:started, Student does NOT
    let studentReceivedAttemptStarted = false;
    student1Socket.once('attempt:started', () => {
      studentReceivedAttemptStarted = true;
    });
    const startedPromise = waitForEvent(teacherASocket, 'attempt:started');
    const startRes = await fetch(`${baseUrl}/api/student/tests/${testId}/attempts/start`, {
      method: 'POST',
      headers: { Cookie: student1Cookie },
    });
    assert.ok(startRes.status === 200 || startRes.status === 201, `Unexpected start status: ${startRes.status}`);
    const attemptId = (await startRes.json()).attempt.id;

    const startedPayload = await startedPromise;
    assert.equal(startedPayload.testId, testId);
    assert.equal(startedPayload.attemptId, attemptId);

    // Save answer and submit attempt -> Teacher & Student receive attempt:finalized + leaderboard update
    await fetch(`${baseUrl}/api/student/attempts/${attemptId}/answers`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: student1Cookie },
      body: JSON.stringify({ questionId, selectedOptionIndex: 1 }),
    });

    const teacherFinalizedPromise = waitForEvent(teacherASocket, 'attempt:finalized');
    const studentFinalizedPromise = waitForEvent(student1Socket, 'attempt:finalized');
    const leaderboardPromise = waitForEvent(student1Socket, 'attempt:leaderboard_updated');

    const submitRes = await fetch(`${baseUrl}/api/student/attempts/${attemptId}/submit`, {
      method: 'POST',
      headers: { Cookie: student1Cookie },
    });
    assert.equal(submitRes.status, 200);
    assert.equal(studentReceivedAttemptStarted, false);

    const [tFinal, sFinal, lbPayload] = await Promise.all([
      teacherFinalizedPromise,
      studentFinalizedPromise,
      leaderboardPromise,
    ]);
    assert.equal(tFinal.attemptId, attemptId);
    assert.equal(sFinal.attemptId, attemptId);
    assert.equal(lbPayload.testId, testId);

    // Release answers -> Student receives test:release_updated
    const releasePromise = waitForEvent(student1Socket, 'test:release_updated');
    const relRes = await fetch(`${baseUrl}/api/teacher/tests/${testId}/release-policy`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: teacherACookie },
      body: JSON.stringify({ answerReleasePolicy: 'manual', answersReleased: true }),
    });
    assert.equal(relRes.status, 200);
    const relPayload = await releasePromise;
    assert.equal(relPayload.testId, testId);
    assert.equal(relPayload.answersReleased, true);
  });

  it('evicts removed student from classroom/test rooms and pushes profile updates', async () => {
    const removedPromise = waitForEvent(student1Socket, 'membership:removed');
    const delStudentRes = await fetch(
      `${baseUrl}/api/teacher/classrooms/${classroomId}/students/${student1Id}`,
      {
        method: 'DELETE',
        headers: { Cookie: teacherACookie },
      }
    );
    assert.equal(delStudentRes.status, 200);
    const removedPayload = await removedPromise;
    assert.equal(removedPayload.classroomId, classroomId);

    // Closing the test after removal must NOT reach evicted Student 1
    let studentReceivedClosedAfterEviction = false;
    student1Socket.once('test:closed', () => {
      studentReceivedClosedAfterEviction = true;
    });
    const teacherClosedPromise = waitForEvent(teacherASocket, 'test:closed');
    const closeRes = await fetch(`${baseUrl}/api/teacher/tests/${testId}/close`, {
      method: 'POST',
      headers: { Cookie: teacherACookie },
    });
    assert.equal(closeRes.status, 200);
    await teacherClosedPromise;
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(studentReceivedClosedAfterEviction, false);

    // Profile update emits profile:updated to the user's own socket
    const profilePromise = waitForEvent(student1Socket, 'profile:updated');
    const profRes = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: student1Cookie },
      body: JSON.stringify({ name: 'Student RT One Updated' }),
    });
    assert.equal(profRes.status, 200);
    const profPayload = await profilePromise;
    assert.equal(profPayload.user.name, 'Student RT One Updated');
  });

  it('issues scoped socket tokens for cross-origin handshakes and blocks using them on REST routes', async () => {
    const unauthRes = await fetch(`${baseUrl}/api/auth/socket-token`);
    assert.equal(unauthRes.status, 401);

    const tokenRes = await fetch(`${baseUrl}/api/auth/socket-token`, {
      headers: { Cookie: teacherACookie },
    });
    assert.equal(tokenRes.status, 200);
    const tokenBody = await tokenRes.json();
    assert.ok(typeof tokenBody.token === 'string' && tokenBody.token.length > 20);
    assert.equal('socketUrl' in tokenBody, true);

    // Scoped socket token must be rejected on regular REST routes
    const restMisuse = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${tokenBody.token}` },
    });
    assert.equal(restMisuse.status, 401);

    // Cookie-less Socket.IO client connects cleanly with auth.token and receives events
    const tokenSocket = await connectSocket(baseUrl, '', tokenBody.token);
    openSockets.push(tokenSocket);
    assert.equal(tokenSocket.connected, true);

    const tJoin = await emitAck(tokenSocket, 'classroom:join', classroomId);
    assert.deepEqual(tJoin, { ok: true });
  });
});
