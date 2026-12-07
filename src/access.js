
'use strict';

exports.rolesFor = (method, pathname) => {
  if (method === 'POST' && pathname === '/v2/auth/login') {
    return null;
  }

  if (method === 'GET' && pathname.startsWith('/v1/')) {
    return null;
  }

  if (method === 'DELETE') {
    return ['admin'];
  }

  if (pathname.startsWith('/v2/courses') && method !== 'GET') {
    return ['admin'];
  }

  return ['admin', 'mahasiswa'];
};
