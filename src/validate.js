'use strict';

const store = require('./store');

const VALID_PRIORITIES = ['low', 'medium', 'high'];
const VALID_STATUSES = ['pending', 'in-progress', 'done'];

/**
 * Mengekstrak string tanggal deadline dari format string (/v1) maupun objek (/v2).
 */
function extractDeadlineDate(deadline) {
  if (deadline === null || deadline === undefined) return null;
  if (typeof deadline === 'object') return deadline.date;
  return deadline;
}

/**
 * Memvalidasi payload task. Mengembalikan array pesan error (kosong berarti valid).
 */
function validateTask(input, isUpdate = false) {
  const errors = [];

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return ['Body harus berupa objek JSON'];
  }

  if (!isUpdate || input.title !== undefined) {
    if (typeof input.title !== 'string' || !input.title.trim()) {
      errors.push('title wajib berupa teks tidak kosong');
    }
  }

  if (!isUpdate || input.courseId !== undefined) {
    const courses = store.read('courses');
    const validCourse =
      input.courseId !== undefined &&
      input.courseId !== null &&
      String(input.courseId).trim() !== '' &&
      courses.some((c) => String(c.id) === String(input.courseId));
    if (!validCourse) {
      errors.push('courseId tidak ditemukan');
    }
  }

  if (input.priority !== undefined && !VALID_PRIORITIES.includes(input.priority)) {
    errors.push(`priority harus salah satu dari [${VALID_PRIORITIES.join(', ')}]`);
  }

  if (input.status !== undefined && !VALID_STATUSES.includes(input.status)) {
    errors.push(`status harus salah satu dari [${VALID_STATUSES.join(', ')}]`);
  }

  if (input.deadline !== undefined && input.deadline !== null) {
    const dateStr = extractDeadlineDate(input.deadline);
    const isValidDate =
      typeof dateStr === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(dateStr) &&
      !Number.isNaN(new Date(dateStr).getTime());
    if (!isValidDate) {
      errors.push('deadline harus berformat YYYY-MM-DD yang valid');
    }
  }

  if (input.tags !== undefined && !Array.isArray(input.tags)) {
    errors.push('tags harus berupa array');
  }

  return errors;
}

/**
 * Memvalidasi payload course. Mengembalikan array pesan error (kosong berarti valid).
 */
function validateCourse(input, isUpdate = false) {
  const errors = [];

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return ['Body harus berupa objek JSON'];
  }

  if (!isUpdate || input.kode !== undefined) {
    if (typeof input.kode !== 'string' || !input.kode.trim()) {
      errors.push('kode wajib berupa teks tidak kosong');
    }
  }

  if (!isUpdate || input.nama !== undefined) {
    if (typeof input.nama !== 'string' || !input.nama.trim()) {
      errors.push('nama wajib berupa teks tidak kosong');
    }
  }

  if (!isUpdate || input.dosen !== undefined) {
    if (typeof input.dosen !== 'string' || !input.dosen.trim()) {
      errors.push('dosen wajib berupa teks tidak kosong');
    }
  }

  if (!isUpdate || input.semester !== undefined) {
    const sem = Number(input.semester);
    if (input.semester === '' || input.semester === null || !Number.isInteger(sem) || sem < 1) {
      errors.push('semester wajib berupa bilangan bulat positif');
    }
  }

  return errors;
}

module.exports = {
  VALID_PRIORITIES,
  VALID_STATUSES,
  extractDeadlineDate,
  validateTask,
  validateCourse,
};
