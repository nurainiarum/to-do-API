'use strict';

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');

const filePath = (name) => path.join(DATA_DIR, `${name}.json`);

/**
 * Membaca array data dari file JSON di folder data/.
 * Mengembalikan array kosong jika file belum tersedia.
 */
exports.read = (name) => {
  try {
    return JSON.parse(fs.readFileSync(filePath(name), 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
};

/**
 * Menulis data ke file JSON di folder data/ dengan format rapi.
 */
exports.write = (name, data) => {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(filePath(name), JSON.stringify(data, null, 2), 'utf8');
};
