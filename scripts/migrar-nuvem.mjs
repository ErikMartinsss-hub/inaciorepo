// Migra o conteúdo do SQLite local (server/data.db) para o Turso e envia as
// fotos para o Vercel Blob. Rode com as variáveis de ambiente do destino:
//
//   TURSO_DATABASE_URL=libsql://... TURSO_AUTH_TOKEN=... BLOB_READ_WRITE_TOKEN=... \
//     node scripts/migrar-nuvem.mjs
//
// Use --teste para só conferir o que seria enviado, --forcar para sobrescrever
// um banco remoto que já tenha obras cadastradas e --sem-fotos para migrar só
// os dados (as fotos são enviadas depois pelo painel em produção).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const here = path.dirname(fileURLToPath(import.meta.url))
const raiz = path.resolve(here, '..')
const LOCAL_DB = path.join(raiz, 'server', 'data.db')
const UPLOADS = path.join(raiz, 'server', 'uploads')
const args = new Set(process.argv.slice(2))
const teste = args.has('--teste')
const forcar = args.has('--forcar')
const semFotos = args.has('--sem-fotos')

try { process.loadEnvFile(path.join(raiz, 'server', '.env')) } catch { /* opcional */ }

// db.mjs só usa o Turso em desenvolvimento com esta flag ligada.
process.env.USAR_TURSO = '1'

if (!process.env.TURSO_DATABASE_URL || !process.env.TURSO_AUTH_TOKEN) {
  console.error('Defina TURSO_DATABASE_URL e TURSO_AUTH_TOKEN (variáveis de ambiente ou server/.env).')
  process.exit(1)
}
if (!fs.existsSync(LOCAL_DB)) {
  console.error(`Banco local não encontrado: ${LOCAL_DB}`)
  process.exit(1)
}

const { initDb, db } = await import('../server/db.mjs')
const local = new DatabaseSync(LOCAL_DB, { readOnly: true })
const ler = (tabela) => local.prepare(`SELECT * FROM ${tabela}`).all()

const users = ler('users')
const works = ler('works')
const photos = ler('photos')
const messages = ler('messages')

console.log(`Local: ${users.length} usuário(s), ${works.length} obra(s), ${photos.length} foto(s), ${messages.length} mensagem(ns).`)

const totalRemoto = Number((await db.execute('SELECT COUNT(*) AS n FROM works')).rows[0].n)
if (totalRemoto > 0 && !forcar && !teste) {
  console.error('O banco remoto já tem obras cadastradas. Use --forcar para sobrescrever (pode duplicar dados editados no painel).')
  process.exit(1)
}

// Sobe as imagens para o Blob e devolve a URL pública de cada uma.
// Aceita o token fixo ou, se você rodou `vercel env pull`, o OIDC (BLOB_STORE_ID).
const token = process.env.BLOB_READ_WRITE_TOKEN
const viaOidc = !token && !!process.env.BLOB_STORE_ID && !!process.env.VERCEL_OIDC_TOKEN
const urls = new Map()
if (photos.length && !token && !viaOidc && !teste && !semFotos) {
  console.error('Há fotos para migrar: defina BLOB_READ_WRITE_TOKEN no server/.env ou use --sem-fotos.')
  process.exit(1)
}

if ((token || viaOidc) && !semFotos) {
  const { put } = await import('@vercel/blob')
  for (const foto of photos) {
    for (const campo of ['file', 'thumb']) {
      const valor = foto[campo]
      if (/^https?:\/\//i.test(valor)) { urls.set(valor, valor); continue }
      if (urls.has(valor)) continue
      const arquivo = path.join(UPLOADS, valor)
      if (!fs.existsSync(arquivo)) {
        console.warn(`  ! arquivo ausente: ${valor} (a foto ficará quebrada)`)
        continue
      }
      if (teste) { console.log(`  [teste] enviaria ${valor}`); continue }
      const { url } = await put(`fotos/${valor}`, fs.readFileSync(arquivo), {
        access: 'public',
        contentType: 'image/webp',
        addRandomSuffix: false,
        allowOverwrite: true,
        ...(token ? { token } : {}),
      })
      urls.set(valor, url)
      console.log(`  ok ${valor}`)
    }
  }
}

if (teste) {
  console.log('Teste concluído: nada foi gravado.')
  process.exit(0)
}

await initDb()

const inserirUsuarios = users.map((u) => ({
  sql: 'INSERT OR REPLACE INTO users (id, name, email, password_hash, role, token_version, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  args: [u.id, u.name, u.email, u.password_hash, u.role, u.token_version ?? 0, u.created_at],
}))
const inserirObras = works.map((w) => ({
  sql: 'INSERT OR REPLACE INTO works (id, title, service, description, work_date, location, published, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  args: [w.id, w.title, w.service, w.description, w.work_date, w.location, w.published, w.created_at, w.updated_at],
}))
const inserirFotos = semFotos ? [] : photos.map((p) => ({
  sql: 'INSERT OR REPLACE INTO photos (id, work_id, file, thumb, alt, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  args: [p.id, p.work_id, urls.get(p.file) ?? p.file, urls.get(p.thumb) ?? p.thumb, p.alt, p.position, p.created_at],
}))
const inserirMensagens = messages.map((m) => ({
  sql: 'INSERT OR REPLACE INTO messages (id, name, phone, service, city, details, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  args: [m.id, m.name, m.phone, m.service, m.city, m.details, m.status, m.created_at, m.updated_at],
}))

if (inserirUsuarios.length) await db.batch(inserirUsuarios)
if (inserirObras.length) await db.batch(inserirObras)
if (inserirFotos.length) await db.batch(inserirFotos)
if (inserirMensagens.length) await db.batch(inserirMensagens)

const conferir = async (tabela) => Number((await db.execute(`SELECT COUNT(*) AS n FROM ${tabela}`)).rows[0].n)
console.log(`Remoto agora: ${await conferir('users')} usuário(s), ${await conferir('works')} obra(s), ${await conferir('photos')} foto(s), ${await conferir('messages')} mensagem(ns).`)
console.log(semFotos
  ? 'Dados migrados. Agora envie as fotos pelo painel em produção (scripts/enviar-fotos.mjs).'
  : 'Migração concluída. Confira as fotos abrindo o site publicado.')
