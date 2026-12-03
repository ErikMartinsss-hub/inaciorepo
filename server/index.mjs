import express from 'express'
import { createServer } from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { rateLimit } from 'express-rate-limit'
import cookieParser from 'cookie-parser'
import multer from 'multer'
import helmet from 'helmet'
import sharp from 'sharp'
import { db, createUser, findUserByEmail, listWorks, getWorkWithPhotos, listPhotos, listGalleryPhotos, createMessage, listMessages, getMessage, updateMessageStatus, deleteMessage, serializeMessage } from './db.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.resolve(here, '..')
const PORT = Number(process.env.API_PORT || 3334)
const DIST = path.join(projectRoot, 'dist')
const UPLOAD_DIR = path.join(here, 'uploads')
const ENV_PATH = path.join(here, '.env')
const CREDENTIALS_PATH = path.join(here, 'CREDENCIAIS-ADMIN.txt')
const SESSION_COOKIE = 'ib_admin_session'

fs.mkdirSync(UPLOAD_DIR, { recursive: true })
try { process.loadEnvFile?.(ENV_PATH) } catch { /* arquivo opcional */ }

function readEnvValue(key) {
  const line = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/).find((item) => item.startsWith(`${key}=`)) : undefined
  return line?.slice(key.length + 1)
}

function writeEnvValues(values) {
  const lines = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8').trimEnd().split(/\r?\n/).filter(Boolean) : []
  for (const [key, value] of Object.entries(values)) {
    const index = lines.findIndex((line) => line.startsWith(`${key}=`))
    const next = `${key}=${value}`
    if (index >= 0) lines[index] = next
    else lines.push(next)
  }
  fs.writeFileSync(ENV_PATH, `${lines.join('\n')}\n`, { mode: 0o600 })
}

let jwtSecret = process.env.JWT_SECRET || readEnvValue('JWT_SECRET')
if (!jwtSecret) {
  jwtSecret = crypto.randomBytes(48).toString('hex')
  writeEnvValues({ JWT_SECRET: jwtSecret })
}

let adminEmail = (process.env.ADMIN_EMAIL || readEnvValue('ADMIN_EMAIL') || 'admin@inaciobombas.local').toLowerCase()
let adminName = process.env.ADMIN_NAME || readEnvValue('ADMIN_NAME') || 'Inácio Bombas (Admin)'
let adminPassword = process.env.ADMIN_PASSWORD || readEnvValue('ADMIN_PASSWORD')
if (!adminPassword && !findUserByEmail(adminEmail)) {
  adminPassword = crypto.randomBytes(18).toString('base64url')
  writeEnvValues({ ADMIN_EMAIL: adminEmail, ADMIN_NAME: adminName, ADMIN_PASSWORD: adminPassword })
}

const app = express()
const server = createServer(app)
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false, message: { error: 'Muitas tentativas. Aguarde 15 minutos.' } })
const contactLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 6, standardHeaders: true, legacyHeaders: false, message: { error: 'Muitas mensagens em sequência. Aguarde alguns minutos ou chame no WhatsApp.' } })
const passwordLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false, message: { error: 'Muitas tentativas. Aguarde 15 minutos.' } })
const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 180, standardHeaders: true, legacyHeaders: false })
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024, files: 8 } })

app.disable('x-powered-by')
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }))
app.use(cookieParser())
app.use(express.json({ limit: '256kb' }))
app.use(apiLimiter)

// Allow client to send credentials
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Credentials', 'true')
  next()
})

function error(res, status, message) {
  return res.status(status).json({ error: message })
}

function getSessionUser(req) {
  const token = req.cookies?.[SESSION_COOKIE]
  if (!token) return null
  try {
    const payload = jwt.verify(token, jwtSecret)
    const row = db.prepare('SELECT id, name, email, role, token_version FROM users WHERE id = ?').get(Number(payload.sub))
    if (!row) return null
    // Revogação: tokens emitidos antes da troca de senha (token_version antigo) deixam de valer.
    if (Number(payload.tv ?? 0) !== Number(row.token_version ?? 0)) return null
    return { id: row.id, name: row.name, email: row.email, role: row.role }
  } catch {
    return null
  }
}

function setSessionCookie(res, user, tokenVersion) {
  const token = jwt.sign({ role: user.role, tv: tokenVersion }, jwtSecret, { expiresIn: '8h', subject: String(user.id) })
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.COOKIE_SECURE === '1',
    maxAge: 8 * 60 * 60 * 1000,
    path: '/',
  })
}

