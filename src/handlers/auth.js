'use strict';

const fs = require('fs');
const path = require('path');
const { send, readBody } = require('../http-utils');
const { read } = require('../store');
const { verifyPassword, createToken } = require('../auth');

const MAX_FAILED_ATTEMPTS = 5;
const WINDOW_MS = 60 * 1000;
const failedAttempts = new Map();

function loadUsers() {
  if (process.env.USERS_FILE) {
    const filePath = path.resolve(process.env.USERS_FILE);
    if (!fs.existsSync(filePath)) return [];
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  }
  return read('users');
}

function getActiveFailures(username, now) {
  const timestamps = failedAttempts.get(username) || [];
  const recent = timestamps.filter((t) => now - t < WINDOW_MS);
  if (recent.length) {
    failedAttempts.set(username, recent);
  } else {
    failedAttempts.delete(username);
  }
  return recent;
}

function recordFailure(username, now) {
  const recent = getActiveFailures(username, now);
  recent.push(now);
  failedAttempts.set(username, recent);
}

async function login(req, res) {
  let body;
  try {
    body = await readBody(req);
  } catch {
    return send(res, 400, { error: 'JSON tidak valid' });
  }

  try {
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!username || !password) {
      return send(res, 400, { error: 'Username dan password wajib diisi' });
    }

    const now = Date.now();
    if (getActiveFailures(username, now).length >= MAX_FAILED_ATTEMPTS) {
      return send(res, 429, {
        error: 'Terlalu banyak percobaan login gagal. Coba lagi nanti.'
      });
    }

    const users = loadUsers();
    const user = users.find((u) => u.username === username);

    // Pesan error disamakan untuk username salah dan password salah
    if (!user || !verifyPassword(password, user.passwordHash)) {
      recordFailure(username, now);
      return send(res, 401, { error: 'Username atau password salah' });
    }

    failedAttempts.delete(username);
    const token = createToken(user);

    return send(res, 200, {
      message: 'Login berhasil',
      token,
      tokenType: 'Bearer',
      expiresIn: 3600
    });
  } catch (err) {
    console.error('[Login Error]', err.message);
    return send(res, 500, { error: 'Kesalahan server' });
  }
}

module.exports = { login };
