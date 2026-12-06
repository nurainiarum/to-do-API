'use strict';

const http = require('http');
const { send } = require('./src/http-utils');
const router = require('./src/router');
require('./src/routes');

const PORT = process.env.PORT || 3000;

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, x-api-key, Authorization',
    });
    return res.end();
  }

  const { pathname } = new URL(req.url, 'http://localhost');
  const found = router.match(req.method, pathname);

  if (!found) {
    return send(res, 404, { error: 'Endpoint tidak ditemukan' });
  }

  if (found.notAllowed) {
    return send(
      res,
      405,
      { error: 'Metode tidak diizinkan' },
      { Allow: found.allow.join(', ') }
    );
  }

  try {
    await found.handler(req, res, found.params, {});
  } catch (err) {
    console.error('[Server Error]', err.message);
    send(res, 500, { error: 'Kesalahan server' });
  }
});

module.exports = server;

if (require.main === module) {
  console.log(
    'Kelompok 1\n' +
      "1. Nur'aini Asmaningrum (F5512520081)\n" +
      '2. Muh. Zarhan Ali (F5512520087)\n' +
      '3. Dimas Maulana Yusuf (F5512520085)\n' +
      '4. Sean Christian Korompu (F5512520095)'
  );
  server.listen(PORT, () => {
    console.log(`\n  Server aktif → http://localhost:${PORT}`);
    console.log('  Tekan Ctrl+C untuk menghentikan server.\n');
  });
}
