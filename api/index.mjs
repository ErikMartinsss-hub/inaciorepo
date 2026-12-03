// Função da Vercel: o rewrite de /api/:path* manda tudo para cá.
// O import é dinâmico de propósito: se o app falhar ao carregar, devolvemos o
// erro em JSON (diagnóstico) em vez de um 500 sem corpo.
let appCarregado

export default async function handler(req, res) {
  try {
    if (!appCarregado) {
      const modulo = await import('../server/index.mjs')
      appCarregado = modulo.app
    }
    return appCarregado(req, res)
  } catch (err) {
    const detalhe = err instanceof Error ? (err.stack || err.message) : String(err)
    console.error('[api] falha ao carregar:', detalhe)
    res.statusCode = 500
    res.setHeader('content-type', 'application/json; charset=utf-8')
    res.end(JSON.stringify({
      erro: 'falha ao carregar o servidor',
      detalhe: detalhe.split('\n').slice(0, 12).join('\n'),
      node: process.version,
    }))
  }
}
