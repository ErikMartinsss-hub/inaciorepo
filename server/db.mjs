import { DatabaseSync } from 'node:sqlite'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
export const db = new DatabaseSync(join(here, 'data.db'))

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'admin',
    token_version INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS works (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    service TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    work_date TEXT,
    location TEXT,
    published INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    work_id INTEGER NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    file TEXT NOT NULL,
    thumb TEXT NOT NULL,
    alt TEXT NOT NULL DEFAULT '',
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    service TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'novo',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_photos_work ON photos(work_id);
  CREATE INDEX IF NOT EXISTS idx_works_published ON works(published, work_date);
  CREATE INDEX IF NOT EXISTS idx_messages_status ON messages(status, created_at);
`)

// Migração: bancos criados antes da troca de senha não têm a coluna.
{
  const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name)
  if (!userCols.includes('token_version')) {
    db.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0')
  }
}

export const userCount = () => db.prepare('SELECT COUNT(*) AS n FROM users').get().n

export function createUser({ name, email, passwordHash, role = 'admin' }) {
  return db.prepare(
    'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)'
  ).run(name, email, passwordHash, role)
}

export const findUserByEmail = (email) =>
  db.prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(email)

export const findUserById = (id) =>
  db.prepare('SELECT id, name, email, role, created_at FROM users WHERE id = ?').get(id)

export function serializeWork(row, photos) {
  return {
    id: row.id,
    title: row.title,
    service: row.service,
    description: row.description,
    workDate: row.work_date,
    location: row.location,
    published: !!row.published,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    photos: photos.map((p) => ({
      id: p.id,
      url: `/uploads/${p.file}`,
      thumb: `/uploads/${p.thumb}`,
      alt: p.alt,
      position: p.position,
    })),
  }
}

export function listWorks({ publishedOnly = false } = {}) {
  const works = db.prepare(
    `SELECT * FROM works ${publishedOnly ? 'WHERE published = 1' : ''}
     ORDER BY ${publishedOnly ? 'COALESCE(work_date, created_at) DESC, id DESC' : 'updated_at DESC, id DESC'}`
  ).all()
  const photos = db.prepare('SELECT * FROM photos ORDER BY work_id, position, id').all()
  const byWork = new Map()
  for (const photo of photos) {
    if (!byWork.has(photo.work_id)) byWork.set(photo.work_id, [])
    byWork.get(photo.work_id).push(photo)
  }
  return works.map((w) => serializeWork(w, byWork.get(w.id) || []))
}

export const getWork = (id) => db.prepare('SELECT * FROM works WHERE id = ?').get(id)

export function getWorkWithPhotos(id) {
  const row = getWork(id)
  if (!row) return null
  const photos = db.prepare('SELECT * FROM photos WHERE work_id = ? ORDER BY position, id').all(id)
  return serializeWork(row, photos)
}

export const listPhotos = (workId) =>
  db.prepare('SELECT * FROM photos WHERE work_id = ? ORDER BY position, id').all(workId)

// Fotos enviadas no painel, independente da obra estar publicada.
export function listGalleryPhotos(limit = 60) {
  return db.prepare('SELECT id, file, thumb, alt FROM photos ORDER BY id DESC LIMIT ?').all(limit)
    .map((p) => ({
      id: p.id,
      url: `/uploads/${p.file}`,
      thumb: `/uploads/${p.thumb}`,
      alt: p.alt,
    }))
}

export function serializeMessage(row) {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    service: row.service,
    city: row.city,
    details: row.details,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function createMessage({ name, phone, service, city, details }) {
  return db.prepare(
    'INSERT INTO messages (name, phone, service, city, details) VALUES (?, ?, ?, ?, ?)'
  ).run(name, phone, service, city, details)
}

export const listMessages = () =>
  db.prepare(`SELECT * FROM messages
    ORDER BY CASE status WHEN 'novo' THEN 0 WHEN 'lido' THEN 1 ELSE 2 END, created_at DESC, id DESC`)
    .all()
    .map(serializeMessage)

export const getMessage = (id) => db.prepare('SELECT * FROM messages WHERE id = ?').get(id)

export function updateMessageStatus(id, status) {
  db.prepare(`UPDATE messages SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(status, id)
  return getMessage(id)
}

export const deleteMessage = (id) => db.prepare('DELETE FROM messages WHERE id = ?').run(id)

export const countNewMessages = () =>
  db.prepare(`SELECT COUNT(*) AS n FROM messages WHERE status = 'novo'`).get().n

