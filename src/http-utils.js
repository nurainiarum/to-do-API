'use strict';

/**
 * Mengirim respons JSON dengan status HTTP dan header tambahan.
 */
exports.send = (res, status, body, headers = {}) => {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    ...headers,
  });
  res.end(JSON.stringify(body, null, 2));
};

/**
 * Membaca dan mem-parse request body JSON.
 * Mengembalikan {} jika body kosong, atau menolak dengan Error('INVALID_JSON').
 */
exports.readBody = (req) =>
  new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk.toString();
    });
    req.on('end', () => {
      if (!raw || !raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
