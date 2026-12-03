import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))

// Carrega o .env antes de escolher o banco: import estático roda antes do
// corpo do index.mjs, então o loadEnvFile de lá chegaria tarde demais.
try { process.loadEnvFile?.(join(here, '.env')) } catch { /* arquivo opcional */ }

// Em produção usamos o Turso (libSQL na nuvem). Sem TURSO_DATABASE_URL,
// cai no arquivo local — mesmo dialeto SQL, então o código é o mesmo.
// Em desenvolvimento o Turso só é usado com USAR_TURSO=1, para não gravar
// dados de teste no banco de produção sem querer (os scripts de migração ligam).
const urlTurso = process.env.TURSO_DATABASE_URL
const usarTurso = !!urlTurso && (!!process.env.VERCEL || process.env.USAR_TURSO === '1')
const url = usarTurso ? urlTurso : pathToFileURL(join(here, 'data.db')).href
export const bancoRemoto = /^(libsql|wss?|https?):/i.test(url)
// Na Vercel o disco é somente leitura: sem Turso não há banco nenhum e o
// arquivo local nem abre. O index.mjs detecta isso e responde 503 explicativo.
export const semBancoNaVercel = !!process.env.VERCEL && !bancoRemoto

// Na Vercel usamos o cliente HTTP puro, sem binário nativo.
const { createClient } = (bancoRemoto || semBancoNaVercel)
  ? await import('@libsql/client/web')
  : await import('@libsql/client')

export const db = semBancoNaVercel
  ? null
  : createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN || undefined })

const ESQUEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'admin',
    token_version INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS works (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    service TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    work_date TEXT,
    location TEXT,
    published INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    work_id INTEGER NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    file TEXT NOT NULL,
    thumb TEXT NOT NULL,
    alt TEXT NOT NULL DEFAULT '',
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    service TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'novo',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  'CREATE INDEX IF NOT EXISTS idx_photos_work ON photos(work_id)',
  'CREATE INDEX IF NOT EXISTS idx_works_published ON works(published, work_date)',
  'CREATE INDEX IF NOT EXISTS idx_messages_status ON messages(status, created_at)',
]

export async function initDb() {
  if (!bancoRemoto) {
    // Só o arquivo local aceita PRAGMA; o Turso já gerencia isso no servidor.
    await db.execute('PRAGMA journal_mode = WAL')
    await db.execute('PRAGMA foreign_keys = ON')
  }
  await db.batch(ESQUEMA)
  // Migração: bancos criados antes da troca de senha não têm a coluna.
  const colunas = (await db.execute("SELECT name FROM pragma_table_info('users')")).rows.map((c) => c.name)
  if (!colunas.includes('token_version')) {
    try { await db.execute('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0') } catch { /* outra instância já migrou */ }
  }
}

const um = async (sql, args = []) => (await db.execute({ sql, args })).rows[0] ?? null
const todos = async (sql, args = []) => (await db.execute({ sql, args })).rows
const rodar = async (sql, args = []) => {
  const resultado = await db.execute({ sql, args })
  return { changes: Number(resultado.rowsAffected), lastInsertRowid: Number(resultado.lastInsertRowid) }
}

// Fotos antigas guardam só o nome do arquivo; as novas (Blob) guardam a URL completa.
export const urlFoto = (ref) => (/^https?:\/\//i.test(ref) ? ref : `/uploads/${ref}`)

// Configurações editáveis do site. O objeto completo fica em uma única linha
// (id = 1) como JSON, então novos campos não exigem migração de esquema.
export const SITE_PADRAO = Object.freeze({
  logo: '/marca-icone.webp',
  corDestaque: '#43c9b8',
  corFundo: '#061321',
  corDourado: '#e8b45c',
  whatsapp: '5521990257367',
  telefone: '5521990257367',
  email: '',
  regiao: 'São João de Meriti — RJ',
})

export async function getSiteSettings() {
  const row = await um('SELECT data, updated_at FROM settings WHERE id = 1')
  let salvos = {}
  if (row?.data) {
    try { salvos = JSON.parse(row.data) } catch { /* JSON inválido: usa o padrão */ }
  }
  return { ...SITE_PADRAO, ...salvos, updatedAt: row?.updated_at ?? null }
}

export async function saveSiteSettings(settings) {
  const data = { ...settings }
  delete data.updatedAt
  await rodar(
    `INSERT INTO settings (id, data, updated_at) VALUES (1, ?, datetime('now'))
     ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = datetime('now')`,
    [JSON.stringify(data)]
  )
  return getSiteSettings()
}

export const userCount = async () => Number((await um('SELECT COUNT(*) AS n FROM users')).n)

export const createUser = ({ name, email, passwordHash, role = 'admin' }) =>
  rodar('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)', [name, email, passwordHash, role])

export const findUserByEmail = (email) =>
  um('SELECT * FROM users WHERE email = ? COLLATE NOCASE', [email])

export const findUserById = (id) =>
  um('SELECT id, name, email, role, created_at FROM users WHERE id = ?', [id])

export const findUserSession = (id) =>
  um('SELECT id, name, email, role, token_version FROM users WHERE id = ?', [id])

export const findUserWithHash = (id) => um('SELECT * FROM users WHERE id = ?', [id])

export async function updatePassword(id, passwordHash) {
  await rodar('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', [passwordHash, id])
  return Number((await um('SELECT token_version FROM users WHERE id = ?', [id]))?.token_version ?? 0)
}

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
      url: urlFoto(p.file),
      thumb: urlFoto(p.thumb),
      alt: p.alt,
      position: p.position,
    })),
  }
}

