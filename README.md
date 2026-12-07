# To-do Manager API — Mahasiswa Teknik Informatika Untad

RESTful & GraphQL API untuk manajemen tugas kuliah per mata kuliah bagi mahasiswa Teknik Informatika Universitas Tadulako (Untad), dilengkapi integrasi info hari libur nasional (Nager.Date) dan prakiraan cuaca Kota Palu (Open-Meteo).

> **Mata Kuliah:** Rekayasa API (F09252013) — Final Project (Sub-CPMK 5)  
> **Kelompok 1**

---

## Prasyarat

- **Node.js** versi **20** atau lebih baru (disarankan `>= 20.6` agar mendukung `--env-file`)
- **npm** versi 10 atau lebih baru

---

## Instalasi dan Menjalankan

1. Pasang dependensi (atau verifikasi lockfile):
   ```bash
   npm ci
   ```
2. Salin berkas contoh environment menjadi `.env` lalu isi nilainya (`API_KEY`, `JWT_SECRET`, `PORT`):
   ```bash
   # Linux / macOS
   cp .env.example .env

   # Windows (PowerShell / CMD)
   copy .env.example .env
   ```
3. Jalankan server API:
   ```bash
   npm start
   # atau dengan memuat .env langsung di Node 20.6+:
   node --env-file=.env server.js
   ```
   Server berjalan di `http://localhost:3000` (atau sesuai `PORT` pada `.env`).
4. Jalankan pengujian otomatis:
   ```bash
   npm test
   ```

---

## Kontrak Resource

### 1. `courses` (`data/courses.json`)
| Field | Tipe | Wajib | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `number` | Ya | Identifier unik mata kuliah |
| `kode` | `string` | Ya | Kode mata kuliah (unik), misal `F09252013` |
| `nama` | `string` | Ya | Nama mata kuliah |
| `dosen` | `string` | Ya | Nama dosen pengampu |
| `semester` | `number` | Ya | Semester perkuliahan |

### 2. `tasks` (`data/tasks.json`)
| Field | Tipe | Wajib | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `string` | Ya | Identifier unik tugas (`task-<timestamp>-<rand>`) |
| `courseId` | `number` | Ya | Referensi ke `courses.id` |
| `ownerId` | `string` | Ya | ID pemilik tugas (`users.id`) |
| `title` | `string` | Ya | Judul tugas |
| `description` | `string` | Tidak | Deskripsi detail tugas (default `""`) |
| `priority` | `string` | Tidak | `low` \| `medium` \| `high` (default `medium`) |
| `status` | `string` | Tidak | `pending` \| `in-progress` \| `done` (default `pending`) |
| `deadline` | `object \| string \| null` | Tidak | Pada `/v2`: `{ date, isHoliday, holidayName }`; pada `/v1` & penyimpanan: string `YYYY-MM-DD` atau `null` |
| `tags` | `string[]` | Tidak | Daftar tag kategori tugas |
| `createdAt` | `string` | Ya | Timestamp ISO 8601 saat dibuat |
| `updatedAt` | `string` | Ya | Timestamp ISO 8601 saat terakhir diubah |

### 3. `users` (`data/users.json` — internal, tidak di-commit ke Git)
| Field | Tipe | Keterangan |
| :--- | :--- | :--- |
| `id` | `string` | Identifier unik pengguna |
| `username` | `string` | Nama pengguna untuk login |
| `passwordHash` | `string` | Hash password dengan salt (`scrypt`) |
| `role` | `string` | Peran akses (`admin` atau `mahasiswa`) |

---

## Daftar Endpoint

