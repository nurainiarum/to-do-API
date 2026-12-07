
'use strict';

process.env.API_KEY = process.env.API_KEY || 'test-api-key';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';
process.env.USERS_FILE = process.env.USERS_FILE || 'test/fixtures/users.json';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const server = require('../server');
const { createToken } = require('../src/auth');
const { V1_SUNSET_DATE, toV1, toV2Task, wrapV2 } = require('../src/versions');

let baseUrl;
let adminToken;

function get(reqPath) {
  return new Promise((resolve, reject) => {
    const url = new URL(reqPath, baseUrl);
    const headers = {
      'x-api-key': process.env.API_KEY,
    };

    if (!reqPath.startsWith('/v1/')) {
      headers.Authorization = `Bearer ${adminToken}`;
    }

    const req = http.get(
      url,
      { headers },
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
  });
}

test.before(async () => {
  adminToken = createToken({
    id: 'test-admin',
    role: 'admin',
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
});

test('Transformasi toV1, toV2Task, dan wrapV2 bekerja konsisten', () => {
  const sample = {
    id: 'task-1',
    courseId: 1,
    ownerId: 'user-1',
    title: 'Contoh',
    description: 'Desc',
    priority: 'high',
    status: 'pending',
    deadline: '2026-12-31',
    tags: ['api'],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };

  const v1 = toV1(sample);

  assert.equal(v1.deadline, '2026-12-31');
  assert.equal(v1.courseId, undefined);

  const v2 = toV2Task(sample);

  assert.deepEqual(v2.deadline, {
    date: '2026-12-31',
    isHoliday: false,
    holidayName: null,
  });

  const wrapped = wrapV2([v2], { total: 1 });

  assert.equal(wrapped.meta.version, 'v2');
  assert.equal(wrapped.meta.total, 1);
  assert.equal(wrapped.data.length, 1);
});

test('GET /v1/tasks dan GET /v1/tasks/:id mengembalikan bentuk lama + header Sunset & Deprecation', async () => {
  const listRes = await get('/v1/tasks');

  assert.equal(listRes.status, 200);
  assert.equal(listRes.headers.sunset, V1_SUNSET_DATE);
  assert.equal(listRes.headers.deprecation, 'true');
  assert.ok(listRes.headers.link.includes('/v2/tasks'));
  assert.equal(listRes.body.success, true);
  assert.equal(listRes.body.meta, undefined);
  assert.ok(Array.isArray(listRes.body.data));
  assert.equal(typeof listRes.body.data[0].deadline, 'string');
  assert.equal(listRes.body.data[0].courseId, undefined);

  const detailRes = await get('/v1/tasks/task-utama-kelompok1');

  assert.equal(detailRes.status, 200);
  assert.equal(detailRes.headers.sunset, V1_SUNSET_DATE);
  assert.equal(detailRes.headers.deprecation, 'true');
  assert.equal(detailRes.body.success, true);
  assert.equal(typeof detailRes.body.data.deadline, 'string');

  const notFoundRes = await get('/v1/tasks/tidak-ada');

  assert.equal(notFoundRes.status, 404);
  assert.equal(notFoundRes.headers.sunset, V1_SUNSET_DATE);
  assert.ok(notFoundRes.body.error);
});

test('GET /v2/tasks mengembalikan bentuk baru { data, meta } dan deadline objek', async () => {
  const res = await get('/v2/tasks');

  assert.equal(res.status, 200);
  assert.equal(res.headers.sunset, undefined);
  assert.ok(Array.isArray(res.body.data));
  assert.equal(res.body.meta.version, 'v2');
  assert.equal(typeof res.body.meta.total, 'number');
  assert.equal(typeof res.body.data[0].deadline, 'object');
  assert.equal(typeof res.body.data[0].deadline.date, 'string');
  assert.equal(typeof res.body.data[0].deadline.isHoliday, 'boolean');
  assert.ok('holidayName' in res.body.data[0].deadline);
});

test('GET /v2/tasks/:id/deadline-info menggabungkan holiday dan weather dengan fallback', async () => {
  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (url) => {
    const requestUrl = String(url);
    requests.push(requestUrl);
    if (requestUrl.includes('date.nager.at')) {
      return { ok: false };
    }
    return {
      ok: true,
      json: async () => ({
        daily: {
          time: ['2026-12-25'],
          weather_code: [2],
          temperature_2m_max: [29],
          temperature_2m_min: [23],
          precipitation_probability_max: [40],
        },
      }),
    };
  };

  try {
    const weatherAvailable = await get(
      '/v2/tasks/task-utama-kelompok1/deadline-info'
    );
    assert.equal(weatherAvailable.status, 200);
    assert.equal(weatherAvailable.body.meta.version, 'v2');
    assert.deepEqual(weatherAvailable.body.data.task.deadline, {
      date: '2026-12-25',
      isHoliday: false,
      holidayName: null,
    });
    assert.equal(weatherAvailable.body.data.holidayInfo, null);
    assert.equal(weatherAvailable.body.data.holidayAvailable, false);
    assert.equal(weatherAvailable.body.data.weatherInfo.available, true);

    global.fetch = async (url) => {
      const requestUrl = String(url);
      requests.push(requestUrl);
      if (requestUrl.includes('date.nager.at')) {
        return {
          ok: true,
          json: async () => [
            { date: '2026-12-25', localName: 'Hari Raya Contoh' },
          ],
        };
      }
      return { ok: false };
    };

    const holidayAvailable = await get(
      '/v2/tasks/task-utama-kelompok1/deadline-info'
    );
    assert.equal(holidayAvailable.status, 200);
    assert.deepEqual(holidayAvailable.body.data.task.deadline, {
      date: '2026-12-25',
      isHoliday: true,
      holidayName: 'Hari Raya Contoh',
    });
    assert.equal(holidayAvailable.body.data.holidayInfo.localName, 'Hari Raya Contoh');
    assert.equal(holidayAvailable.body.data.holidayAvailable, true);
    assert.deepEqual(holidayAvailable.body.data.weatherInfo, { available: false });
    assert.equal(requests.length, 4);
    assert.ok(requests.some((url) => url.includes('date.nager.at')));
    assert.ok(requests.some((url) => url.includes('api.open-meteo.com')));
  } finally {
    global.fetch = originalFetch;
  }
});

test('Request /v1 dan /v2 berjalan bersamaan tanpa saling mengganggu', async () => {
  const [v1List, v1Detail, v2List] = await Promise.all([
    get('/v1/tasks'),
    get('/v1/tasks/task-utama-kelompok1'),
    get('/v2/tasks'),
  ]);

  assert.equal(v1List.status, 200);
  assert.equal(v1Detail.status, 200);
  assert.equal(v2List.status, 200);

  assert.equal(typeof v1List.body.data[0].deadline, 'string');
  assert.equal(typeof v2List.body.data[0].deadline, 'object');

  assert.ok(v1List.headers.sunset);
  assert.equal(v2List.headers.sunset, undefined);
});
