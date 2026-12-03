// Envia as fotos do SQLite local para o site publicado, usando o painel em
// produção (que grava no Vercel Blob via OIDC). Rode depois de:
//
//   node scripts/migrar-nuvem.mjs --sem-fotos
//
// e com ADMIN_EMAIL/ADMIN_PASSWORD no server/.env. Usa SITE_URL para apontar
// para outro endereço, se precisar.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const here = path.dirname(fileURLToPath(import.meta.url))
const raiz = path.resolve(here, '..')
const BASE = (process.env.SITE_URL || 'https://inaciorepo.vercel.app').replace(/\/+$/, '')
const LOCAL_DB = path.join(raiz, 'server', 'data.db')
const UPLOADS = path.join(raiz, 'server', 'uploads')

try { process.loadEnvFile(path.join(raiz, 'server', '.env')) } catch { /* opcional */ }

const email = process.env.ADMIN_EMAIL
const senha = process.env.ADMIN_PASSWORD
if (!email || !senha) {
  console.error('Defina ADMIN_EMAIL e ADMIN_PASSWORD no server/.env.')
  process.exit(1)
}
if (!fs.existsSync(LOCAL_DB)) {
  console.error(`Banco local não encontrado: ${LOCAL_DB}`)
  process.exit(1)
}

const local = new DatabaseSync(LOCAL_DB, { readOnly: true })
const fotos = local.prepare(`
  SELECT p.id, p.work_id, p.file, p.alt, w.title
  FROM photos p JOIN works w ON w.id = p.work_id
  ORDER BY p.work_id, p.position, p.id
`).all()

console.log(`${fotos.length} foto(s) local(is) para enviar para ${BASE}`)

const login = await fetch(`${BASE}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: BASE },
  body: JSON.stringify({ email, password: senha }),
})
if (!login.ok) {
  console.error('Login falhou:', login.status, (await login.text()).slice(0, 300))
  process.exit(1)
}
const cookie = (login.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ')
if (!cookie) {
  console.error('Login respondeu sem cookie de sessão.')
  process.exit(1)
}
console.log('Login ok.')

let enviadas = 0
for (const foto of fotos) {
  const arquivo = path.join(UPLOADS, foto.file)
  if (!fs.existsSync(arquivo)) {
    console.warn(`  ! arquivo ausente: ${foto.file}`)
    continue
  }
  const corpo = new FormData()
  corpo.append('photos', new Blob([fs.readFileSync(arquivo)], { type: 'image/webp' }), foto.file)
  corpo.append('alt', foto.alt || foto.title)
  const resposta = await fetch(`${BASE}/api/admin/works/${foto.work_id}/photos`, {
    method: 'POST',
    headers: { Origin: BASE, Cookie: cookie },
    body: corpo,
  })
  const texto = await resposta.text()
  if (resposta.ok) {
    enviadas += 1
    console.log(`  ok obra ${foto.work_id} — ${foto.file}`)
  } else {
    console.error(`  erro obra ${foto.work_id} — ${resposta.status} ${texto.slice(0, 300)}`)
  }
}

const galeria = await (await fetch(`${BASE}/api/gallery`)).json()
const obras = await (await fetch(`${BASE}/api/works`)).json()
console.log(`Enviadas: ${enviadas}/${fotos.length}`)
console.log(`Galeria pública: ${galeria.photos?.length ?? '?'} foto(s) | Obras com foto: ${obras.works?.length ?? '?'}`)
