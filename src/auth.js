
'use strict';

const crypto = require('crypto');

exports.hashPassword = (password) => {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
};

exports.verifyPassword = (password, stored) => {
  try {
    const [salt, hash] = String(stored).split(':');
    if (!salt || !hash) return false;

    const test = crypto.scryptSync(password, salt, 64);
    const real = Buffer.from(hash, 'hex');

    return real.length === test.length &&
      crypto.timingSafeEqual(real, test);
  } catch {
    return false;
  }
};

const b64 = (data) =>
  Buffer.from(JSON.stringify(data)).toString('base64url');

const sign = (data) => {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET belum diatur');
  }

  return crypto.createHmac('sha256', process.env.JWT_SECRET)
    .update(data)
    .digest('base64url');
};

exports.createToken = (user) => {
  const header = b64({ alg: 'HS256', typ: 'JWT' });

  const payload = b64({
    sub: user.id,
    role: user.role,
    exp: Math.floor(Date.now() / 1000) + 3600
  });

  const data = `${header}.${payload}`;
  return `${data}.${sign(data)}`;
};

exports.verifyToken = (token) => {
  try {
    const [header, payload, signature, ...extra] =
      String(token).split('.');

    if (!header || !payload || !signature || extra.length) {
      return null;
    }

    const expected = Buffer.from(
      sign(`${header}.${payload}`),
      'base64url'
    );

    const actual = Buffer.from(signature, 'base64url');

    if (expected.length !== actual.length ||
        !crypto.timingSafeEqual(expected, actual)) {
      return null;
    }

    const decoded = JSON.parse(
      Buffer.from(payload, 'base64url').toString()
    );

    if (!decoded.sub ||
        !['admin', 'mahasiswa'].includes(decoded.role) ||
        typeof decoded.exp !== 'number' ||
        decoded.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }

    return decoded;
  } catch {
    return null;
  }
};
