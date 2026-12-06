// ============================================================
// KELOMPOK 1 — Rekayasa API (F09252013)
// 1. Nur'aini Asmaningrum (F5512520081)
// 2. Muh. Zarhan Ali (F5512520087)
// 3. Dimas Maulana Yusuf (F5512520085)
// 4. Sean Christian Korompu (F5512520095)
// CLIENT CONSOLE — Manajemen Tugas (To-do Manager) API v2
// Jalankan: node console/client.js (atau node --env-file=.env console/client.js)
// Env vars: BASE_URL, API_KEY, ADMIN_USER, ADMIN_PASS, MHS_USER, MHS_PASS
// ============================================================
'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Muat variabel dari .env lokal jika belum tersedia di process.env.
 */
function loadLocalEnv() {
  const envPath = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).trim();
    const val = line.slice(eqIndex + 1).trim();
    if (key && process.env[key] === undefined && val !== '') {
      process.env[key] = val;
    }
  }
}

loadLocalEnv();

const BASE_URL = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;
const API_KEY = process.env.API_KEY || '';
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASS || '';
const MHS_USER = process.env.MHS_USER || 'mahasiswa1';
const MHS_PASS = process.env.MHS_PASS || '';

function line(char = '─', len = 62) {
  return char.repeat(len);
}

