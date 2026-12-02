'use strict';

const routes = [];

/**
 * Mengubah pola path (mis. /v2/tasks/:id) menjadi ekspresi reguler dan daftar nama parameter.
 */
function compile(pattern) {
  const keys = [];
  const normalized = pattern.replace(/\/$/, '') || '/';
  const re = new RegExp(
    '^' +
      normalized.replace(/:(\w+)/g, (_, key) => {
        keys.push(key);
        return '([^/]+)';
      }) +
      '$'
  );
  return { re, keys };
}

/**
 * Mendaftarkan route baru ke router.
 */
exports.add = (method, pattern, handler) => {
  routes.push({
    method: method.toUpperCase(),
    handler,
    ...compile(pattern),
  });
};

/**
 * Mencocokkan method dan pathname terhadap route terdaftar.
 * Mengembalikan { handler, params }, { notAllowed: true, allow }, atau null.
 */
exports.match = (method, pathname) => {
  const normalizedPath = pathname.replace(/\/$/, '') || '/';
  const upperMethod = method.toUpperCase();
  let pathMatched = false;
  const allow = [];

  for (const route of routes) {
    const m = normalizedPath.match(route.re);
    if (!m) continue;

    pathMatched = true;
    if (!allow.includes(route.method)) {
      allow.push(route.method);
    }

    if (route.method === upperMethod) {
      const params = {};
      route.keys.forEach((key, idx) => {
        params[key] = decodeURIComponent(m[idx + 1]);
      });
      return { handler: route.handler, params };
    }
  }

  return pathMatched ? { notAllowed: true, allow } : null;
};
