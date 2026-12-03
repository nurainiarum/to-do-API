'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('fs');
const path = require('path');

const server = require('../server');
const auth = require('../src/auth');
const store = require('../src/store');

const tasksFile = path.join(__dirname, '..', 'data', 'tasks.json');
const coursesFile = path.join(__dirname, '..', 'data', 'courses.json');

let baseUrl;
let originalTasks;
let originalCourses;

function request(method, reqPath, body = null, rawBody = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(reqPath, baseUrl);
    const payload = rawBody !== null ? rawBody : body !== null ? JSON.stringify(body) : null;

    const req = http.request(
      url,
      {
        method,
        headers: payload
          ? {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(payload),
              ...headers,
            }
          : headers,
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          let parsed = raw;
          try {
            parsed = JSON.parse(raw);
          } catch {
            // biarkan sebagai string jika bukan JSON
          }
          resolve({ status: res.statusCode, headers: res.headers, body: parsed });
        });
      }
    );

    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

test.before(async () => {
  originalTasks = fs.readFileSync(tasksFile, 'utf8');
  originalCourses = fs.readFileSync(coursesFile, 'utf8');

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  fs.writeFileSync(tasksFile, originalTasks, 'utf8');
  fs.writeFileSync(coursesFile, originalCourses, 'utf8');
  await new Promise((resolve) => server.close(resolve));
});

test('CRUD /v2/courses dan proteksi 409 saat masih dipakai task', async () => {
  // GET daftar courses
  const listRes = await request('GET', '/v2/courses');
  assert.equal(listRes.status, 200);
  assert.ok(Array.isArray(listRes.body.data));
  assert.ok(listRes.body.data.length >= 4);

  // POST course baru -> 201 + Location
  const createRes = await request('POST', '/v2/courses', {
    kode: 'IF9999999',
    nama: 'Pengujian Perangkat Lunak',
    dosen: 'Tim Dosen Pengujian',
    semester: 5,
  });
  assert.equal(createRes.status, 201);
  assert.ok(createRes.headers.location);
  const createdCourseId = createRes.body.data.id;
  assert.equal(createRes.headers.location, `/v2/courses/${createdCourseId}`);

  // POST duplikat kode -> 409
  const dupRes = await request('POST', '/v2/courses', {
    kode: 'IF9999999',
    nama: 'Duplikat',
    dosen: 'Dosen',
    semester: 5,
  });
  assert.equal(dupRes.status, 409);
  assert.ok(dupRes.body.error);

  // GET by id
  const getRes = await request('GET', `/v2/courses/${createdCourseId}`);
  assert.equal(getRes.status, 200);
  assert.equal(getRes.body.data.kode, 'IF9999999');

  // PUT update course
  const putRes = await request('PUT', `/v2/courses/${createdCourseId}`, {
    nama: 'Pengujian & Penjaminan Mutu',
  });
  assert.equal(putRes.status, 200);
  assert.equal(putRes.body.data.nama, 'Pengujian & Penjaminan Mutu');

  // DELETE course yang masih dipakai task (id=1) -> 409
  const conflictDel = await request('DELETE', '/v2/courses/1');
  assert.equal(conflictDel.status, 409);
  assert.ok(conflictDel.body.error);

  // DELETE course baru yang tidak dipakai task -> 200
  const delRes = await request('DELETE', `/v2/courses/${createdCourseId}`);
  assert.equal(delRes.status, 200);

  // GET course yang sudah dihapus -> 404
  const afterDel = await request('GET', `/v2/courses/${createdCourseId}`);
  assert.equal(afterDel.status, 404);
});

test('CRUD /v2/tasks, relasi courseId, dan filter', async () => {
  // POST task dengan courseId tidak valid -> 400
  const badCourseRes = await request('POST', '/v2/tasks', {
    title: 'Tugas dengan courseId salah',
    courseId: 9999,
  });
  assert.equal(badCourseRes.status, 400);
  assert.ok(badCourseRes.body.error);

  // POST task valid (dengan deadline objek /v2) -> 201 + Location
  const createTaskRes = await request('POST', '/v2/tasks', {
    title: 'Tugas uji integrasi REST',
    description: 'Menguji relasi courseId dan filter',
    courseId: 2,
    priority: 'high',
    deadline: { date: '2026-12-28' },
    tags: ['test'],
  });
  assert.equal(createTaskRes.status, 201);
  const taskId = createTaskRes.body.data.id;
  assert.equal(createTaskRes.headers.location, `/v2/tasks/${taskId}`);
  assert.equal(createTaskRes.body.data.courseId, 2);
  assert.deepEqual(createTaskRes.body.data.deadline, {
    date: '2026-12-28',
    isHoliday: false,
    holidayName: null,
  });

  // GET filter ?courseId=2
  const filterRes = await request('GET', '/v2/tasks?courseId=2');
  assert.equal(filterRes.status, 200);
  assert.ok(filterRes.body.data.some((t) => t.id === taskId));
  assert.ok(filterRes.body.data.every((t) => String(t.courseId) === '2'));

  // PUT task
  const putTaskRes = await request('PUT', `/v2/tasks/${taskId}`, {
    status: 'done',
  });
  assert.equal(putTaskRes.status, 200);
  assert.equal(putTaskRes.body.data.status, 'done');

  // DELETE task
  const delTaskRes = await request('DELETE', `/v2/tasks/${taskId}`);
  assert.equal(delTaskRes.status, 200);
});

