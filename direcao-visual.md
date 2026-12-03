# Direção visual — Inácio Bombas

## Conceito

Oficina à noite: o vídeo de abertura mostra um mecânico trabalhando em uma bomba, com luz quente e faíscas. A interface usa azul-petróleo profundo, verde-água e dourado para traduzir a logo do cliente em uma presença industrial, sem perder legibilidade e sem competir com o vídeo.

## Identidade

- Fundo `#061321`, painéis translúcidos e texto marfim `#EEF6F8`.
- Acento verde-água `#43C9B8` (ações principais), dourado `#E8B45C` (rótulos e números de etapa).
- Vermelho suave apenas para erros e ações destrutivas.
- Tipografia **Archivo** (títulos pesados e compactos) + **Plus Jakarta Sans** (texto e interface).
- Logo real do cliente no cabeçalho (ícone + nome), na seção “Quem atende” (`og.jpg`) e no rodapé.
- Nenhum símbolo de logo foi inventado.

## Movimento

- A abertura ocupa 185svh no desktop e 165svh no celular. O palco fica preso em 100svh e o vídeo avança/retrocede conforme a rolagem (desktop).
- No celular o vídeo roda em loop mudo e o poster cobre o primeiro quadro; nada de captura de scroll ou autoplay com som.
- `prefers-reduced-motion` troca o vídeo por uma imagem estática, remove as animações de entrada e mantém todo o conteúdo e os CTAs.
- As seções usam um reveal curto por `IntersectionObserver`; sem JavaScript, o CSS deixa todo o conteúdo visível.
- O botão flutuante de WhatsApp aparece após a abertura e some enquanto o formulário de contato está na tela.

## Responsividade e acessibilidade

- Link “Pular para o conteúdo”, marcos `header`/`main`/`nav`/`footer`, foco visível e menu móvel com `aria-expanded`.
- Vídeo decorativo oculto da árvore de acessibilidade; título principal em `h1` sempre presente (visualmente oculto quando a abertura anima).
- Formulário com rótulos, `aria-invalid`, mensagens de erro ligadas por `aria-describedby` e status anunciado.
- Grade de obras em 3 colunas no desktop, 2 no tablet e 1 no celular; imagens com `alt` vindo do painel.
- Galeria de fotos com foco no fechamento, `Esc` e setas do teclado.

## Mídia

- `public/video-background.mp4` (cliente), `public/images/poster-hero.webp` (frame extraído do vídeo).
- `public/marca-icone.webp` (ícone), `public/og.jpg` (composição da marca para redes), favicons.
- Fotos de obras vêm do painel: o servidor converte para WebP (1800 px / miniatura 720 px) e grava em `server/uploads/`.

## Conteúdo pendente

E-mail, cobertura exata de bairros, termos de garantia e fotos reais. Não publicar promessas de prazo, preço ou garantia sem confirmação do cliente.
