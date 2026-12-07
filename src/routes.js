'use strict';

const router = require('./router');
const courses = require('./handlers/courses');
const tasks = require('./handlers/tasks');
const auth = require('./handlers/auth');
const { handle: graphqlHandle } = require('./graphql');

// Endpoint Authentication
router.add('POST', '/v2/auth/login', auth.login);

// Endpoint GraphQL
router.add('POST', '/graphql', graphqlHandle);

// Endpoint /v1 (deprecated, melayani bentuk data lama + header Sunset)
router.add('GET', '/v1/tasks', tasks.listV1);
router.add('GET', '/v1/tasks/:id', tasks.getByIdV1);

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