test('Penanganan 404, 405 (dengan header Allow), dan 400 JSON tidak valid', async () => {
  const notFoundRes = await request('GET', '/v2/tidak-ada');
  assert.equal(notFoundRes.status, 404);
  assert.ok(notFoundRes.body.error);

  const methodNotAllowedRes = await request('PATCH', '/v2/tasks');
  assert.equal(methodNotAllowedRes.status, 405);
  assert.ok(methodNotAllowedRes.headers.allow);
  assert.ok(methodNotAllowedRes.headers.allow.includes('GET'));
  assert.ok(methodNotAllowedRes.headers.allow.includes('POST'));
  assert.ok(methodNotAllowedRes.body.error);

  const invalidJsonRes = await request('POST', '/v2/courses', null, '{invalid-json');
  assert.equal(invalidJsonRes.status, 400);
  assert.equal(invalidJsonRes.body.error, 'JSON tidak valid');
});

test('GraphQL queries resolve course/task relations and create validated tasks', async () => {
  const unauthenticated = await request('POST', '/graphql', { query: '{ courses { id } }' });
  assert.equal(unauthenticated.status, 401);

  const previousJwtSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'graphql-test-secret';
  const tokenFor = (id, role) => auth.createToken({ id, role });

  try {
    const studentToken = tokenFor('user-mahasiswa1', 'mahasiswa');
    const otherStudentToken = tokenFor('user-mahasiswa2', 'mahasiswa');
    const adminToken = tokenFor('user-admin', 'admin');
    const headersFor = (token) => ({ Authorization: `Bearer ${token}` });
    const studentTaskIds = store
      .read('tasks')
      .filter((task) => task.ownerId === 'user-mahasiswa1')
      .map((task) => task.id)
      .sort();
    const otherStudentTask = store
      .read('tasks')
      .find((task) => task.ownerId === 'user-mahasiswa2');

    const query = await request(
      'POST',
      '/graphql',
      {
        query: `
          query {
            courses {
              id
              tasks { id course { id nama } }
            }
            tasks(status: "pending") { id status course { id } }
          }
        `,
      },
      null,
      headersFor(studentToken)
    );

    assert.equal(query.status, 200);
    assert.equal(query.body.errors, undefined);
    assert.ok(query.body.data.courses.length > 0);
    assert.deepEqual(
      query.body.data.courses.flatMap((course) => course.tasks.map((task) => task.id)).sort(),
      studentTaskIds
    );
    assert.ok(query.body.data.tasks.every((task) => task.status === 'pending'));
    assert.ok(query.body.data.tasks.every((task) => task.course.id));

    const hiddenTask = await request(
      'POST',
      '/graphql',
      { query: `query { task(id: "${otherStudentTask.id}") { id } }` },
      null,
      headersFor(studentToken)
    );
    assert.equal(hiddenTask.body.data.task, null);

    const adminTasks = await request(
      'POST',
      '/graphql',
      { query: '{ tasks { id } }' },
      null,
      headersFor(adminToken)
    );
    assert.equal(adminTasks.body.data.tasks.length, store.read('tasks').length);

    const mutation = await request(
      'POST',
      '/graphql',
      {
        query:
          'mutation CreateTask($courseId: ID!, $title: String!, $deadline: String) { ' +
          'createTask(courseId: $courseId, title: $title, deadline: $deadline) { ' +
          'id title status priority deadline course { id nama } } }',
        variables: { courseId: '1', title: 'GraphQL task', deadline: '2026-12-30' },
      },
      null,
      headersFor(otherStudentToken)
    );

    assert.equal(mutation.status, 200);
    assert.equal(mutation.body.errors, undefined);
    assert.equal(mutation.body.data.createTask.title, 'GraphQL task');
    assert.equal(mutation.body.data.createTask.status, 'pending');
    assert.equal(mutation.body.data.createTask.priority, 'medium');
    assert.equal(mutation.body.data.createTask.course.id, '1');
    assert.equal(
      store.read('tasks').find((task) => task.id === mutation.body.data.createTask.id).ownerId,
      'user-mahasiswa2'
    );

    const invalidMutation = await request(
      'POST',
      '/graphql',
      { query: 'mutation { createTask(courseId: "999999", title: "Invalid") { id } }' },
      null,
      headersFor(studentToken)
    );
    assert.ok(invalidMutation.body.errors[0].message.includes('courseId tidak ditemukan'));
  } finally {
    if (previousJwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = previousJwtSecret;
    }
  }
});
