'use strict';

const {
  GraphQLID,
  GraphQLInt,
  GraphQLList,
  GraphQLNonNull,
  GraphQLObjectType,
  GraphQLSchema,
  GraphQLString,
  graphql,
} = require('graphql');
const store = require('./store');
const { authenticate, requireRole } = require('./middleware');
const { createTask } = require('./task-service');
const { readBody, send } = require('./http-utils');

let CourseType;
let TaskType;

CourseType = new GraphQLObjectType({
  name: 'Course',
  fields: () => ({
    id: { type: GraphQLID },
    kode: { type: GraphQLString },
    nama: { type: GraphQLString },
    dosen: { type: GraphQLString },
    semester: { type: GraphQLInt },
    tasks: {
      type: new GraphQLList(TaskType),
      resolve: (course, _, user) =>
        store
          .read('tasks')
          .filter(
            (task) =>
              String(task.courseId) === String(course.id) &&
              (user.role === 'admin' || String(task.ownerId) === String(user.userId))
          ),
    },
  }),
});

TaskType = new GraphQLObjectType({
  name: 'Task',
  fields: () => ({
    id: { type: GraphQLID },
    courseId: { type: GraphQLID },
    ownerId: { type: GraphQLID },
    title: { type: GraphQLString },
    description: { type: GraphQLString },
    status: { type: GraphQLString },
    priority: { type: GraphQLString },
    deadline: { type: GraphQLString },
    course: {
      type: CourseType,
      resolve: (task) =>
        store.read('courses').find((course) => String(course.id) === String(task.courseId)) || null,
    },
  }),
});

const QueryType = new GraphQLObjectType({
  name: 'Query',
  fields: {
    tasks: {
      type: new GraphQLList(TaskType),
      args: { status: { type: GraphQLString } },
      resolve: (_, { status }, user) => {
        let tasks = store.read('tasks');
        if (user.role !== 'admin') {
          tasks = tasks.filter((task) => String(task.ownerId) === String(user.userId));
        }
        if (status !== undefined && status !== null) {
          tasks = tasks.filter((task) => task.status === status);
        }
        return tasks;
      },
    },
    task: {
      type: TaskType,
      args: { id: { type: new GraphQLNonNull(GraphQLID) } },
      resolve: (_, { id }, user) => {
        const task = store.read('tasks').find((item) => String(item.id) === String(id));
        if (!task || (user.role !== 'admin' && String(task.ownerId) !== String(user.userId))) {
          return null;
        }
        return task;
      },
    },
    courses: {
      type: new GraphQLList(CourseType),
      resolve: () => store.read('courses'),
    },
  },
});

const MutationType = new GraphQLObjectType({
  name: 'Mutation',
  fields: {
    createTask: {
      type: TaskType,
      args: {
        courseId: { type: new GraphQLNonNull(GraphQLID) },
        title: { type: new GraphQLNonNull(GraphQLString) },
        description: { type: GraphQLString },
        priority: { type: GraphQLString },
        status: { type: GraphQLString },
        deadline: { type: GraphQLString },
      },
      resolve: (_, args, user) => {
        requireRole(user, ['admin', 'mahasiswa']);
        return createTask(args, user.userId);
      },
    },
  },
});

const schema = new GraphQLSchema({
  query: QueryType,
  mutation: MutationType,
});

async function handle(req, res, params, ctx) {
  let body;
  try {
    body = await readBody(req);
  } catch {
    return send(res, 400, { error: 'JSON tidak valid' });
  }

  if (!body || typeof body.query !== 'string') {
    return send(res, 400, { errors: [{ message: 'Field query wajib berupa teks' }] });
  }

  if (!ctx || !ctx.userId || !ctx.role) {
    try {
      ctx = authenticate(req);
    } catch (error) {
      return send(res, error.status || 401, { errors: [{ message: error.message }] });
    }
  }

  const result = await graphql({
    schema,
    source: body.query,
    rootValue: {},
    contextValue: ctx,
    variableValues: body.variables,
    operationName: body.operationName,
  });
  return send(res, 200, result);
}

module.exports = { schema, handle };