### Endpoint `/v2` (Utama)
| Metode | Path | Role | Keterangan |
| :--- | :--- | :--- | :--- |
| `POST` | `/v2/auth/login` | Publik (API Key) | Login pengguna dan mengembalikan JWT token |
| `GET` | `/v2/courses` | `mahasiswa`, `admin` | Mengambil daftar semua mata kuliah |
| `GET` | `/v2/courses/:id` | `mahasiswa`, `admin` | Mengambil detail mata kuliah berdasarkan `id` |
| `POST` | `/v2/courses` | `admin` | Menambahkan mata kuliah baru (`201` + header `Location`, `409` jika `kode` bentrok) |
| `PUT` | `/v2/courses/:id` | `admin` | Memperbarui data mata kuliah |
| `DELETE` | `/v2/courses/:id` | `admin` | Menghapus mata kuliah (`200`, atau `409` jika masih dipakai oleh `tasks`) |
| `GET` | `/v2/tasks` | `mahasiswa` (milik sendiri), `admin` | Mengambil daftar tugas; mendukung filter `?status=`, `?priority=`, `?courseId=` |
| `GET` | `/v2/tasks/:id` | `mahasiswa` (milik sendiri), `admin` | Mengambil detail tugas berdasarkan `id` |
| `GET` | `/v2/tasks/:id/deadline-info` | `mahasiswa` (milik sendiri), `admin` | Info hari libur nasional (Nager.Date) dan prakiraan cuaca Palu (Open-Meteo) |
| `POST` | `/v2/tasks` | `mahasiswa`, `admin` | Membuat tugas baru (`201` + header `Location`, `400` jika `courseId` tidak ditemukan) |
| `PUT` | `/v2/tasks/:id` | `mahasiswa` (milik sendiri), `admin` | Memperbarui tugas berdasarkan `id` |
| `DELETE` | `/v2/tasks/:id` | `admin` | Menghapus tugas berdasarkan `id` (`200` JSON) |

`GET /v2/tasks/:id/deadline-info` memakai wrapper `{ data, meta }`. Di dalam `data`, `task.deadline` tetap mengikuti kontrak v2 `{ date, isHoliday, holidayName }`, sedangkan `holidayInfo` dan `weatherInfo` memuat hasil Nager.Date dan Open-Meteo. `holidayAvailable` dan `weatherInfo.available` menandakan ketersediaan layanan; `holidayInfo` bernilai `null` jika tanggal bukan hari libur atau Nager.Date tidak tersedia.

### Endpoint `/v1` (Deprecated)
Semua response `/v1` menyertakan header `Sunset: Thu, 31 Dec 2026 23:59:59 GMT`, `Deprecation: true`, dan `Link: </v2/tasks>; rel="successor-version"`.

| Metode | Path | Role | Keterangan |
| :--- | :--- | :--- | :--- |
| `GET` | `/v1/tasks` | API Key | Mengambil daftar tugas dalam format data lama (`/v1`) |
| `GET` | `/v1/tasks/:id` | API Key | Mengambil detail tugas berdasarkan `id` dalam format data lama (`/v1`) |

### Endpoint GraphQL
| Metode | Path | Role | Keterangan |
| :--- | :--- | :--- | :--- |
| `POST` | `/graphql` | `mahasiswa`, `admin` | Eksekusi query dan mutation GraphQL untuk `courses` dan `tasks` |

Seluruh query dan mutation pada `POST /graphql` wajib menyertakan `x-api-key` dan `Authorization: Bearer <token>`. Mahasiswa hanya melihat `task` miliknya, admin dapat melihat semua `task`, dan mutation `createTask` menetapkan `ownerId` otomatis dari token.

---

## Breaking Change `/v2`

Dibandingkan `/v1`, versi `/v2` menerapkan perubahan struktur respons yang tidak kompatibel ke belakang (*breaking change*):
1. **Field `deadline` berubah menjadi objek:**
   - `/v1`: `"deadline": "2026-10-29"` (string tanggal atau `null`)
   - `/v2`: `"deadline": { "date": "2026-10-29", "isHoliday": false, "holidayName": null }` (atau `null` jika tugas tidak memiliki deadline)
2. **Pembungkusan response `{ data, meta }`:**
   - `/v2` membungkus seluruh payload sukses ke dalam format `{ "data": ..., "meta": { ... } }` (misalnya `total`, `filters`, `version`), sedangkan `/v1` mempertahankan bentuk respons lama tanpa wrapper `{ data, meta }`.

