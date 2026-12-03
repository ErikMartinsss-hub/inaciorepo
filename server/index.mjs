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
import {
  initDb,
  bancoRemoto,
  createWork,
  updateWork,
  deleteWork,
  createPhoto,
  getPhoto,
  deletePhoto,
  countPhotos,
  listPhotos,
  createUser,
  findUserByEmail,
  findUserSession,
  findUserWithHash,
  updatePassword,
  listWorks,
  getWorkWithPhotos,
  listGalleryPhotos,
  createMessage,
  listMessages,
  getMessage,
  updateMessageStatus,
  deleteMessage,
  serializeMessage,
  getSiteSettings,
  saveSiteSettings,
  SITE_PADRAO,
} from './db.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.resolve(here, '..')
const PORT = Number(process.env.API_PORT || 3334)
const DIST = path.join(projectRoot, 'dist')
const UPLOAD_DIR = path.join(here, 'uploads')
const ENV_PATH = path.join(here, '.env')
const CREDENTIALS_PATH = path.join(here, 'CREDENCIAIS-ADMIN.txt')
const SESSION_COOKIE = 'ib_admin_session'
// Na Vercel o disco é somente leitura e as fotos vão para o Blob.
const NA_VERCEL = !!process.env.VERCEL
// Conexões novas da Vercel usam OIDC (BLOB_STORE_ID + VERCEL_OIDC_TOKEN) em vez
// do token fixo. Aceitamos os dois: token quando existir, senão OIDC.
const BLOB_TOKEN = process.env.BLOB_READ_WRITE_TOKEN
const USA_BLOB = !!BLOB_TOKEN || (NA_VERCEL && !!process.env.BLOB_STORE_ID)

try { process.loadEnvFile?.(ENV_PATH) } catch { /* arquivo opcional */ }

if (!USA_BLOB) {
  try { fs.mkdirSync(UPLOAD_DIR, { recursive: true }) } catch { /* disco somente leitura */ }
}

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
// Na Vercel, configuração incompleta não derruba o processo: guardamos o que
// falta e respondemos 503 explicativo (ver /api/health).
const configFaltando = []
if (!jwtSecret) {
  if (NA_VERCEL) {
    configFaltando.push('JWT_SECRET')
    jwtSecret = crypto.randomBytes(48).toString('hex')
  } else {
    jwtSecret = crypto.randomBytes(48).toString('hex')
    writeEnvValues({ JWT_SECRET: jwtSecret })
  }
}

const adminEmail = (process.env.ADMIN_EMAIL || readEnvValue('ADMIN_EMAIL') || 'admin@inaciobombas.local').toLowerCase()
const adminName = process.env.ADMIN_NAME || readEnvValue('ADMIN_NAME') || 'Inácio Bombas (Admin)'
let adminPassword = process.env.ADMIN_PASSWORD || readEnvValue('ADMIN_PASSWORD')

const app = express()
const server = createServer(app)
if (NA_VERCEL) app.set('trust proxy', 1)
if (NA_VERCEL && !bancoRemoto) configFaltando.push('TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN')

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

// Configuração incompleta: responde 503 com o motivo em vez de 500 sem corpo.
// /api/health fica livre para diagnóstico.
app.use((req, res, next) => {
  if (req.path === '/api/health') return next()
  if (globalThis.__inacioBancoErro) {
    return error(res, 503, `Servidor sem configuração completa (${globalThis.__inacioBancoErro}). Veja /api/health.`)
  }
  return next()
})

