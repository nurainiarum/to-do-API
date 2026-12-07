
'use strict';

const fs = require('fs');
const path = require('path');
const { hashPassword } = require('./src/auth');

const [username, password, role] = process.argv.slice(2);

if (!username || !password || !['admin', 'mahasiswa'].includes(role)) {
  console.log('Cara penggunaan:');
  console.log('node buat-user.js <username> <password> <admin|mahasiswa>');
  process.exit(1);
}

const file = process.env.USERS_FILE || path.join(__dirname, 'data', 'users.json');

const directory = path.dirname(file);
if (!fs.existsSync(directory)) {
  fs.mkdirSync(directory, { recursive: true });
}

let users = [];

if (fs.existsSync(file)) {
  users = JSON.parse(fs.readFileSync(file, 'utf8'));
}

if (users.some((u) => u.username === username)) {
  console.log(`Username '${username}' sudah ada.`);
  process.exit(1);
}

const user = {
  id: String(Date.now()),
  username,
  passwordHash: hashPassword(password),
  role
};

users.push(user);

fs.writeFileSync(file, JSON.stringify(users, null, 2));

console.log(`Akun ${username} berhasil dibuat dengan role ${role}.`);
