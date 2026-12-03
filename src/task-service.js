'use strict';

const store = require('./store');
const { VALID_PRIORITIES, extractDeadlineDate, validateTask } = require('./validate');

class TaskValidationError extends Error {
  constructor(errors) {
    super(errors.join('; '));
    this.name = 'TaskValidationError';
  }
}

function generateId() {
  return `task-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}

function createTask(input, ownerId) {
  const errors = validateTask(input, false);
  if (errors.length) {
    throw new TaskValidationError(errors);
  }

  const course = store.read('courses').find((item) => String(item.id) === String(input.courseId));
  const tasks = store.read('tasks');
  const now = new Date().toISOString();
  const task = {
    id: generateId(),
    courseId: course.id,
    ownerId: ownerId || input.ownerId || 'user-mahasiswa1',
    title: input.title.trim(),
    description: typeof input.description === 'string' ? input.description.trim() : '',
    priority: VALID_PRIORITIES.includes(input.priority) ? input.priority : 'medium',
    status: input.status || 'pending',
    deadline: extractDeadlineDate(input.deadline),
    tags: Array.isArray(input.tags) ? input.tags : [],
    createdAt: now,
    updatedAt: now,
  };

  tasks.push(task);
  store.write('tasks', tasks);
  return task;
}

module.exports = { createTask, TaskValidationError };
