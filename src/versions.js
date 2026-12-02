'use strict';

const { extractDeadlineDate } = require('./validate');

const V1_SUNSET_DATE = 'Thu, 31 Dec 2026 23:59:59 GMT';

const V1_HEADERS = {
  Sunset: V1_SUNSET_DATE,
  Deprecation: 'true',
  Link: '</v2/tasks>; rel="successor-version"',
};

/**
 * Menerjemahkan objek task internal ke bentuk data lama (/v1).
 */
function toV1(task) {
  return {
    id: task.id,
    title: task.title,
    description: task.description || '',
    priority: task.priority,
    status: task.status,
    deadline: extractDeadlineDate(task.deadline),
    tags: Array.isArray(task.tags) ? task.tags : [],
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
}

/**
 * Mengubah objek task internal menjadi bentuk /v2 dengan field deadline berupa objek.
 */
function toV2Task(task) {
  const dateStr = extractDeadlineDate(task.deadline);
  const existingObj =
    task.deadline && typeof task.deadline === 'object' ? task.deadline : null;

  return {
    ...task,
    deadline: dateStr
      ? {
          date: dateStr,
          isHoliday: existingObj ? Boolean(existingObj.isHoliday) : false,
          holidayName: existingObj ? existingObj.holidayName || null : null,
        }
      : null,
  };
}

/**
 * Membungkus payload sukses /v2 ke format standar { data, meta }.
 */
function wrapV2(data, meta = {}) {
  return {
    data,
    meta: {
      version: 'v2',
      ...meta,
    },
  };
}

module.exports = {
  V1_SUNSET_DATE,
  V1_HEADERS,
  toV1,
  toV2Task,
  wrapV2,
};