async function getSessionUser(req) {
  const token = req.cookies?.[SESSION_COOKIE]
  if (!token) return null
  try {
    const payload = jwt.verify(token, jwtSecret)
    const row = await findUserSession(Number(payload.sub))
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

async function requireAuth(req, res, next) {
  const user = await getSessionUser(req)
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
  const user = await findUserByEmail(email.trim().toLowerCase())
  const valid = user ? await bcrypt.compare(password, user.password_hash) : false
  if (!valid) return error(res, 401, 'E-mail ou senha incorretos.')
  setSessionCookie(res, user, Number(user.token_version ?? 0))
  return res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } })
})
auth.post('/logout', safeOrigin, (_req, res) => {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === '1', path: '/' })
  return res.json({ ok: true })
})
auth.get('/me', async (req, res) => {
  const user = await getSessionUser(req)
  if (!user || user.role !== 'admin') return error(res, 401, 'Não autenticado.')
  return res.json({ user })
})
// Trocar a senha do admin: exige sessão válida + origem segura + senha atual.
auth.post('/password', passwordLimiter, safeOrigin, requireAuth, async (req, res) => {
  const { currentPassword, newPassword } = req.body ?? {}
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') return error(res, 400, 'Informe a senha atual e a nova senha.')
  const user = await findUserWithHash(req.admin.id)
  if (!user) return error(res, 401, 'Não autenticado.')
  const valid = await bcrypt.compare(currentPassword, user.password_hash)
  if (!valid) return error(res, 401, 'Senha atual incorreta.')
  if (newPassword.length < 8) return error(res, 422, 'A nova senha precisa ter pelo menos 8 caracteres.')
  if (newPassword.length > 200) return error(res, 422, 'A nova senha é muito longa.')
  if (newPassword === currentPassword) return error(res, 422, 'A nova senha deve ser diferente da senha atual.')
  const passwordHash = await bcrypt.hash(newPassword, 12)
  // token_version +1 invalida todas as sessões já emitidas (inclusive em outros aparelhos).
  const tokenVersion = await updatePassword(user.id, passwordHash)
  // Reemite a sessão atual com a nova versão, mantendo este aparelho conectado.
  setSessionCookie(res, user, tokenVersion)
  return res.json({ ok: true })
})
app.use('/api/auth', auth)

