
'use strict';

const { send, readBody } = require('../http-utils');
const { read } = require('../store');
const { verifyPassword, createToken } = require('../auth');

async function login(req, res) {
  try {
    const body = await readBody(req);
    const { username, password } = body || {};

    if (!username || !password) {
      return send(res, 400, { error: 'Username dan password wajib diisi' });
    }

    const users = read('users');
    const user = users.find(u => u.username === username);

    if (!user || !verifyPassword(password, user.passwordHash)) {
      return send(res, 401, { error: 'Username atau password salah' });
    }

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
