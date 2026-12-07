'use strict';

const path = require('node:path');

process.env.API_KEY = process.env.API_KEY || 'test-key';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.USERS_FILE =
  process.env.USERS_FILE || path.join(__dirname, 'fixtures', 'users.json');

const crypto = require('node:crypto');
const test = require('node:test');
const assert = require('node:assert/strict');
const auth = require('../src/auth');
const server = require('../server');

let base;

test.before(
  () =>
    new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        base = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    })
);

test.after(() => new Promise((resolve) => server.close(resolve)));

const apiKeyHeader = () => ({ 'x-api-key': process.env.API_KEY });
const bearer = (user) => ({
  ...apiKeyHeader(),
  Authorization: `Bearer ${auth.createToken(user)}`,
});

function createExpiredToken(user) {
  const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const header = b64({ alg: 'HS256', typ: 'JWT' });
  const payload = b64({
    sub: user.id,
    role: user.role,
    exp: Math.floor(Date.now() / 1000) - 60,
  });
  const sig = crypto
    .createHmac('sha256', process.env.JWT_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${sig}`;
}

test('hashPassword menggunakan salt acak dan verifyPassword memvalidasi hash', () => {
  const hash1 = auth.hashPassword('rahasia123');
  const hash2 = auth.hashPassword('rahasia123');

  assert.notEqual(hash1, hash2);
  assert.equal(auth.verifyPassword('rahasia123', hash1), true);
  assert.equal(auth.verifyPassword('salah', hash1), false);
  assert.equal(auth.verifyPassword('rahasia123', 'format-tidak-valid'), false);
});

test('tanpa API key mengembalikan 401 untuk endpoint terlindungi dan login', async () => {
  const resTasks = await fetch(`${base}/v2/tasks`);
  assert.equal(resTasks.status, 401);

  const resLogin = await fetch(`${base}/v2/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'test-pass-admin' }),
  });
  assert.equal(resLogin.status, 401);
});

test('urutan pengecekan: API key valid lalu rute 404/405 sebelum cek token 401', async () => {
  const res404 = await fetch(`${base}/v2/tidak-ada`, {
    headers: apiKeyHeader(),
  });
  assert.equal(res404.status, 404);

  const res405 = await fetch(`${base}/v2/tasks`, {
    method: 'PATCH',
    headers: apiKeyHeader(),
  });
  assert.equal(res405.status, 405);
  assert.ok(res405.headers.get('allow'));

  const res401 = await fetch(`${base}/v2/tasks`, {
    headers: apiKeyHeader(),
  });
  assert.equal(res401.status, 401);
});

test('login benar mengembalikan 200 dan token bertanda tangan', async () => {
  const res = await fetch(`${base}/v2/auth/login`, {
    method: 'POST',
    headers: {
      ...apiKeyHeader(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ username: 'admin', password: 'test-pass-admin' }),
  });

  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(typeof body.token, 'string');
  assert.equal(body.tokenType, 'Bearer');
  assert.equal(body.expiresIn, 3600);

  const decoded = auth.verifyToken(body.token);
  assert.equal(decoded.sub, 'user-admin');
  assert.equal(decoded.role, 'admin');
});

test('login salah untuk username maupun password mengembalikan 401 dengan pesan sama', async () => {
  const wrongUserRes = await fetch(`${base}/v2/auth/login`, {
    method: 'POST',
    headers: {
      ...apiKeyHeader(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ username: 'tidak-ada', password: 'test-pass-admin' }),
  });
  assert.equal(wrongUserRes.status, 401);
  const wrongUserBody = await wrongUserRes.json();

  const wrongPassRes = await fetch(`${base}/v2/auth/login`, {
    method: 'POST',
    headers: {
      ...apiKeyHeader(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ username: 'mahasiswa1', password: 'password-salah' }),
  });
  assert.equal(wrongPassRes.status, 401);
  const wrongPassBody = await wrongPassRes.json();

  assert.equal(wrongUserBody.error, wrongPassBody.error);
});

