// Função da Vercel: o rewrite de /api/:path* manda tudo para cá.
// O import é dinâmico de propósito: se o app falhar ao carregar, devolvemos um
// JSON curto em vez de um 500 sem corpo. O stack completo só aparece nos logs
// (ou na resposta, se DIAGNOSTICO=1).
let appCarregado

export default async function handler(req, res) {
  try {
    if (!appCarregado) {
      const modulo = await import('../server/index.mjs')
      appCarregado = modulo.app
    }
    return appCarregado(req, res)
  } catch (err) {
    console.error('[api] falha ao carregar:', err)
    res.statusCode = 500
    res.setHeader('content-type', 'application/json; charset=utf-8')
    const corpo = { erro: 'falha ao carregar o servidor' }
    if (process.env.DIAGNOSTICO === '1') {
      const detalhe = err instanceof Error ? (err.stack || err.message) : String(err)
      corpo.detalhe = detalhe.split('\n').slice(0, 12).join('\n')
    }
    res.end(JSON.stringify(corpo))
  }
}
