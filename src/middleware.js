
'use strict';

const crypto = require('crypto');
const auth = require('./auth');

const httpError = (status, message) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

exports.httpError = httpError;

exports.checkApiKey = (req) => {
  const given = Buffer.from(
    String(req.headers['x-api-key'] || '')
  );

  const real = Buffer.from(
    String(process.env.API_KEY || '')
  );

  if (!real.length ||
      given.length !== real.length ||
      !crypto.timingSafeEqual(given, real)) {
    throw httpError(401, 'API key tidak valid');
  }
};

exports.authenticate = (req) => {
  const header = req.headers['authorization'] || '';
  const token = header.startsWith('Bearer ')
    ? header.slice(7)
    : '';

  const payload = auth.verifyToken(token);

  if (!payload) {
    throw httpError(401, 'Token tidak valid atau kedaluwarsa');
  }

  return {
    userId: payload.sub,
    role: payload.role
  };
};

exports.requireRole = (ctx, roles) => {
  if (!roles.includes(ctx.role)) {
    throw httpError(403, 'Akses ditolak untuk role ini');
  }
};