function requireAuth(req, res, next) {
  const user = getSessionUser(req)
  if (!user || user.role !== 'admin') return error(res, 401, 'Faça login como administrador para continuar.')
  req.admin = user
  return next()
}

function safeOrigin(req, res, next) {
  const origin = req.headers.origin
  if (!origin) return next()

  // Origens permitidas em desenvolvimento (Vite dev server)
  const allowedDevOrigins = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ]

  if (allowedDevOrigins.includes(origin)) return next()

  try {
    const originUrl = new URL(origin)
    const requestHost = (req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase()
    const requestProtocol = (req.headers['x-forwarded-proto'] || req.protocol).split(',')[0].trim()
    if (originUrl.host.toLowerCase() !== requestHost || originUrl.protocol !== `${requestProtocol}:`) {
      return error(res, 403, 'Origem não permitida.')
    }
    return next()
  } catch {
    return error(res, 403, 'Origem não permitida.')
  }
}

function adminMutation(req, res, next) {
  return safeOrigin(req, res, () => requireAuth(req, res, next))
}

const auth = express.Router()
auth.post('/login', loginLimiter, async (req, res) => {
  const { email, password } = req.body ?? {}
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) return error(res, 400, 'Informe e-mail e senha.')
  const user = findUserByEmail(email.trim().toLowerCase())
  const valid = user ? await bcrypt.compare(password, user.password_hash) : false
  if (!valid) return error(res, 401, 'E-mail ou senha incorretos.')
  setSessionCookie(res, user, Number(user.token_version ?? 0))
  return res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } })
})
auth.post('/logout', safeOrigin, (_req, res) => {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === '1', path: '/' })
  return res.json({ ok: true })
})
auth.get('/me', (req, res) => {
  const user = getSessionUser(req)
  if (!user || user.role !== 'admin') return error(res, 401, 'Não autenticado.')
  return res.json({ user })
})
// Trocar a senha do admin: exige sessão válida + origem segura + senha atual.
auth.post('/password', passwordLimiter, safeOrigin, requireAuth, async (req, res) => {
  const { currentPassword, newPassword } = req.body ?? {}
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') return error(res, 400, 'Informe a senha atual e a nova senha.')
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.admin.id)
  if (!user) return error(res, 401, 'Não autenticado.')
  const valid = await bcrypt.compare(currentPassword, user.password_hash)
  if (!valid) return error(res, 401, 'Senha atual incorreta.')
  if (newPassword.length < 8) return error(res, 422, 'A nova senha precisa ter pelo menos 8 caracteres.')
  if (newPassword.length > 200) return error(res, 422, 'A nova senha é muito longa.')
  if (newPassword === currentPassword) return error(res, 422, 'A nova senha deve ser diferente da senha atual.')
  const passwordHash = await bcrypt.hash(newPassword, 12)
  // token_version +1 invalida todas as sessões já emitidas (inclusive em outros aparelhos).
  db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?').run(passwordHash, user.id)
  const tokenVersion = Number(db.prepare('SELECT token_version FROM users WHERE id = ?').get(user.id)?.token_version ?? 0)
  // Reemite a sessão atual com a nova versão, mantendo este aparelho conectado.
  setSessionCookie(res, user, tokenVersion)
  return res.json({ ok: true })
})
app.use('/api/auth', auth)

function ensureAdmin() {
  if (findUserByEmail(adminEmail)) return
  if (!adminPassword) {
    throw new Error(`Admin ainda não foi configurado. Defina ADMIN_EMAIL e ADMIN_PASSWORD no arquivo ${ENV_PATH}.`)
  }
  const passwordHash = bcrypt.hashSync(adminPassword, 12)
  createUser({ name: adminName, email: adminEmail, passwordHash, role: 'admin' })
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    fs.writeFileSync(CREDENTIALS_PATH,
      `Acesso inicial do painel — Inácio Bombas\n\nURL local: http://localhost:${PORT}/login\nE-mail: ${adminEmail}\nSenha: ${adminPassword}\n\nGuarde esta senha em local seguro e apague este arquivo depois de salvá-la.\nNão envie estas credenciais por WhatsApp ou chat.\n`,
      { mode: 0o600 },
    )
    console.log(`[api] Credencial inicial gerada em ${CREDENTIALS_PATH}`)
  }
}

