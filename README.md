# Inácio Bombas — site e painel

Site institucional de manutenção, instalação e venda de bombas, com painel próprio para publicar obras e receber pedidos de contato.

- **Front-end:** React + TypeScript + Vite (`src/`)
- **Servidor:** Express + SQLite local / Turso (libSQL) em produção (`server/`) — serve o build e a API
- **Abertura:** vídeo local `public/video-background.mp4` (1920×1080, 3,9 s) com posição controlada pela rolagem; poster extraído do próprio vídeo
- **Identidade:** logo e ícone fornecidos pelo cliente (`public/marca-icone.webp`, `public/og.jpg`)

## Rodar localmente

```powershell
npm install
npm run dev
```

O comando sobe a API em `http://127.0.0.1:3334` e o Vite em `http://localhost:5173` (com proxy de `/api` e `/uploads`). Abra a URL do Vite.

Mesmo com `TURSO_DATABASE_URL` no `server/.env`, o desenvolvimento usa o `server/data.db` local. Para apontar o dev para o Turso de propósito, defina `USAR_TURSO=1` — assim é difícil gravar dados de teste no banco de produção sem querer.

## Build e produção

```powershell
npm run build
npm start
```

`npm start` sobe o servidor em `http://127.0.0.1:3334`, servindo `dist/` e a API. O build precisa existir antes de abrir o site por essa porta.

## Publicação (Vercel + Turso + Blob)

Site no ar: **https://inaciorepo.vercel.app** — projeto `erikmartinsss-hubs-projects/inaciorepo`.

Na Vercel o disco é somente leitura e efêmero, então banco e fotos ficam fora da função:

- **Banco:** [Turso](https://turso.tech) (libSQL) — `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`. Sem essas variáveis o projeto usa `server/data.db`, então o desenvolvimento local continua igual.
- **Fotos:** Vercel Blob — a conexão do store com o projeto usa **OIDC** (`BLOB_STORE_ID` + `VERCEL_OIDC_TOKEN`, automáticos). O `BLOB_READ_WRITE_TOKEN` é opcional e só serve para enviar fotos de fora da Vercel; sem ele os uploads locais caem em `server/uploads/`.
- **API:** o mesmo app Express roda como função em `api/index.mjs` (o rewrite `/api/:path*` passa o caminho original). O React é servido como estático a partir de `dist/`.

### Variáveis de ambiente (Vercel → Settings → Environment Variables)

| Variável | Obrigatória | Uso |
| --- | --- | --- |
| `JWT_SECRET` | sim | assina a sessão do painel (string longa e aleatória) |
| `TURSO_DATABASE_URL` | sim | URL `libsql://...` do banco |
| `TURSO_AUTH_TOKEN` | sim | token de acesso ao Turso |
| `BLOB_STORE_ID` | automática | criada ao conectar o Blob store ao projeto (OIDC) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | no primeiro deploy | cria o admin se ainda não existir |
| `ADMIN_NAME` | não | nome exibido no painel |
| `COOKIE_SECURE` | sim (`1`) | cookie de sessão só via HTTPS |

Se a configuração estiver incompleta, `/api/health` responde com o campo `faltando` em vez de um 500 sem corpo.

### Passo a passo

1. Crie o banco no Turso (`turso db create inacio-bombas`) e gere um token (`turso db tokens create inacio-bombas`).
2. Importe o repositório na Vercel e crie um Blob store (Storage → Create → Blob, acesso público) conectado ao projeto.
3. Cadastre as variáveis acima em Production e Preview (o Blob já injeta `BLOB_STORE_ID`).
4. Migre o conteúdo atual (obras, mensagens e o usuário admin) e depois as fotos:

   ```powershell
   npm run migrar -- --sem-fotos
   npm run enviar-fotos
   ```

   `npm run migrar` sozinho também envia as fotos, mas exige um `BLOB_READ_WRITE_TOKEN` local. Com `--sem-fotos` + `npm run enviar-fotos` o upload é feito pelo painel publicado, que usa OIDC — funciona sem token de escrita na máquina. Use `npm run migrar -- --teste` para só conferir; o script recusa sobrescrever um banco remoto com obras, a menos que use `--forcar`.
5. Deploy: push na `main` (integração com o GitHub) ou `vercel --prod`. Build: `npm run build`, saída `dist`, função `api/index.mjs`.

A Vercel limita o corpo da requisição a ~4,5 MB. O painel reduz as fotos no navegador antes de enviar e divide em lotes de até 3,5 MB, então o limite não aparece no uso normal. O plano Hobby é para uso não comercial; site de empresa precisa do plano Pro.

## Painel

- URL: `/login`
- Usuário inicial: `server/CREDENCIAIS-ADMIN.txt` (gerado no primeiro start; não versionar)
- Senha e segredo JWT ficam em `server/.env` (também fora do Git)

No painel é possível:

- cadastrar, editar, publicar/despublicar e excluir obras;
- enviar até 8 fotos por vez (o servidor converte para WebP, gera miniatura e remove o original);
- acompanhar mensagens do formulário e marcar como lida/respondida, com atalho para o WhatsApp.

A área **Site** (`/admin/site`) permite ajustar as configurações que antes ficavam fixas no código:

- **Cores** do site (destaque, fundo e detalhe), persistidas e aplicadas em tempo real no front;
- **Contatos**: WhatsApp, telefone, e-mail comercial e região — aparecem no hero, botões, canais de contato e rodapé;
- **Logo**: enviar um novo logo (processado no servidor para WebP) ou restaurar o padrão.

Essas configurações ficam persistidas no banco (`tabela settings`) e lidas por `GET /api/site`; o painel admin responde em `GET|PUT /api/admin/site` e faz upload/remoção em `POST|DELETE /api/admin/site/logo`. Validações no backend: cores em hex, fundo escuro (contraste) e contraste mínimo entre as cores escolhidas.

A seção **Obras recentes** mostra apenas obras **publicadas e com pelo menos uma foto**. Quando não há nenhuma, a seção passa a exibir uma **galeria com todas as fotos enviadas pelo painel**, mesmo de obras ainda não publicadas (`GET /api/gallery`). Sem nenhuma foto enviada, mostra o convite para pedir referências no WhatsApp. Atenção: toda foto enviada no painel fica pública nessa galeria; para tirar uma foto do site, exclua a foto no painel.

## Contato

O formulário grava a mensagem no SQLite (`messages`). Não há envio de e-mail: o acompanhamento é feito pelo painel. Campos: nome, WhatsApp com DDD, bairro/cidade, assunto e detalhes. Há limite de 6 envios por 10 minutos por IP e campo-armadilha contra robôs.

## Responsivo

- O menu vira hambúrguer até 1000 px, com rolagem interna em telas baixas (paisagem) e fecha por Esc, clique fora ou ao navegar; com o menu aberto a rolagem do fundo fica travada.
- A galeria ocupa a tela no celular e mantém navegação e miniaturas visíveis também em paisagem; o zoom por toque continua funcionando.
- Campos de formulário usam 16 px no celular para evitar o zoom automático do iOS.
- Grade de fotos: 3 colunas no desktop, 2 no tablet e 1 abaixo de 430 px.
- O rodapé reserva espaço para o botão flutuante do WhatsApp não cobrir os links.

## Conteúdo confirmado

- Marca: Inácio Bombas
- Serviços: manutenção, instalação e venda de bombas; projetos/pressurização; plantão; peças e garantia
- Público: residencial, comercial e industrial
- Segmentos: shoppings, hospitais, clubes/academias, condomínios de alto padrão, indústrias/galpões/fábricas
- WhatsApp/telefone: (21) 99025-7367
- Base: São João de Meriti — RJ

## Pendências de conteúdo (confirmar com o cliente)

- e-mail público (o campo comercial do painel, quando preenchido, vira o e-mail exibido no site; o endereço final pode precisar ser confirmado com você);
- lista exata de bairros/cidades atendidos e eventuais taxas de deslocamento;
- termos de garantia (peças e mão de obra) e abrangência do plantão;
- fotos reais das obras (as atuais em rascunho são testes);
- domínio de publicação — depois dele, atualizar `og:image` para URL absoluta e criar `sitemap.xml`/`canonical`.

Nenhuma imagem foi gerada por IA. As fotos de obra devem ser enviadas pelo painel.

## Segurança e deploy

- `server/.env`, `server/data.db*`, `server/uploads/*` e `server/CREDENCIAIS-ADMIN.txt` estão no `.gitignore` (inclusive as cópias em `server/.backup-pre-pw/`).
- Troque a senha inicial depois do primeiro acesso e apague `CREDENCIAIS-ADMIN.txt`.
- Em produção com HTTPS, defina `COOKIE_SECURE=1`.
- Faça backup de `server/data.db` e de `server/uploads/` enquanto rodar local.
- O rate limit é em memória: na Vercel ele vale por instância da função, não para o projeto inteiro.

## Estrutura

```
site/
  src/            App.tsx, estilos e entrada do React
  server/         API Express, banco (local/Turso) e uploads
  api/            função da Vercel que atende /api/*
  public/         vídeo, poster, logo, ícones e robots.txt
  scripts/        utilitários de marca e migração para o Turso
  dist/           build gerado (não versionar)
```
