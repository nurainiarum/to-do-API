
'use strict';

const https = require('https');
const store = require('../store');
const { send, readBody } = require('../http-utils');
const {
  VALID_PRIORITIES,
  extractDeadlineDate,
  validateTask,
} = require('../validate');
const { V1_HEADERS, toV1, toV2Task, wrapV2 } = require('../versions');

function generateId() {
  return `task-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}

// Memeriksa kepemilikan task
function isOwner(task, ctx) {
  return task.ownerId === ctx.userId;
}

// Admin dapat mengakses semua task.
// Mahasiswa hanya dapat mengakses task miliknya.
function canAccessTask(task, ctx) {
  return ctx.role === 'admin' || isOwner(task, ctx);
}

function forbidden(res) {
  return send(res, 403, { error: 'Kamu tidak memiliki akses ke tugas ini' });
}

function fetchHolidays(year) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'date.nager.at',
      path: `/api/v3/PublicHolidays/${year}/ID`,
      method: 'GET',
      headers: { Accept: 'application/json' },
    };

    const req = https.request(options, (res) => {
      let raw = '';
      res.on('data', (chunk) => (raw += chunk));
      res.on('end', () => {
        try {
          resolve(JSON.parse(raw));
        } catch {
          reject(new Error('Gagal mem-parse respons Nager.Date'));
        }
      });
    });

    req.on('error', reject);
    req.setTimeout(7000, () => {
      req.destroy(new Error('Timeout menghubungi Nager.Date'));
    });
    req.end();
  });
}

// Mengambil daftar task sesuai role dan filter
function filterTasks(req, ctx) {
  const urlObj = new URL(req.url, 'http://localhost');
  const status = urlObj.searchParams.get('status');
  const priority = urlObj.searchParams.get('priority');
  const courseId = urlObj.searchParams.get('courseId');

  let result = store.read('tasks');

  if (ctx.role !== 'admin') {
    result = result.filter((t) => isOwner(t, ctx));
  }

  if (status) result = result.filter((t) => t.status === status);
  if (priority) result = result.filter((t) => t.priority === priority);
  if (courseId) {
    result = result.filter((t) => String(t.courseId) === String(courseId));
  }

  return {
    result,
    filters: {
      status: status || null,
      priority: priority || null,
      courseId: courseId || null,
    },
  };
}

// Daftar task versi V1
exports.listV1 = async (req, res, params, ctx) => {
  const { result, filters } = filterTasks(req, ctx);
  const v1Data = result.map(toV1);

  return send(
    res,
    200,
    {
      success: true,
      total: v1Data.length,
      filters: {
        status: filters.status,
        priority: filters.priority,
      },
      data: v1Data,
    },
    V1_HEADERS
  );
};

// Detail task versi V1
exports.getByIdV1 = async (req, res, params, ctx) => {
  const task = store.read('tasks').find((t) => t.id === params.id);

  if (!task) {
    return send(
      res,
      404,
      { error: `Tugas dengan id '${params.id}' tidak ditemukan` },
      V1_HEADERS
    );
  }

  if (!canAccessTask(task, ctx)) return forbidden(res);

  return send(res, 200, { success: true, data: toV1(task) }, V1_HEADERS);
};

// Daftar task versi V2
exports.list = async (req, res, params, ctx) => {
  const { result, filters } = filterTasks(req, ctx);
  const v2Data = result.map(toV2Task);

  return send(
    res,
    200,
    wrapV2(v2Data, {
      total: v2Data.length,
      filters,
    })
  );
};

// Detail task versi V2
exports.getById = async (req, res, params, ctx) => {
  const task = store.read('tasks').find((t) => t.id === params.id);

  if (!task) {
    return send(res, 404, {
      error: `Tugas dengan id '${params.id}' tidak ditemukan`,
    });
  }

  if (!canAccessTask(task, ctx)) return forbidden(res);

  return send(res, 200, wrapV2(toV2Task(task)));
};

// Informasi hari libur berdasarkan deadline
exports.deadlineInfo = async (req, res, params, ctx) => {
  const task = store.read('tasks').find((t) => t.id === params.id);

  if (!task) {
    return send(res, 404, {
      error: `Tugas dengan id '${params.id}' tidak ditemukan`,
    });
  }

  if (!canAccessTask(task, ctx)) return forbidden(res);

  const dateStr = extractDeadlineDate(task.deadline);

  if (!dateStr) {
    return send(
      res,
      200,
      wrapV2({
        task: { id: task.id, title: task.title },
        message: 'Tugas ini tidak memiliki deadline yang ditentukan',
        holidayInfo: null,
      })
    );
  }

  const deadlineDate = new Date(dateStr);
  const year = deadlineDate.getFullYear();

  let holidays;

  try {
    holidays = await fetchHolidays(year);
  } catch (err) {
    return send(
      res,
      200,
      wrapV2({
        task: { id: task.id, title: task.title, deadline: dateStr },
        holidayInfo: null,
        warning: `Tidak dapat mengambil data hari libur: ${err.message}`,
        source: 'Nager.Date Public Holiday API (date.nager.at)',
      })
    );
  }

  const match = holidays.find((h) => h.date === dateStr);
  const deadlineMs = deadlineDate.getTime();

  const nearbyHolidays = holidays
    .map((h) => ({
      ...h,
      diff: Math.abs(new Date(h.date).getTime() - deadlineMs),
    }))
    .sort((a, b) => a.diff - b.diff)
    .slice(0, 3)
    .map(({ diff, ...rest }) => rest);

  return send(
    res,
    200,
    wrapV2({
      task: {
        id: task.id,
        title: task.title,
        deadline: dateStr,
        status: task.status,
      },
      isHoliday: Boolean(match),
      holidayName: match ? match.localName : null,
      warning: match
        ? `Deadline jatuh pada hari libur nasional: ${match.localName}`
        : null,
      nearbyHolidaysIndonesia: nearbyHolidays,
      source: `Nager.Date Public Holiday API — Hari Libur Nasional Indonesia ${year}`,
    })
  );
};

// Membuat task baru
exports.create = async (req, res, params, ctx) => {
  let body;

  try {
    body = await readBody(req);
  } catch {
    return send(res, 400, { error: 'JSON tidak valid' });
  }

  const errors = validateTask(body, false);

  if (errors.length) {
    return send(res, 400, { error: errors.join('; ') });
  }

  const course = store.read('courses').find(
    (c) => String(c.id) === String(body.courseId)
  );

  if (!course) {
    return send(res, 404, { error: 'Course tidak ditemukan' });
  }

  const tasks = store.read('tasks');
  const now = new Date().toISOString();

  const newTask = {
    id: generateId(),
    courseId: course.id,
    ownerId: ctx.userId,
    title: body.title.trim(),
    description:
      typeof body.description === 'string' ? body.description.trim() : '',
    priority: VALID_PRIORITIES.includes(body.priority)
      ? body.priority
      : 'medium',
    status: body.status || 'pending',
    deadline: extractDeadlineDate(body.deadline),
    tags: Array.isArray(body.tags) ? body.tags : [],
    createdAt: now,
    updatedAt: now,
  };

  tasks.push(newTask);
  store.write('tasks', tasks);

  return send(
    res,
    201,
    wrapV2(toV2Task(newTask), { message: 'Tugas berhasil dibuat' }),
    { Location: `/v2/tasks/${newTask.id}` }
  );
};

// Memperbarui task
exports.update = async (req, res, params, ctx) => {
  let body;

  try {
    body = await readBody(req);
  } catch {
    return send(res, 400, { error: 'JSON tidak valid' });
  }

  const tasks = store.read('tasks');
  const index = tasks.findIndex((t) => t.id === params.id);

  if (index === -1) {
    return send(res, 404, {
      error: `Tugas dengan id '${params.id}' tidak ditemukan`,
    });
  }

  const current = tasks[index];

  if (!canAccessTask(current, ctx)) return forbidden(res);

  const errors = validateTask(body, true);

  if (errors.length) {
    return send(res, 400, { error: errors.join('; ') });
  }

  let nextCourseId = current.courseId;

  if (body.courseId !== undefined) {
    const course = store.read('courses').find(
      (c) => String(c.id) === String(body.courseId)
    );

    if (!course) {
      return send(res, 404, { error: 'Course tidak ditemukan' });
    }

    nextCourseId = course.id;
  }

  tasks[index] = {
    ...current,
    courseId: nextCourseId,
    title: body.title !== undefined ? body.title.trim() : current.title,
    description:
      body.description !== undefined && typeof body.description === 'string'
        ? body.description.trim()
        : current.description,
    priority: body.priority !== undefined ? body.priority : current.priority,
    status: body.status !== undefined ? body.status : current.status,
    deadline:
      body.deadline !== undefined
        ? extractDeadlineDate(body.deadline)
        : current.deadline,
    tags: body.tags !== undefined ? body.tags : current.tags,
    updatedAt: new Date().toISOString(),
  };

  store.write('tasks', tasks);

  return send(
    res,
    200,
    wrapV2(toV2Task(tasks[index]), {
      message: 'Tugas berhasil diperbarui',
    })
  );
};

// Menghapus task (akses admin dibatasi oleh middleware dan access.js)
exports.remove = async (req, res, params) => {
  const tasks = store.read('tasks');
  const index = tasks.findIndex((t) => t.id === params.id);

  if (index === -1) {
    return send(res, 404, {
      error: `Tugas dengan id '${params.id}' tidak ditemukan`,
    });
  }

  const [deleted] = tasks.splice(index, 1);
  store.write('tasks', tasks);

  return send(
    res,
    200,
    wrapV2(toV2Task(deleted), {
      message: 'Tugas berhasil dihapus',
    })
  );
};