const workFields = (body) => ({
  title: typeof body?.title === 'string' ? body.title.trim().slice(0, 120) : '',
  service: typeof body?.service === 'string' ? body.service.trim().slice(0, 80) : '',
  description: typeof body?.description === 'string' ? body.description.trim().slice(0, 1600) : '',
  workDate: typeof body?.workDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.workDate) ? body.workDate : null,
  location: typeof body?.location === 'string' ? body.location.trim().slice(0, 100) : null,
  published: body?.published === true,
})

app.get('/api/health', (_req, res) => res.json({ ok: true, database: 'sqlite' }))
app.get('/api/works', (_req, res) => res.json({ works: listWorks({ publishedOnly: true }).filter((work) => work.photos.length > 0) }))
// Galeria pública: todas as fotos enviadas pelo admin, mesmo de obras não publicadas.
app.get('/api/gallery', (_req, res) => res.json({ photos: listGalleryPhotos() }))

const MESSAGE_STATUSES = new Set(['novo', 'lido', 'respondido'])
const cleanText = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '')

app.post('/api/contact', contactLimiter, (req, res) => {
  const body = req.body ?? {}
  // Campo-armadilha invisível: se vier preenchido, é robô. Responde ok e não grava.
  if (cleanText(body.website, 120)) return res.status(201).json({ ok: true })

  const name = cleanText(body.name, 120)
  const phone = cleanText(body.phone, 40).replace(/\D/g, '')
  const service = cleanText(body.service, 80)
  const city = cleanText(body.city, 120)
  const details = cleanText(body.details, 2000)

  if (name.length < 2) return error(res, 422, 'Informe seu nome.')
  if (phone.length < 10 || phone.length > 13) return error(res, 422, 'Informe o WhatsApp com DDD.')

  createMessage({ name, phone, service, city, details })
  return res.status(201).json({ ok: true })
})

app.get('/api/admin/works', requireAuth, (_req, res) => res.json({ works: listWorks() }))
app.get('/api/admin/messages', requireAuth, (_req, res) => res.json({ messages: listMessages() }))

app.patch('/api/admin/messages/:id', adminMutation, (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isSafeInteger(id) || !getMessage(id)) return error(res, 404, 'Mensagem não encontrada.')
  const status = req.body?.status
  if (!MESSAGE_STATUSES.has(status)) return error(res, 422, 'Status inválido.')
  return res.json({ message: serializeMessage(updateMessageStatus(id, status)) })
})

app.delete('/api/admin/messages/:id', adminMutation, (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isSafeInteger(id) || !getMessage(id)) return error(res, 404, 'Mensagem não encontrada.')
  deleteMessage(id)
  return res.json({ ok: true })
})

app.post('/api/admin/works', adminMutation, (req, res) => {
  const fields = workFields(req.body)
  if (!fields.title || !fields.service) return error(res, 422, 'Título e tipo de serviço são obrigatórios.')
  const result = db.prepare('INSERT INTO works (title, service, description, work_date, location, published) VALUES (?, ?, ?, ?, ?, ?)')
    .run(fields.title, fields.service, fields.description, fields.workDate, fields.location, fields.published ? 1 : 0)
  return res.status(201).json({ work: getWorkWithPhotos(Number(result.lastInsertRowid)) })
})

