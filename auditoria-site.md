# Auditoria de entrega — site Inácio Bombas

Data: 02/12/2026  
Ambiente auditado: build local em `http://127.0.0.1:3334` (Express + SQLite), Chrome headless  
Escopo: home pública, formulário de contato, login, painel de obras, painel de mensagens, upload de fotos e rotas de erro.

## Bloqueadores corrigidos

1. **A rota `/` abria a tela de login.** A rota de layout do painel não tinha caminho (`/admin`) e o filho `index` capturava a raiz, redirecionando para o login. Corrigido com `/admin` explícito.
2. **A home quebrava ao carregar as obras.** `GET /api/works` devolve `{ works: [...] }` e o componente chamava `.slice()` no objeto. O cliente agora desembrulha a resposta.
3. **O formulário de contato chamava `/api/contact`, que não existia.** Endpoint criado com validação, limite de 6 envios/10 min e campo-armadilha; a mensagem é gravada na tabela `messages`.
4. **Login, logout e sessão usavam rotas divergentes** (`/api/admin/*` no cliente, `/api/auth/*` no servidor). Alinhados em `/api/auth/*`.
5. **“Admin Works” e “Admin Messages” eram textos fixos.** Painel completo implementado: cadastro, edição, publicação, exclusão, upload/exclusão de fotos, leitura de mensagens e atalho de WhatsApp.
6. **Links `/admin/works` não existiam** por causa da rota sem caminho. Agora `/admin/obras` e `/admin/mensagens` funcionam, com redirecionamento para `/login` quando não há sessão.
7. **Obras de teste (“TESTE FEITO E REPARO”) estavam publicadas.** Foram colocadas em rascunho; o site público voltou a exibir o estado vazio com convite ao WhatsApp.
8. **Copy com dados não confirmados** (“15 anos”, “resposta em 30 minutos”, “garantia” ampla, “equipe própria”, “peças originais”, lista de cidades) foi removida ou substituída por texto apoiado no material do cliente.
9. **Logo e vídeo reais não eram usados.** O cabeçalho passou a usar o ícone da marca, a seção “Quem atende” usa a composição `og.jpg`, e a abertura usa o vídeo de 3,9 s controlado pela rolagem.
10. **Imagens `.webp` eram JPEGs renomeados** (e havia fundo de placa-mãe em seções de bomba). Arquivos antigos foram removidos; o poster da abertura foi extraído do próprio vídeo e convertido para WebP real.

## Verificações executadas

| Verificação | Resultado |
| - | - |
| `npm run build` (tsc + Vite) | Passa, sem erros de tipo |
| API: home, obras, contato inválido/válido, login, sessão, mensagens, logout | 14/14 |
| Formulário pela interface | “Recebido! A equipe responde pelo WhatsApp.” e mensagem no painel |
| Login pela interface | Redireciona para `/admin/obras` |
| Criar obra, enviar 2 fotos, publicar e ver na home | OK (obra temporária removida depois) |
| Upload de foto (sharp → WebP + miniatura) | 201, miniatura servida |
| Excluir obra e fotos | 200, arquivos removidos |
| `/admin/obras` sem sessão | Redireciona para `/login` |
| Rota inexistente | Página 404 com retorno ao site |
| Larguras 320, 390, 768, 1024 e 1440 px | Sem overflow horizontal (scrollWidth = viewport) |
| Estrutura | 1 `h1` por página, imagens com `alt`, botões com nome, campos rotulados, sem IDs duplicados |
| `prefers-reduced-motion` | Vídeo substituído por imagem estática, conteúdo e CTAs preservados |
| Console do navegador | Sem erros, exceto o 401 esperado ao consultar sessão sem login |
| Galeria | Abre por teclado/clique, fecha com `Esc`, setas trocam de foto |

## Pendências antes de publicar

- Fotos reais das obras (as três obras em rascunho são testes; a foto existente é o flyer da marca).
- E-mail público e lista exata de bairros/cidades atendidos.
- Termos de garantia e abrangência do plantão.
- Domínio: atualizar `og:image` para URL absoluta, criar `canonical` e `sitemap.xml`; remover `noindex` se houver ambiente de demonstração.
- Trocar a senha inicial e apagar `server/CREDENCIAIS-ADMIN.txt`; definir `COOKIE_SECURE=1` em HTTPS.
- Backup de `server/data.db` e `server/uploads/`.

## Limitações desta auditoria

- Não houve teste em aparelhos físicos, Safari/iOS nem leitores de tela.
- A rolagem do vídeo foi validada no Chrome headless; autoplay/seek em iOS ainda precisa de teste real.
- Não foi medida performance de campo (Lighthouse/Core Web Vitals) nem contraste por ferramenta automática.
- A galeria não prende o foco do teclado no diálogo (fecha com `Esc` e foca o botão de fechar, mas `Tab` pode sair do modal).
- O contato não envia e-mail: depende de o painel ser aberto para responder.

## Conclusão

O fluxo principal (ver site → pedir orçamento → receber no painel → publicar obra com foto) funciona de ponta a ponta no ambiente local. **Não é “pronto para publicar”** enquanto domínio, fotos reais e dados de contato não forem confirmados, mas está pronto para validação do cliente.