function buildHeaders({ token = null, includeApiKey = true } = {}) {
  return {
    'Content-Type': 'application/json',
    ...(includeApiKey && API_KEY ? { 'x-api-key': API_KEY } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

/**
 * Mengirim request HTTP JSON ke server API dan mengembalikan { status, headers, body }.
 */
async function request(method, reqPath, { body = null, token = null, includeApiKey = true } = {}) {
  const url = new URL(reqPath, BASE_URL);
  let res;

  try {
    res = await fetch(url, {
      method,
      headers: buildHeaders({ token, includeApiKey }),
      body: body !== null ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    throw new Error(
      `Gagal terhubung ke server (${BASE_URL}). Pastikan server.js sedang berjalan.\nDetail: ${err.message}`
    );
  }

  const raw = await res.text();
  let parsed = raw;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    // Biarkan sebagai teks mentah jika bukan JSON
  }

  return {
    status: res.status,
    headers: res.headers,
    body: parsed,
  };
}

function printResult(label, result, extraNote = null) {
  const icon = result.status >= 400 ? '✗' : '✓';
  console.log(`\n${line()}`);
  console.log(`${icon}  ${label}`);
  console.log(`   Status HTTP : ${result.status}`);
  if (extraNote) {
    console.log(`   Catatan     : ${extraNote}`);
  }
  if (result.status >= 400 && result.body && result.body.error) {
    console.log(`   Pesan Error : ${result.body.error}`);
  }
  console.log('   Response    :');
  const formatted = JSON.stringify(result.body, null, 2)
    .split('\n')
    .map((l) => `     ${l}`)
    .join('\n');
  console.log(formatted);
}

async function loginAs(username, password, roleLabel) {
  const res = await request('POST', '/v2/auth/login', {
    body: { username, password },
  });
  printResult(`[POST /v2/auth/login] Login ${roleLabel} (${username})`, res);

  if (res.status !== 200 || !res.body || !res.body.token) {
    const serverMsg = (res.body && res.body.error) || 'Token tidak ditemukan di response';
    throw new Error(`Login ${roleLabel} gagal (HTTP ${res.status}): ${serverMsg}`);
  }

  return res.body.token;
}

async function main() {
  console.log(line('═'));
  console.log('   CLIENT CONSOLE — To-do Manager API (Kelompok 1)');
  console.log(`   Server target: ${BASE_URL}`);
  console.log(line('═'));

  if (!API_KEY) {
    console.error('\n❌  API_KEY belum diisi di .env atau environment variable.');
    console.error('   Set API_KEY dan ADMIN_PASS sebelum menjalankan client console.\n');
    process.exitCode = 1;
    return;
  }

  if (!ADMIN_PASS) {
    console.error('\n❌  ADMIN_PASS belum diisi di environment variable.');
    console.error('   Contoh: $env:ADMIN_PASS="password"; node console/client.js\n');
    process.exitCode = 1;
    return;
  }

  let createdTaskId = null;

  try {
    // ── 1. Skenario 401: tanpa API key & tanpa token ───────────
    const noKeyRes = await request('GET', '/v2/tasks', { includeApiKey: false });
    printResult(
      '[GET /v2/tasks] Tanpa x-api-key (401)',
      noKeyRes,
      noKeyRes.status === 401 ? 'Tidak terautentikasi (401)' : null
    );

    const noTokenRes = await request('GET', '/v2/tasks');
    printResult(
      '[GET /v2/tasks] Tanpa Bearer token (401)',
      noTokenRes,
      noTokenRes.status === 401 ? 'Tidak terautentikasi (401)' : null
    );

    // ── 2. Login admin dan simpan JWT token ────────────────────
    const adminToken = await loginAs(ADMIN_USER, ADMIN_PASS, 'admin');

    // ── 3. Skenario 403: mahasiswa mencoba endpoint khusus admin
    if (MHS_PASS) {
      const mhsToken = await loginAs(MHS_USER, MHS_PASS, 'mahasiswa');
      const forbiddenCourseRes = await request('POST', '/v2/courses', {
        token: mhsToken,
        body: {
          kode: 'TEST403',
          nama: 'Uji Forbidden Mahasiswa',
          dosen: 'Dosen Uji',
          semester: 3,
        },
      });
      printResult(
        '[POST /v2/courses] Akses oleh mahasiswa (403)',
        forbiddenCourseRes,
        forbiddenCourseRes.status === 403 ? 'Akses ditolak (403)' : null
      );
    } else {
      console.log(`\n${line()}`);
      console.log('ℹ  Skenario 403 mahasiswa dilewati karena MHS_PASS belum diset.');
    }

    // ── 4. GET /v2/courses & GET /v2/tasks ─────────────────────
    const coursesRes = await request('GET', '/v2/courses', { token: adminToken });
    printResult('[GET /v2/courses] Daftar mata kuliah', coursesRes);

    const tasksRes = await request('GET', '/v2/tasks', { token: adminToken });
    printResult('[GET /v2/tasks] Daftar tugas awal', tasksRes);

    // ── 5. POST /v2/tasks valid & negatif (400) ────────────────
    const createRes = await request('POST', '/v2/tasks', {
      token: adminToken,
      body: {
        title: 'Uji Client Console Rekayasa API',
        description: 'Task uji sementara dari console/client.js',
        courseId: 1,
        priority: 'high',
        deadline: '2026-12-25',
        tags: ['console', 'api-key', 'jwt'],
      },
    });
    printResult('[POST /v2/tasks] Buat tugas baru (201)', createRes);
    if (createRes.body && createRes.body.data) {
      createdTaskId = createRes.body.data.id;
    }

    const badTaskRes = await request('POST', '/v2/tasks', {
      token: adminToken,
      body: { description: 'Tanpa title', courseId: 99999 },
    });
    printResult('[POST /v2/tasks] Input tidak valid (400)', badTaskRes);

    // ── 6. Detail, Update, dan Deadline Info (Public API) ──────
    if (createdTaskId) {
      const detailRes = await request('GET', `/v2/tasks/${createdTaskId}`, {
        token: adminToken,
      });
      printResult(`[GET /v2/tasks/${createdTaskId}] Detail tugas`, detailRes);

      const updateRes = await request('PUT', `/v2/tasks/${createdTaskId}`, {
        token: adminToken,
        body: { status: 'in-progress' },
      });
      printResult(`[PUT /v2/tasks/${createdTaskId}] Update status → in-progress`, updateRes);

      const deadlineInfoRes = await request(
        'GET',
        `/v2/tasks/${createdTaskId}/deadline-info`,
        { token: adminToken }
      );
      printResult(
        `[GET /v2/tasks/${createdTaskId}/deadline-info] Hari libur & cuaca Palu`,
        deadlineInfoRes
      );
    }

    // ── 7. Versioning: GET /v1/tasks (deprecated + Sunset) ─────
    const v1Res = await request('GET', '/v1/tasks', { token: adminToken });
    const sunsetHeader = v1Res.headers.get('sunset');
    const deprecationHeader = v1Res.headers.get('deprecation');
    printResult(
      '[GET /v1/tasks] Endpoint lama (deprecated)',
      v1Res,
      `Deprecation: ${deprecationHeader}, Sunset: ${sunsetHeader}`
    );

    // ── 8. GraphQL: query tasks ────────────────────────────────
    const gqlRes = await request('POST', '/graphql', {
      token: adminToken,
      body: {
        query: 'query { tasks { id title status deadline course { kode nama } } }',
      },
    });
    printResult('[POST /graphql] Query tasks dan relasi course', gqlRes);

    // ── 9. Cleanup DELETE & cek 404 ────────────────────────────
    if (createdTaskId) {
      const delRes = await request('DELETE', `/v2/tasks/${createdTaskId}`, {
        token: adminToken,
      });
      printResult(`[DELETE /v2/tasks/${createdTaskId}] Hapus task uji`, delRes);

      const notFoundRes = await request('GET', `/v2/tasks/${createdTaskId}`, {
        token: adminToken,
      });
      printResult(`[GET /v2/tasks/${createdTaskId}] Cek setelah dihapus (404)`, notFoundRes);
    }

    console.log(`\n${line('═')}`);
    console.log('   ✅  Demo client console selesai');
    console.log(line('═') + '\n');
  } catch (err) {
    console.error(`\n${line('═')}`);
    console.error('   ❌  ERROR CLIENT CONSOLE');
    console.error(`   ${err.message}`);
    console.error(line('═') + '\n');
    process.exitCode = 1;
  }
}

main();