app.patch('/api/admin/works/:id', adminMutation, (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isSafeInteger(id) || !getWorkWithPhotos(id)) return error(res, 404, 'Trabalho não encontrado.')
  const fields = workFields(req.body)
  if (!fields.title || !fields.service) return error(res, 422, 'Título e tipo de serviço são obrigatórios.')
  db.prepare(`UPDATE works SET title = ?, service = ?, description = ?, work_date = ?, location = ?, published = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(fields.title, fields.service, fields.description, fields.workDate, fields.location, fields.published ? 1 : 0, id)
  return res.json({ work: getWorkWithPhotos(id) })
})

async function removePhotoFile(file) {
  if (!/^[\w.-]+\.webp$/.test(file)) return
  try { await fs.promises.unlink(path.join(UPLOAD_DIR, file)) } catch { /* arquivo ausente */ }
}

app.delete('/api/admin/works/:id', adminMutation, async (req, res) => {
  const id = Number(req.params.id)
  const work = getWorkWithPhotos(id)
  if (!work) return error(res, 404, 'Trabalho não encontrado.')
  for (const photo of work.photos) {
    await removePhotoFile(path.basename(photo.url))
    await removePhotoFile(path.basename(photo.thumb))
  }
  db.prepare('DELETE FROM photos WHERE work_id = ?').run(id)
  db.prepare('DELETE FROM works WHERE id = ?').run(id)
  return res.json({ ok: true })
})

app.post('/api/admin/works/:id/photos', adminMutation, (req, res, next) => {
  upload.array('photos', 8)(req, res, (err) => err ? next(err) : next())
}, async (req, res) => {
  const workId = Number(req.params.id)
  const work = getWorkWithPhotos(workId)
  if (!work) return error(res, 404, 'Trabalho não encontrado.')
  const files = Array.isArray(req.files) ? req.files : []
  if (!files.length) return error(res, 400, 'Selecione pelo menos uma foto.')
  const alt = typeof req.body?.alt === 'string' && req.body.alt.trim() ? req.body.alt.trim().slice(0, 200) : work.title
  const createdFiles = []
  try {
    for (const file of files) {
      const source = sharp(file.buffer, { limitInputPixels: 40_000_000 }).rotate()
      const metadata = await source.metadata()
      if (!metadata.width || !metadata.height || !['jpeg', 'png', 'webp', 'avif', 'tiff', 'heif'].includes(metadata.format || '')) throw new Error('Formato de imagem não reconhecido.')
      const [full, thumb] = await Promise.all([
        sharp(file.buffer, { limitInputPixels: 40_000_000 }).rotate().resize({ width: 1800, withoutEnlargement: true }).webp({ quality: 84 }).toBuffer(),
        sharp(file.buffer, { limitInputPixels: 40_000_000 }).rotate().resize({ width: 720, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer(),
      ])
      const token = `${Date.now()}-${crypto.randomBytes(5).toString('hex')}`
      const fullName = `work-${workId}-${token}.webp`
      const thumbName = `work-${workId}-${token}-thumb.webp`
      await Promise.all([
        fs.promises.writeFile(path.join(UPLOAD_DIR, fullName), full, { flag: 'wx' }),
        fs.promises.writeFile(path.join(UPLOAD_DIR, thumbName), thumb, { flag: 'wx' }),
      ])
      createdFiles.push(fullName, thumbName)
      const position = listPhotos(workId).length
      db.prepare('INSERT INTO photos (work_id, file, thumb, alt, position) VALUES (?, ?, ?, ?, ?)').run(workId, fullName, thumbName, alt, position)
    }
  } catch (err) {
    for (const file of createdFiles) await removePhotoFile(file)
    return error(res, 400, err instanceof Error ? `Falha no upload: ${err.message}` : 'Não foi possível processar essa imagem.')
  }
  return res.status(201).json({ work: getWorkWithPhotos(workId) })
})

app.delete('/api/admin/photos/:id', adminMutation, async (req, res) => {
  const id = Number(req.params.id)
  const photo = db.prepare('SELECT * FROM photos WHERE id = ?').get(id)
  if (!photo) return error(res, 404, 'Foto não encontrada.')
  await removePhotoFile(photo.file)
  await removePhotoFile(photo.thumb)
  db.prepare('DELETE FROM photos WHERE id = ?').run(id)
  return res.json({ ok: true })
})

app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d', immutable: true, fallthrough: false }))
app.use('/assets', express.static(path.join(DIST, 'assets'), { maxAge: '1y', immutable: true }))
app.use(express.static(DIST, { index: false, maxAge: '1h' }))

app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) return error(res, 400, err.code === 'LIMIT_FILE_SIZE' ? 'Cada foto pode ter no máximo 12 MB.' : 'Envie no máximo 8 fotos por vez.')
  console.error('[api] erro', err)
  return error(res, 500, 'Erro interno. Tente novamente.')
})

app.get('/{*splat}', (req, res) => {
  if (req.path.startsWith('/api/')) return error(res, 404, 'Rota não encontrada.')
  const index = path.join(DIST, 'index.html')
  if (!fs.existsSync(index)) return error(res, 503, 'Execute npm run build antes de abrir o site pelo servidor.')
  res.setHeader('Cache-Control', 'no-cache')
  return res.sendFile(index)
})

ensureAdmin()
server.listen(PORT, '127.0.0.1', () => console.log(`[api] Site e painel local em http://localhost:${PORT}`))

export { app, server, db }