export async function listWorks({ publishedOnly = false } = {}) {
  const works = await todos(
    `SELECT * FROM works ${publishedOnly ? 'WHERE published = 1' : ''}
     ORDER BY ${publishedOnly ? 'COALESCE(work_date, created_at) DESC, id DESC' : 'updated_at DESC, id DESC'}`
  )
  const photos = await todos('SELECT * FROM photos ORDER BY work_id, position, id')
  const porObra = new Map()
  for (const foto of photos) {
    if (!porObra.has(foto.work_id)) porObra.set(foto.work_id, [])
    porObra.get(foto.work_id).push(foto)
  }
  return works.map((obra) => serializeWork(obra, porObra.get(obra.id) || []))
}

export const getWork = (id) => um('SELECT * FROM works WHERE id = ?', [id])

export async function getWorkWithPhotos(id) {
  const row = await getWork(id)
  if (!row) return null
  const photos = await todos('SELECT * FROM photos WHERE work_id = ? ORDER BY position, id', [id])
  return serializeWork(row, photos)
}

export const listPhotos = (workId) =>
  todos('SELECT * FROM photos WHERE work_id = ? ORDER BY position, id', [workId])

// Fotos enviadas no painel, independente da obra estar publicada.
export async function listGalleryPhotos(limit = 60) {
  return (await todos('SELECT id, file, thumb, alt FROM photos ORDER BY id DESC LIMIT ?', [limit]))
    .map((p) => ({
      id: p.id,
      url: urlFoto(p.file),
      thumb: urlFoto(p.thumb),
      alt: p.alt,
    }))
}

export async function createWork(fields) {
  return rodar(
    'INSERT INTO works (title, service, description, work_date, location, published) VALUES (?, ?, ?, ?, ?, ?)',
    [fields.title, fields.service, fields.description, fields.workDate, fields.location, fields.published ? 1 : 0]
  )
}

export const updateWork = (id, fields) =>
  rodar(
    `UPDATE works SET title = ?, service = ?, description = ?, work_date = ?, location = ?, published = ?, updated_at = datetime('now') WHERE id = ?`,
    [fields.title, fields.service, fields.description, fields.workDate, fields.location, fields.published ? 1 : 0, id]
  )

export function deleteWork(id) {
  return db.batch([
    { sql: 'DELETE FROM photos WHERE work_id = ?', args: [id] },
    { sql: 'DELETE FROM works WHERE id = ?', args: [id] },
  ])
}

export const countPhotos = async (workId) => Number((await um('SELECT COUNT(*) AS n FROM photos WHERE work_id = ?', [workId])).n)

export const createPhoto = ({ workId, file, thumb, alt, position }) =>
  rodar('INSERT INTO photos (work_id, file, thumb, alt, position) VALUES (?, ?, ?, ?, ?)', [workId, file, thumb, alt, position])

export const getPhoto = (id) => um('SELECT * FROM photos WHERE id = ?', [id])

export const deletePhoto = (id) => rodar('DELETE FROM photos WHERE id = ?', [id])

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

export const createMessage = ({ name, phone, service, city, details }) =>
  rodar('INSERT INTO messages (name, phone, service, city, details) VALUES (?, ?, ?, ?, ?)', [name, phone, service, city, details])

export async function listMessages() {
  const rows = await todos(`SELECT * FROM messages
    ORDER BY CASE status WHEN 'novo' THEN 0 WHEN 'lido' THEN 1 ELSE 2 END, created_at DESC, id DESC`)
  return rows.map(serializeMessage)
}

export const getMessage = (id) => um('SELECT * FROM messages WHERE id = ?', [id])

export async function updateMessageStatus(id, status) {
  await rodar(`UPDATE messages SET status = ?, updated_at = datetime('now') WHERE id = ?`, [status, id])
  return getMessage(id)
}

export const deleteMessage = (id) => rodar('DELETE FROM messages WHERE id = ?', [id])

export const countNewMessages = async () => Number((await um(`SELECT COUNT(*) AS n FROM messages WHERE status = 'novo'`)).n)