### Aturan Relasi & Penghapusan Data
- Setiap pembuatan atau pembaruan `task` yang menyertakan `courseId` harus merujuk ke `id` yang valid pada `data/courses.json` (jika tidak ada, server mengembalikan `400`).
- `DELETE /v2/courses/:id` mengembalikan **`200`** jika berhasil dihapus, dan menolak dengan **`409 Conflict`** apabila masih terdapat `task` yang merujuk ke `courseId` tersebut (mencegah *orphan task*).
- `DELETE /v2/tasks/:id` mengembalikan **`200`** beserta data tugas yang dihapus.

---

## Format Error

Seluruh respons error (4xx dan 5xx) menggunakan satu format seragam beserta kode status HTTP yang sesuai:

```json
{
  "error": "pesan singkat"
}
```

---

## Header Wajib

| Header | Nilai | Keterangan |
| :--- | :--- | :--- |
| `x-api-key` | `{{apiKey}}` (diatur di `.env`) | Wajib di semua request (termasuk `POST /graphql`) |
| `Authorization` | `Bearer <token>` | Wajib untuk endpoint `/v2` selain `POST /v2/auth/login` dan wajib untuk `POST /graphql` (endpoint `GET /v1/*` cukup `x-api-key`) |

## Aturan Keamanan

- **Path login:** `POST /v2/auth/login`
- **Role:** `admin` dan `mahasiswa`
- **Masa berlaku token:** 1 jam (`3600` detik)
- **Isi payload token:** `sub` (id user), `role`, `exp` (ditandatangani HMAC-SHA256)
- **Penyimpanan password:** hash `scrypt` dengan salt acak per user (disimpan di `data/users.json`, tidak di-commit ke Git)
- **Urutan pengecekan:** API key (`401`) → rute (`404`/`405`) → token JWT (`401`) → role & kepemilikan (`403`)
- **Kepemilikan task:** `mahasiswa` hanya melihat dan mengubah task miliknya (`ownerId === userId`); `admin` dapat melihat semua task dan melakukan `DELETE` serta mengelola `courses`.

---

## Kode Status HTTP yang Dipakai

| Kode | Arti | Penggunaan |
| :--- | :--- | :--- |
| `200` | OK | `GET`, `PUT`, dan `DELETE` berhasil |
| `201` | Created | `POST` berhasil membuat resource baru (disertai header `Location`) |
| `400` | Bad Request | JSON tidak valid atau validasi input gagal (misal `title` kosong, `courseId` tidak ada) |
| `401` | Unauthorized | `x-api-key` tidak ada/salah, atau JWT token tidak valid/kedaluwarsa |
| `403` | Forbidden | Token valid tetapi role atau kepemilikan tidak berhak mengakses resource |
| `404` | Not Found | Endpoint atau resource ID tidak ditemukan |
| `405` | Method Not Allowed | Path cocok tetapi metode HTTP tidak diizinkan (disertai header `Allow`) |
| `409` | Conflict | Konflik data, misal `kode` course duplikat atau menghapus course yang masih dipakai task |

---

## Akun Uji

Akun uji tidak disimpan atau di-commit dengan password asli ke repositori (`data/users.json` diabaikan oleh `.gitignore`). Buat akun uji secara lokal menggunakan skrip `buat-user.js`:

```bash
node buat-user.js
```

Daftar akun uji yang digunakan saat pengujian lokal dan demo:

| Username | Role | Keterangan |
| :--- | :--- | :--- |
| `admin` | `admin` | Pengelola mata kuliah (`courses`) dan seluruh tugas |
| `mahasiswa1` | `mahasiswa` | Mahasiswa pengelola tugas miliknya sendiri |
| `mahasiswa2` | `mahasiswa` | Mahasiswa kedua untuk pengujian isolasi kepemilikan (403) |

---

## Struktur Folder

