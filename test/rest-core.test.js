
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

const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'todo-api-rest-'));
const srcDataDir = path.join(__dirname, '..', 'data');
fs.copyFileSync(path.join(srcDataDir, 'tasks.json'), path.join(tmpDataDir, 'tasks.json'));
fs.copyFileSync(path.join(srcDataDir, 'courses.json'), path.join(tmpDataDir, 'courses.json'));
process.env.DATA_DIR = tmpDataDir;

const server = require('../server');
const { createToken } = require('../src/auth');

let baseUrl;
let adminToken;
let mahasiswaToken;
let mahasiswaLainToken;

function request(method, reqPath, body = null, rawBody = null, role = 'admin') {
  return new Promise((resolve, reject) => {
    const url = new URL(reqPath, baseUrl);
    const payload =
      rawBody !== null
        ? rawBody
        : body !== null
          ? JSON.stringify(body)
          : null;

    let token;

    if (role === 'mahasiswa') {
      token = mahasiswaToken;
    } else if (role === 'mahasiswa-lain') {
      token = mahasiswaLainToken;
    } else {
      token = adminToken;
    }

    const headers = {
      'x-api-key': process.env.API_KEY,
      Authorization: `Bearer ${token}`,
    };

    if (payload !== null) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = http.request(
      url,
      { method, headers },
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

    if (payload !== null) req.write(payload);
    req.end();
  });
}

// Request khusus untuk menguji API Key dan JWT
function requestWithHeaders(method, reqPath, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(reqPath, baseUrl);
    const payload = body !== null ? JSON.stringify(body) : null;

    const req = http.request(
      url,
      {
        method,
        headers: {
          'Content-Type': 'application/json',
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
            // Biarkan sebagai string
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

    if (payload !== null) {
      req.write(payload);
    }

    req.end();
  });
}

test.before(async () => {
  adminToken = createToken({
    id: 'test-admin',
    role: 'admin',
  });

  mahasiswaToken = createToken({
    id: 'test-mahasiswa',
    role: 'mahasiswa',
  });

  mahasiswaLainToken = createToken({
    id: 'test-mahasiswa-lain',
    role: 'mahasiswa',
  });

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmpDataDir, { recursive: true, force: true });
});

// ==========================================
// PENGUJIAN REST CORE
// ==========================================

test('CRUD /v2/courses dan proteksi 409 saat masih dipakai task', async () => {
  const listRes = await request('GET', '/v2/courses');
  assert.equal(listRes.status, 200);
  assert.ok(Array.isArray(listRes.body.data));
  assert.ok(listRes.body.data.length >= 4);

  const createRes = await request('POST', '/v2/courses', {
    kode: 'IF9999999',
    nama: 'Pengujian Perangkat Lunak',
    dosen: 'Tim Dosen Pengujian',
    semester: 5,
  });

  assert.equal(createRes.status, 201);
  assert.ok(createRes.headers.location);

  const createdCourseId = createRes.body.data.id;

  assert.equal(
    createRes.headers.location,
    `/v2/courses/${createdCourseId}`
  );

  const dupRes = await request('POST', '/v2/courses', {
    kode: 'IF9999999',
    nama: 'Duplikat',
    dosen: 'Dosen',
    semester: 5,
  });

  assert.equal(dupRes.status, 409);
  assert.ok(dupRes.body.error);

  const getRes = await request('GET', `/v2/courses/${createdCourseId}`);
  assert.equal(getRes.status, 200);
  assert.equal(getRes.body.data.kode, 'IF9999999');

  const putRes = await request('PUT', `/v2/courses/${createdCourseId}`, {
    nama: 'Pengujian & Penjaminan Mutu',
  });

  assert.equal(putRes.status, 200);
  assert.equal(putRes.body.data.nama, 'Pengujian & Penjaminan Mutu');

  const conflictDel = await request('DELETE', '/v2/courses/1');
  assert.equal(conflictDel.status, 409);
  assert.ok(conflictDel.body.error);

  const delRes = await request(
    'DELETE',
    `/v2/courses/${createdCourseId}`
  );

  assert.equal(delRes.status, 200);

  const afterDel = await request(
    'GET',
    `/v2/courses/${createdCourseId}`
  );

  assert.equal(afterDel.status, 404);
});

test('CRUD /v2/tasks, relasi courseId, dan filter', async () => {
  const badCourseRes = await request('POST', '/v2/tasks', {
    title: 'Tugas dengan courseId salah',
    courseId: 9999,
  });

  assert.equal(badCourseRes.status, 400);
  assert.ok(badCourseRes.body.error);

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

  assert.equal(
    createTaskRes.headers.location,
    `/v2/tasks/${taskId}`
  );

  assert.equal(createTaskRes.body.data.courseId, 2);

  assert.deepEqual(createTaskRes.body.data.deadline, {
    date: '2026-12-28',
    isHoliday: false,
    holidayName: null,
  });

  const filterRes = await request('GET', '/v2/tasks?courseId=2');

  assert.equal(filterRes.status, 200);
  assert.ok(filterRes.body.data.some((t) => t.id === taskId));
  assert.ok(
    filterRes.body.data.every((t) => String(t.courseId) === '2')
  );

  const putTaskRes = await request('PUT', `/v2/tasks/${taskId}`, {
    status: 'done',
  });

  assert.equal(putTaskRes.status, 200);
  assert.equal(putTaskRes.body.data.status, 'done');

  const delTaskRes = await request('DELETE', `/v2/tasks/${taskId}`);

  assert.equal(delTaskRes.status, 200);
});

test('Penanganan 404, 405, dan 400 JSON tidak valid', async () => {
  const notFoundRes = await request('GET', '/v2/tidak-ada');

  assert.equal(notFoundRes.status, 404);
  assert.ok(notFoundRes.body.error);

  const methodNotAllowedRes = await request('PATCH', '/v2/tasks');

  assert.equal(methodNotAllowedRes.status, 405);
  assert.ok(methodNotAllowedRes.headers.allow);
  assert.ok(methodNotAllowedRes.headers.allow.includes('GET'));
  assert.ok(methodNotAllowedRes.headers.allow.includes('POST'));
  assert.ok(methodNotAllowedRes.body.error);

  const invalidJsonRes = await request(
    'POST',
    '/v2/courses',
    null,
    '{invalid-json'
  );

  assert.equal(invalidJsonRes.status, 400);
  assert.equal(invalidJsonRes.body.error, 'JSON tidak valid');
});

// ==========================================
// PENGUJIAN KEAMANAN
// ==========================================

test('Pembatasan akses tugas berdasarkan pemilik', async () => {
  // Admin membuat tugas
  const createRes = await request('POST', '/v2/tasks', {
    title: 'Tugas khusus pengujian kepemilikan',
    courseId: 2,
    priority: 'high',
  });

  assert.equal(createRes.status, 201);

  const taskId = createRes.body.data.id;

  // Mahasiswa pertama tidak boleh mengakses tugas admin
  const getRes = await request(
    'GET',
    `/v2/tasks/${taskId}`,
    null,
    null,
    'mahasiswa'
  );

  assert.equal(getRes.status, 403);

  // Mahasiswa pertama tidak boleh mengubah tugas admin
  const updateRes = await request(
    'PUT',
    `/v2/tasks/${taskId}`,
    { status: 'done' },
    null,
    'mahasiswa'
  );

  assert.equal(updateRes.status, 403);

  // Mahasiswa kedua juga tidak boleh mengakses tugas admin
  const otherRes = await request(
    'GET',
    `/v2/tasks/${taskId}`,
    null,
    null,
    'mahasiswa-lain'
  );

  assert.equal(otherRes.status, 403);

  // Mahasiswa tidak boleh membuat course
  const courseRes = await request(
    'POST',
    '/v2/courses',
    {
      kode: 'IF8888888',
      nama: 'Course Terlarang',
      dosen: 'Dosen',
      semester: 5,
    },
    null,
    'mahasiswa'
  );

  assert.equal(courseRes.status, 403);

  // Admin tetap bisa mengakses tugas
  const adminRes = await request(
    'GET',
    `/v2/tasks/${taskId}`
  );

  assert.equal(adminRes.status, 200);
});

test('API Key yang salah atau tidak disertakan ditolak', async () => {
  const wrongKeyRes = await requestWithHeaders(
    'GET',
    '/v2/tasks',
    {
      'x-api-key': 'api-key-salah',
      Authorization: `Bearer ${adminToken}`,
    }
  );

  assert.equal(wrongKeyRes.status, 401);

  const missingKeyRes = await requestWithHeaders(
    'GET',
    '/v2/tasks',
    {
      Authorization: `Bearer ${adminToken}`,
    }
  );

  assert.equal(missingKeyRes.status, 401);
});

test('JWT yang salah atau tidak disertakan ditolak', async () => {
  const wrongTokenRes = await requestWithHeaders(
    'GET',
    '/v2/tasks',
    {
      'x-api-key': process.env.API_KEY,
      Authorization: 'Bearer token-salah',
    }
  );

  assert.equal(wrongTokenRes.status, 401);

  const missingTokenRes = await requestWithHeaders(
    'GET',
    '/v2/tasks',
    {
      'x-api-key': process.env.API_KEY,
    }
  );

  assert.equal(missingTokenRes.status, 401);
});
