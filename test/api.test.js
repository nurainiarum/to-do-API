'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { validateTask, VALID_STATUSES } = require('../src/validate');

const tasksPath = path.join(__dirname, '..', 'data', 'tasks.json');
const coursesPath = path.join(__dirname, '..', 'data', 'courses.json');

test('1. Validasi keberadaan file database tasks.json dan courses.json', () => {
  assert.equal(fs.existsSync(tasksPath), true, 'File data/tasks.json harus ada');
  assert.equal(fs.existsSync(coursesPath), true, 'File data/courses.json harus ada');
});

test('2. Validasi format data tasks.json dan courses.json adalah JSON Array yang valid', () => {
  const tasks = JSON.parse(fs.readFileSync(tasksPath, 'utf8'));
  const courses = JSON.parse(fs.readFileSync(coursesPath, 'utf8'));
  assert.equal(Array.isArray(tasks), true, 'Isi tasks.json harus berupa Array JSON');
  assert.equal(Array.isArray(courses), true, 'Isi courses.json harus berupa Array JSON');
  assert.ok(tasks.length > 0, 'Database minimal memiliki 1 data tugas');
  assert.ok(courses.length > 0, 'Database minimal memiliki 1 data mata kuliah');
});

test('3. Validasi struktur field wajib pada setiap tugas (task)', () => {
  const tasks = JSON.parse(fs.readFileSync(tasksPath, 'utf8'));
  const mandatoryFields = ['id', 'courseId', 'ownerId', 'title', 'priority', 'status'];

  for (const item of tasks) {
    for (const field of mandatoryFields) {
      assert.ok(
        item[field] !== undefined,
        `Field "${field}" wajib ada pada task: ${item.title || item.id}`
      );
    }
  }
});

test('4. Validasi aturan logika: penolakan pembuatan task tanpa title atau courseId tidak valid', () => {
  const errorsNoTitle = validateTask({ courseId: 1, priority: 'medium' });
  assert.ok(errorsNoTitle.length > 0, 'Task tanpa title tidak boleh valid');

  const errorsInvalidCourse = validateTask({ title: 'Tugas valid', courseId: 999999 });
  assert.ok(
    errorsInvalidCourse.some((e) => e.includes('courseId')),
    'Task dengan courseId yang tidak ada harus ditolak'
  );
});

test('5. Validasi nilai status task sesuai dengan enum yang diizinkan', () => {
  const tasks = JSON.parse(fs.readFileSync(tasksPath, 'utf8'));

  for (const item of tasks) {
    assert.ok(
      VALID_STATUSES.includes(item.status),
      `Status "${item.status}" pada task ID ${item.id} tidak valid`
    );
  }
});
