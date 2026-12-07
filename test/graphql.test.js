'use strict';

process.env.API_KEY = process.env.API_KEY || 'test-api-key';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';
process.env.USERS_FILE = process.env.USERS_FILE || 'test/fixtures/users.json';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('os');
const fs = require('fs');
const path = require('path');

const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'todo-api-graphql-'));
const srcDataDir = path.join(__dirname, '..', 'data');
fs.copyFileSync(path.join(srcDataDir, 'tasks.json'), path.join(tmpDataDir, 'tasks.json'));
fs.copyFileSync(path.join(srcDataDir, 'courses.json'), path.join(tmpDataDir, 'courses.json'));
process.env.DATA_DIR = tmpDataDir;

const server = require('../server');
const store = require('../src/store');
const { createToken } = require('../src/auth');

let baseUrl;

function postGraphql(body, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL('/graphql', baseUrl);
    const payload = JSON.stringify(body);

    const req = http.request(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
          ...headers,
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          let parsed = raw;
          try {
            parsed = JSON.parse(raw);
          } catch {
            // Biarkan sebagai string jika bukan JSON
          }
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: parsed,
          });
        });
      }
    );

    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

const authHeaders = (token) => ({
  'x-api-key': process.env.API_KEY,
  Authorization: `Bearer ${token}`,
});

test.before(
  () =>
    new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    })
);

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmpDataDir, { recursive: true, force: true });
});

test('POST /graphql menolak permintaan tanpa x-api-key atau tanpa Bearer token dengan 401', async () => {
  const studentToken = createToken({ id: 'user-mahasiswa1', role: 'mahasiswa' });

  const noApiKey = await postGraphql(
    { query: '{ courses { id } }' },
    { Authorization: `Bearer ${studentToken}` }
  );
  assert.equal(noApiKey.status, 401);

  const wrongApiKey = await postGraphql(
    { query: '{ courses { id } }' },
    { 'x-api-key': 'kunci-salah', Authorization: `Bearer ${studentToken}` }
  );
  assert.equal(wrongApiKey.status, 401);

  const noToken = await postGraphql(
    { query: '{ courses { id } }' },
    { 'x-api-key': process.env.API_KEY }
  );
  assert.equal(noToken.status, 401);

  const invalidToken = await postGraphql(
    { query: '{ courses { id } }' },
    { 'x-api-key': process.env.API_KEY, Authorization: 'Bearer token-tidak-valid' }
  );
  assert.equal(invalidToken.status, 401);
});

test('Query courses, tasks(status), task(id), dan related data dua arah bekerja sesuai role', async () => {
  const studentToken = createToken({ id: 'user-mahasiswa1', role: 'mahasiswa' });
  const adminToken = createToken({ id: 'user-admin', role: 'admin' });

  const allTasks = store.read('tasks');
  const studentTaskIds = allTasks
    .filter((task) => task.ownerId === 'user-mahasiswa1')
    .map((task) => task.id)
    .sort();
  const otherStudentTask = allTasks.find((task) => task.ownerId === 'user-mahasiswa2');
  const ownTask = allTasks.find((task) => task.ownerId === 'user-mahasiswa1');

  const queryRes = await postGraphql(
    {
      query: `
        query {
          courses {
            id
            kode
            nama
            semester
            tasks {
              id
              course { id nama }
            }
          }
          tasks(status: "pending") {
            id
            status
            course { id kode }
          }
          task(id: "${ownTask.id}") {
            id
            title
            course { id nama }
          }
        }
      `,
    },
    authHeaders(studentToken)
  );

  assert.equal(queryRes.status, 200);
  assert.equal(queryRes.body.errors, undefined);
  assert.ok(queryRes.body.data.courses.length > 0);
  assert.deepEqual(
    queryRes.body.data.courses.flatMap((c) => c.tasks.map((t) => t.id)).sort(),
    studentTaskIds
  );
  assert.ok(queryRes.body.data.tasks.every((t) => t.status === 'pending'));
  assert.ok(queryRes.body.data.tasks.every((t) => t.course && t.course.id));
  assert.equal(queryRes.body.data.task.id, ownTask.id);
  assert.ok(queryRes.body.data.task.course.nama);

  const hiddenTask = await postGraphql(
    { query: `query { task(id: "${otherStudentTask.id}") { id } }` },
    authHeaders(studentToken)
  );
  assert.equal(hiddenTask.status, 200);
  assert.equal(hiddenTask.body.data.task, null);

  const adminTasks = await postGraphql(
    { query: '{ tasks { id } }' },
    authHeaders(adminToken)
  );
  assert.equal(adminTasks.status, 200);
  assert.equal(adminTasks.body.data.tasks.length, allTasks.length);
});

test('Mutation createTask memakai validasi REST dan mengisi ownerId dari token', async () => {
  const otherStudentToken = createToken({ id: 'user-mahasiswa2', role: 'mahasiswa' });

  const mutationRes = await postGraphql(
    {
      query: `
        mutation CreateTask($courseId: ID!, $title: String!, $deadline: String) {
          createTask(courseId: $courseId, title: $title, deadline: $deadline) {
            id
            courseId
            ownerId
            title
            status
            priority
            deadline
            course { id nama }
          }
        }
      `,
      variables: {
        courseId: '1',
        title: 'Task baru dari GraphQL',
        deadline: '2026-12-30',
      },
    },
    authHeaders(otherStudentToken)
  );

  assert.equal(mutationRes.status, 200);
  assert.equal(mutationRes.body.errors, undefined);
  const created = mutationRes.body.data.createTask;
  assert.equal(created.title, 'Task baru dari GraphQL');
  assert.equal(created.status, 'pending');
  assert.equal(created.priority, 'medium');
  assert.equal(created.deadline, '2026-12-30');
  assert.equal(created.ownerId, 'user-mahasiswa2');
  assert.equal(created.course.id, '1');

  const storedTask = store.read('tasks').find((t) => t.id === created.id);
  assert.ok(storedTask);
  assert.equal(storedTask.ownerId, 'user-mahasiswa2');

  const invalidCourseRes = await postGraphql(
    {
      query: 'mutation { createTask(courseId: "999999", title: "Invalid") { id } }',
    },
    authHeaders(otherStudentToken)
  );
  assert.equal(invalidCourseRes.status, 200);
  assert.ok(invalidCourseRes.body.errors[0].message.includes('courseId tidak ditemukan'));

  const emptyTitleRes = await postGraphql(
    {
      query: 'mutation { createTask(courseId: "1", title: "   ") { id } }',
    },
    authHeaders(otherStudentToken)
  );
  assert.equal(emptyTitleRes.status, 200);
  assert.ok(emptyTitleRes.body.errors[0].message.includes('title'));
});
