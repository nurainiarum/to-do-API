'use strict';

const router = require('./router');
const courses = require('./handlers/courses');
const tasks = require('./handlers/tasks');

// Endpoint utama /v2 — Courses
router.add('GET', '/v2/courses', courses.list);
router.add('GET', '/v2/courses/:id', courses.getById);
router.add('POST', '/v2/courses', courses.create);
router.add('PUT', '/v2/courses/:id', courses.update);
router.add('DELETE', '/v2/courses/:id', courses.remove);

// Endpoint utama /v2 — Tasks
router.add('GET', '/v2/tasks', tasks.list);
router.add('GET', '/v2/tasks/:id', tasks.getById);
router.add('GET', '/v2/tasks/:id/deadline-info', tasks.deadlineInfo);
router.add('POST', '/v2/tasks', tasks.create);
router.add('PUT', '/v2/tasks/:id', tasks.update);
router.add('DELETE', '/v2/tasks/:id', tasks.remove);

// Pertahankan sementara route lama untuk kompatibilitas sebelum versioning /v1
router.add('GET', '/tasks', tasks.list);
router.add('GET', '/tasks/:id', tasks.getById);
router.add('GET', '/tasks/:id/deadline-info', tasks.deadlineInfo);
router.add('POST', '/tasks', tasks.create);
router.add('PUT', '/tasks/:id', tasks.update);
router.add('DELETE', '/tasks/:id', tasks.remove);