async function ensureAdmin() {
  if (await findUserByEmail(adminEmail)) return
  if (!adminPassword) {
    if (NA_VERCEL) {
      console.warn('[api] Nenhum admin cadastrado. Defina ADMIN_EMAIL e ADMIN_PASSWORD nas variáveis da Vercel.')
      return
    }
    adminPassword = crypto.randomBytes(18).toString('base64url')
    writeEnvValues({ ADMIN_EMAIL: adminEmail, ADMIN_NAME: adminName, ADMIN_PASSWORD: adminPassword })
  }
  const passwordHash = await bcrypt.hash(adminPassword, 12)
  try {
    await createUser({ name: adminName, email: adminEmail, passwordHash, role: 'admin' })
  } catch (err) {
    // Outra instância pode ter criado o admin ao mesmo tempo.
    if (!(await findUserByEmail(adminEmail))) throw err
    return
  }
  if (!NA_VERCEL && !fs.existsSync(CREDENTIALS_PATH)) {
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

/* ---------- configurações do site ---------- */

const COR_HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

function normalizarCor(valor) {
  const texto = String(valor ?? '').trim()
  if (!COR_HEX.test(texto)) return null
  const hex = texto.replace('#', '')
  const cheia = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex
  return `#${cheia.toLowerCase()}`
}

function luminanciaRelativa(hex) {
  const canais = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * canais[0] + 0.7152 * canais[1] + 0.0722 * canais[2]
}

function contrasteCores(a, b) {
  const la = luminanciaRelativa(a)
  const lb = luminanciaRelativa(b)
  const claro = Math.max(la, lb)
  const escuro = Math.min(la, lb)
  return (claro + 0.05) / (escuro + 0.05)
}

function normalizarWhatsApp(valor) {
  let digitos = String(valor ?? '').replace(/\D/g, '').replace(/^0+/, '')
  if (!digitos) return ''
  if (digitos.length === 10 || digitos.length === 11) digitos = `55${digitos}`
  if (digitos.length < 12 || digitos.length > 13 || !digitos.startsWith('55')) return null
  return digitos
}

function normalizarEmail(valor) {
  const texto = String(valor ?? '').trim().slice(0, 160)
  if (!texto) return ''
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(texto) ? texto : null
}

app.get('/api/site', async (_req, res) => res.json({ settings: await getSiteSettings() }))

app.get('/api/health', (_req, res) => res.json({
  ok: !globalThis.__inacioBancoErro,
  database: bancoRemoto ? 'turso' : 'sqlite',
  blob: USA_BLOB,
  faltando: globalThis.__inacioBancoErro ?? null,
}))
app.get('/api/works', async (_req, res) => res.json({ works: (await listWorks({ publishedOnly: true })).filter((work) => work.photos.length > 0) }))
// Galeria pública: todas as fotos enviadas pelo admin, mesmo de obras não publicadas.
app.get('/api/gallery', async (_req, res) => res.json({ photos: await listGalleryPhotos() }))

const MESSAGE_STATUSES = new Set(['novo', 'lido', 'respondido'])
const cleanText = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '')

app.post('/api/contact', contactLimiter, async (req, res) => {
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

  await createMessage({ name, phone, service, city, details })
  return res.status(201).json({ ok: true })
})

app.get('/api/admin/works', requireAuth, async (_req, res) => res.json({ works: await listWorks() }))
app.get('/api/admin/messages', requireAuth, async (_req, res) => res.json({ messages: await listMessages() }))
app.get('/api/admin/site', requireAuth, async (_req, res) => res.json({ settings: await getSiteSettings() }))

app.put('/api/admin/site', adminMutation, async (req, res) => {
  const body = req.body ?? {}
  const atual = await getSiteSettings()
  const escolha = (campo, padrao) => (body[campo] === undefined ? padrao : body[campo])

  const whatsapp = normalizarWhatsApp(escolha('whatsapp', atual.whatsapp))
  if (!whatsapp) return error(res, 422, 'Informe o WhatsApp com DDD (10 ou 11 dígitos).')

  const telefoneBruto = escolha('telefone', atual.telefone)
  const telefone = telefoneBruto === '' ? whatsapp : normalizarWhatsApp(telefoneBruto)
  if (!telefone) return error(res, 422, 'Informe o telefone com DDD ou deixe em branco para usar o WhatsApp.')

  const email = normalizarEmail(escolha('email', atual.email))
  if (email === null) return error(res, 422, 'Informe um e-mail válido ou deixe em branco.')

  const corDestaque = normalizarCor(escolha('corDestaque', atual.corDestaque))
  if (!corDestaque) return error(res, 422, 'Cor de destaque inválida.')
  const corFundo = normalizarCor(escolha('corFundo', atual.corFundo))
  if (!corFundo) return error(res, 422, 'Cor de fundo inválida.')
  const corDourado = normalizarCor(escolha('corDourado', atual.corDourado))
  if (!corDourado) return error(res, 422, 'Cor de detalhe inválida.')

  if (luminanciaRelativa(corFundo) > 0.35) {
    return error(res, 422, 'Escolha um fundo escuro. O site usa texto claro e precisa desse contraste.')
  }
  if (contrasteCores(corDestaque, corFundo) < 2.2) {
    return error(res, 422, 'A cor de destaque precisa contrastar com o fundo.')
  }
  if (contrasteCores(corDourado, corFundo) < 2.2) {
    return error(res, 422, 'A cor de detalhe precisa contrastar com o fundo.')
  }

  const regiao = cleanText(escolha('regiao', atual.regiao), 120) || SITE_PADRAO.regiao
  const settings = await saveSiteSettings({
    ...atual,
    corDestaque,
    corFundo,
    corDourado,
    whatsapp,
    telefone,
    email,
    regiao,
  })
  return res.json({ settings })
})

app.patch('/api/admin/messages/:id', adminMutation, async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isSafeInteger(id) || !(await getMessage(id))) return error(res, 404, 'Mensagem não encontrada.')
  const status = req.body?.status
  if (!MESSAGE_STATUSES.has(status)) return error(res, 422, 'Status inválido.')
  return res.json({ message: serializeMessage(await updateMessageStatus(id, status)) })
})

app.delete('/api/admin/messages/:id', adminMutation, async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isSafeInteger(id) || !(await getMessage(id))) return error(res, 404, 'Mensagem não encontrada.')
  await deleteMessage(id)
  return res.json({ ok: true })
})

app.post('/api/admin/works', adminMutation, async (req, res) => {
  const fields = workFields(req.body)
  if (!fields.title || !fields.service) return error(res, 422, 'Título e tipo de serviço são obrigatórios.')
  const resultado = await createWork(fields)
  return res.status(201).json({ work: await getWorkWithPhotos(resultado.lastInsertRowid) })
})