test('login dengan JSON tidak valid atau field kosong mengembalikan 400', async () => {
  const badJsonRes = await fetch(`${base}/v2/auth/login`, {
    method: 'POST',
    headers: {
      ...apiKeyHeader(),
      'Content-Type': 'application/json',
    },
    body: '{invalid-json',
  });
  assert.equal(badJsonRes.status, 400);

  const emptyBodyRes = await fetch(`${base}/v2/auth/login`, {
    method: 'POST',
    headers: {
      ...apiKeyHeader(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });
  assert.equal(emptyBodyRes.status, 400);
});

test('token kedaluwarsa dan token yang dimodifikasi mengembalikan 401', async () => {
  const expiredToken = createExpiredToken({ id: 'user-admin', role: 'admin' });
  const expiredRes = await fetch(`${base}/v2/tasks`, {
    headers: {
      ...apiKeyHeader(),
      Authorization: `Bearer ${expiredToken}`,
    },
  });
  assert.equal(expiredRes.status, 401);

  const validToken = auth.createToken({ id: 'user-mahasiswa1', role: 'mahasiswa' });
  const [header, , signature] = validToken.split('.');
  const tamperedPayload = Buffer.from(
    JSON.stringify({
      sub: 'user-mahasiswa1',
      role: 'admin',
      exp: Math.floor(Date.now() / 1000) + 3600,
    })
  ).toString('base64url');
  const tamperedToken = `${header}.${tamperedPayload}.${signature}`;

  const tamperedRes = await fetch(`${base}/v2/tasks`, {
    headers: {
      ...apiKeyHeader(),
      Authorization: `Bearer ${tamperedToken}`,
    },
  });
  assert.equal(tamperedRes.status, 401);
});

test('mahasiswa DELETE /v2/tasks/:id mengembalikan 403', async () => {
  const res = await fetch(`${base}/v2/tasks/task-utama-kelompok1`, {
    method: 'DELETE',
    headers: bearer({ id: 'user-mahasiswa1', role: 'mahasiswa' }),
  });
  assert.equal(res.status, 403);
});

test('mahasiswa hanya melihat task miliknya sedangkan admin melihat semua task', async () => {
  const mhsRes = await fetch(`${base}/v2/tasks`, {
    headers: bearer({ id: 'user-mahasiswa1', role: 'mahasiswa' }),
  });
  assert.equal(mhsRes.status, 200);
  const mhsBody = await mhsRes.json();
  assert.ok(mhsBody.data.length > 0);
  assert.ok(mhsBody.data.every((t) => t.ownerId === 'user-mahasiswa1'));

  const otherTaskRes = await fetch(`${base}/v2/tasks/task-1793274936099-73`, {
    headers: bearer({ id: 'user-mahasiswa1', role: 'mahasiswa' }),
  });
  assert.equal(otherTaskRes.status, 403);

  const adminRes = await fetch(`${base}/v2/tasks`, {
    headers: bearer({ id: 'user-admin', role: 'admin' }),
  });
  assert.equal(adminRes.status, 200);
  const adminBody = await adminRes.json();
  assert.ok(adminBody.data.some((t) => t.ownerId === 'user-mahasiswa1'));
  assert.ok(adminBody.data.some((t) => t.ownerId === 'user-mahasiswa2'));
});

test('pembatasan percobaan login gagal mengembalikan 429 setelah 5 kali gagal', async () => {
  for (let i = 0; i < 5; i += 1) {
    const res = await fetch(`${base}/v2/auth/login`, {
      method: 'POST',
      headers: {
        ...apiKeyHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ username: 'ratelimit-user', password: 'salah' }),
    });
    assert.equal(res.status, 401);
  }

  const blockedRes = await fetch(`${base}/v2/auth/login`, {
    method: 'POST',
    headers: {
      ...apiKeyHeader(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ username: 'ratelimit-user', password: 'salah' }),
  });
  assert.equal(blockedRes.status, 429);
});

test('OPTIONS preflight mengembalikan 204 tanpa API key dan GET /v1/* cukup API key', async () => {
  const preflightRes = await fetch(`${base}/v2/tasks`, { method: 'OPTIONS' });
  assert.equal(preflightRes.status, 204);
  assert.equal(preflightRes.headers.get('access-control-allow-origin'), '*');

  const v1NoKey = await fetch(`${base}/v1/tasks`);
  assert.equal(v1NoKey.status, 401);

  const v1WithKey = await fetch(`${base}/v1/tasks`, {
    headers: apiKeyHeader(),
  });
  assert.equal(v1WithKey.status, 200);
  const v1Body = await v1WithKey.json();
  assert.equal(v1Body.success, true);
  assert.ok(v1Body.data.length > 0);
});

test('mahasiswa ditolak 403 saat PUT task milik orang lain atau ubah/hapus course', async () => {
  const putOtherTask = await fetch(`${base}/v2/tasks/task-1793274936099-73`, {
    method: 'PUT',
    headers: {
      ...bearer({ id: 'user-mahasiswa1', role: 'mahasiswa' }),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ status: 'done' }),
  });
  assert.equal(putOtherTask.status, 403);

  const putCourse = await fetch(`${base}/v2/courses/1`, {
    method: 'PUT',
    headers: {
      ...bearer({ id: 'user-mahasiswa1', role: 'mahasiswa' }),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ nama: 'Ubah Course' }),
  });
  assert.equal(putCourse.status, 403);

  const delCourse = await fetch(`${base}/v2/courses/1`, {
    method: 'DELETE',
    headers: bearer({ id: 'user-mahasiswa1', role: 'mahasiswa' }),
  });
  assert.equal(delCourse.status, 403);
});