```text
to-do-API/
├── .github/workflows/ci.yml   # Pipeline CI GitHub Actions (npm ci + npm test)
├── console/                   # Aplikasi client console
├── data/                      # Penyimpanan data JSON (tasks.json, courses.json)
├── docs/                      # Spesifikasi OpenAPI dan dokumentasi proyek
├── postman/                   # Koleksi uji dan environment Postman / Bruno
├── src/
│   ├── store.js               # Utilitas baca/tulis berkas JSON di data/
│   ├── http-utils.js          # Helper send() JSON dan readBody()
│   ├── validate.js            # Validasi payload task dan course
│   ├── task-service.js        # Layanan pembuatan task bersama untuk REST dan GraphQL
│   ├── external.js            # Integrasi Public API Nager.Date dan Open-Meteo Palu
│   ├── graphql.js             # Schema dan handler endpoint POST /graphql
│   ├── auth.js                # Hash password (scrypt) dan JWT HMAC-SHA256
│   ├── middleware.js          # Validasi API key, authenticate, requireRole
│   ├── access.js              # Aturan role per metode dan path (rolesFor)
│   ├── router.js              # Pendaftaran route dan matching (404 & 405 Allow)
│   ├── routes.js              # Daftar seluruh endpoint API (/v1, /v2, /graphql)
│   ├── versions.js            # Transformasi toV1, wrapper wrapV2, dan header Sunset
│   └── handlers/
│       ├── auth.js            # Handler login (POST /v2/auth/login)
│       ├── courses.js         # Handler CRUD resource courses
│       └── tasks.js           # Handler CRUD resource tasks dan relasi courseId
├── test/                      # Pengujian otomatis (node --test)
│   └── fixtures/users.json    # Akun uji untuk CI tanpa data/users.json
├── buat-user.js               # Skrip CLI pembuat akun ke data/users.json
├── .env.example               # Template variabel environment (tanpa nilai rahasia)
├── .gitignore                 # Mengabaikan node_modules/, .env, dan data/users.json
├── package.json
├── README.md
└── server.js                  # Entry point HTTP server
```

---

## Alur Git

1. **Branch per fitur:** Semua pekerjaan dilakukan pada branch terpisah dari `main` (`chore/*`, `feature/*`, `fix/*`, `docs/*`). Dilarang commit langsung ke `main` setelah setup awal.
2. **Pull Request & Review:** Setiap branch diajukan melalui Pull Request ke `main` dan wajib ditinjau oleh pasangan reviewer sebelum digabung.
3. **Merge Commit:** Penggabungan PR menggunakan **Create a merge commit** (bukan squash/rebase) agar riwayat commit per anggota tetap tercatat.
4. **Konvensi Pesan Commit:** Mengikuti format Conventional Commits:
   - `feat(scope): ...` — penambahan fitur baru
   - `fix(scope): ...` — perbaikan bug
   - `refactor: ...` — restrukturisasi kode tanpa mengubah perilaku
   - `docs: ...` — pembaruan dokumentasi / README / OpenAPI
   - `test: ...` — penambahan atau pembaruan unit test
   - `chore: ...` — konfigurasi proyek, repo, atau dependensi

---

## Anggota dan Peran

| Nama | Stambuk | Bagian | Branch |
| :--- | :--- | :--- | :--- |
| Nur'aini Asmaningrum | F5512520081 | Koordinator, Setup Repo & Kontrak, Kerangka REST (`courses`, relasi, router), Versioning `/v1` & `/v2`, Rilis `v1.0.0` | `chore/setup-final-project`, `feature/rest-core`, `feature/versioning` |
| Muh. Zarhan Ali | F5512520087 | Keamanan (API Key, Auth Login, JWT/Token, Hash Password, Role & Ownership Guard), Review PR Nur'aini | `feature/auth` |
| Dimas Maulana Yusuf | F5512520085 | Integrasi Public API (Nager.Date & Open-Meteo Palu) dan GraphQL (`POST /graphql`) | `feature/public-api-graphql` |
| Sean Christian Korompu | F5512520095 | Dokumentasi OpenAPI (Swagger) `/v1` & `/v2`, Koleksi Uji & Runner (Postman/Bruno), Client Console | `feature/docs-testing` |