app.patch('/api/admin/works/:id', adminMutation, async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isSafeInteger(id) || !(await getWorkWithPhotos(id))) return error(res, 404, 'Trabalho não encontrado.')
  const fields = workFields(req.body)
  if (!fields.title || !fields.service) return error(res, 422, 'Título e tipo de serviço são obrigatórios.')
  await updateWork(id, fields)
  return res.json({ work: await getWorkWithPhotos(id) })
})

async function salvarImagem(nome, buffer) {
  if (USA_BLOB) {
    const { put } = await import('@vercel/blob')
    const { url } = await put(`fotos/${nome}`, buffer, {
      access: 'public',
      contentType: 'image/webp',
      ...(BLOB_TOKEN ? { token: BLOB_TOKEN } : {}),
    })
    return url
  }
  await fs.promises.writeFile(path.join(UPLOAD_DIR, nome), buffer, { flag: 'wx' })
  return nome
}

async function removePhotoFile(ref) {
  if (/^https?:\/\//i.test(ref)) {
    if (!USA_BLOB) return
    try {
      const { del } = await import('@vercel/blob')
      await del(ref, BLOB_TOKEN ? { token: BLOB_TOKEN } : undefined)
    } catch { /* já removida */ }
    return
  }
  if (!/^[\w.-]+\.webp$/.test(ref)) return
  try { await fs.promises.unlink(path.join(UPLOAD_DIR, ref)) } catch { /* arquivo ausente */ }
}

// O logo pode ser uma URL do Blob ou um arquivo local em /uploads.
async function removeLogoFile(ref) {
  if (!ref || ref === SITE_PADRAO.logo) return
  if (/^https?:\/\//i.test(ref)) {
    if (!USA_BLOB) return
    try {
      const { del } = await import('@vercel/blob')
      await del(ref, BLOB_TOKEN ? { token: BLOB_TOKEN } : undefined)
    } catch { /* já removido */ }
    return
  }
  if (!ref.startsWith('/uploads/')) return
  const nome = ref.slice('/uploads/'.length)
  if (!/^[\w.-]+\.webp$/.test(nome)) return
  try { await fs.promises.unlink(path.join(UPLOAD_DIR, nome)) } catch { /* arquivo ausente */ }
}

app.delete('/api/admin/works/:id', adminMutation, async (req, res) => {
  const id = Number(req.params.id)
  const work = await getWorkWithPhotos(id)
  if (!work) return error(res, 404, 'Trabalho não encontrado.')
  for (const foto of await listPhotos(id)) {
    await removePhotoFile(foto.file)
    await removePhotoFile(foto.thumb)
  }
  await deleteWork(id)
  return res.json({ ok: true })
})

app.post('/api/admin/works/:id/photos', adminMutation, (req, res, next) => {
  upload.array('photos', 8)(req, res, (err) => err ? next(err) : next())
}, async (req, res) => {
  if (NA_VERCEL && !USA_BLOB) return error(res, 503, 'Uploads não configurados: conecte um Blob store ao projeto na Vercel.')
  const workId = Number(req.params.id)
  const work = await getWorkWithPhotos(workId)
  if (!work) return error(res, 404, 'Trabalho não encontrado.')
  const files = Array.isArray(req.files) ? req.files : []
  if (!files.length) return error(res, 400, 'Selecione pelo menos uma foto.')
  const alt = typeof req.body?.alt === 'string' && req.body.alt.trim() ? req.body.alt.trim().slice(0, 200) : work.title
  const enviadas = []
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
      const fullRef = await salvarImagem(fullName, full)
      enviadas.push(fullRef)
      let thumbRef
      try {
        thumbRef = await salvarImagem(thumbName, thumb)
      } catch (err) {
        await removePhotoFile(fullRef)
        throw err
      }
      enviadas.push(thumbRef)
      const position = await countPhotos(workId)
      await createPhoto({ workId, file: fullRef, thumb: thumbRef, alt, position })
    }
  } catch (err) {
    for (const ref of enviadas) await removePhotoFile(ref)
    return error(res, 400, err instanceof Error ? `Falha no upload: ${err.message}` : 'Não foi possível processar essa imagem.')
  }
  return res.status(201).json({ work: await getWorkWithPhotos(workId) })
})

