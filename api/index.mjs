// Função da Vercel: o rewrite de /api/:path* manda tudo para cá, e o Express
// enxerga o caminho original (req.url) para casar com as rotas /api/*.
import { app } from '../server/index.mjs'

export default app