app.post('/api/admin/site/logo', adminMutation, (req, res, next) => {
  upload.single('logo')(req, res, (err) => err ? next(err) : next())
}, async (req, res) => {
  if (NA_VERCEL && !USA_BLOB) return error(res, 503, 'Uploads não configurados: conecte um Blob store ao projeto na Vercel.')
  if (!req.file) return error(res, 400, 'Selecione uma imagem para o logo.')

  let novoLogo
  try {
    const source = sharp(req.file.buffer, { limitInputPixels: 40_000_000 })
    const metadata = await source.metadata()
    const formatos = ['jpeg', 'png', 'webp', 'avif', 'tiff', 'heif', 'svg']
    if (!metadata.width || !metadata.height || !formatos.includes(metadata.format || '')) {
      throw new Error('Formato de imagem não reconhecido.')
    }
    const buffer = await sharp(req.file.buffer, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 90, alphaQuality: 100 })
      .toBuffer()
    const nome = `marca-${Date.now()}-${crypto.randomBytes(5).toString('hex')}.webp`
    const ref = await salvarImagem(nome, buffer)
    novoLogo = /^https?:\/\//i.test(ref) ? ref : `/uploads/${ref}`
    const atual = await getSiteSettings()
    const settings = await saveSiteSettings({ ...atual, logo: novoLogo })
    await removeLogoFile(atual.logo)
    return res.status(201).json({ settings })
  } catch (err) {
    if (novoLogo) await removeLogoFile(novoLogo)
    return error(res, 400, err instanceof Error ? `Falha no upload: ${err.message}` : 'Não foi possível processar essa imagem.')
  }
})

app.delete('/api/admin/site/logo', adminMutation, async (_req, res) => {
  const atual = await getSiteSettings()
  if (atual.logo === SITE_PADRAO.logo) return res.json({ settings: atual })
  const settings = await saveSiteSettings({ ...atual, logo: SITE_PADRAO.logo })
  await removeLogoFile(atual.logo)
  return res.json({ settings })
})

app.delete('/api/admin/photos/:id', adminMutation, async (req, res) => {
  const id = Number(req.params.id)
  const photo = await getPhoto(id)
  if (!photo) return error(res, 404, 'Foto não encontrada.')
  await removePhotoFile(photo.file)
  await removePhotoFile(photo.thumb)
  await deletePhoto(id)
  return res.json({ ok: true })
})

// No local o Express também serve o build; na Vercel quem serve os arquivos é a CDN.
if (!NA_VERCEL) {
  app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d', immutable: true, fallthrough: false }))
  app.use('/assets', express.static(path.join(DIST, 'assets'), { maxAge: '1y', immutable: true }))
  app.use(express.static(DIST, { index: false, maxAge: '1h' }))
}

app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) return error(res, 400, err.code === 'LIMIT_FILE_SIZE' ? 'Cada foto pode ter no máximo 12 MB.' : 'Envie no máximo 8 fotos por vez.')
  console.error('[api] erro', err)
  return error(res, 500, 'Erro interno. Tente novamente.')
})

// Em servidor quente, esquema e admin só são verificados uma vez.
async function prepararBanco() {
  if (globalThis.__inacioBancoPronto) return
  if (configFaltando.length) {
    globalThis.__inacioBancoErro = `faltando: ${configFaltando.join(', ')}`
    console.warn(`[api] ${globalThis.__inacioBancoErro}`)
    return
  }
  try {
    await initDb()
    await ensureAdmin()
    globalThis.__inacioBancoPronto = true
  } catch (err) {
    globalThis.__inacioBancoErro = err instanceof Error ? err.message : 'falha ao preparar o banco'
    console.error('[api] falha ao preparar o banco:', err)
  }
}

if (!NA_VERCEL) {
  app.get('/{*splat}', (req, res) => {
    if (req.path.startsWith('/api/')) return error(res, 404, 'Rota não encontrada.')
    const index = path.join(DIST, 'index.html')
    if (!fs.existsSync(index)) return error(res, 503, 'Execute npm run build antes de abrir o site pelo servidor.')
    res.setHeader('Cache-Control', 'no-cache')
    return res.sendFile(index)
  })

  await prepararBanco()
  server.listen(PORT, '127.0.0.1', () => console.log(`[api] Site e painel local em http://localhost:${PORT}`))
} else {
  await prepararBanco()
}

export { app, server }
