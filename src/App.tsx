import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Component } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: 'include', ...init })
  const result = (await response.json().catch(() => null)) as { error?: string } | null
  if (!response.ok) throw new Error(result?.error || 'Não foi possível concluir. Tente novamente.')
  return result as T
}

/* ---------- configurações do site ---------- */

export type SiteConfig = {
  logo: string
  corDestaque: string
  corFundo: string
  corDourado: string
  whatsapp: string
  telefone: string
  email: string
  regiao: string
  updatedAt?: string | null
}

const SITE_PADRAO: SiteConfig = {
  logo: '/marca-icone.webp',
  corDestaque: '#43c9b8',
  corFundo: '#061321',
  corDourado: '#e8b45c',
  whatsapp: '5521990257367',
  telefone: '5521990257367',
  email: '',
  regiao: 'São João de Meriti — RJ',
}

const MENSAGEM_WHATSAPP = 'Olá! Preciso de ajuda com uma bomba.'

const SiteContext = createContext<{ site: SiteConfig; setSite: (atualizacoes: Partial<SiteConfig>) => void; carregado: boolean }>({
  site: SITE_PADRAO,
  setSite: () => undefined,
  carregado: false,
})

const useSite = () => useContext(SiteContext).site
const useSiteContext = () => useContext(SiteContext)

function linkWhatsApp(site: SiteConfig, texto = MENSAGEM_WHATSAPP) {
  return `https://wa.me/${site.whatsapp}?text=${encodeURIComponent(texto)}`
}

function formatarTelefone(valor: string) {
  let digitos = valor.replace(/\D/g, '').replace(/^0+/, '')
  if (digitos.startsWith('55') && (digitos.length === 12 || digitos.length === 13)) digitos = digitos.slice(2)
  if (digitos.length === 11) return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`
  if (digitos.length === 10) return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`
  return valor
}

function hexParaRgb(hex: string): [number, number, number] {
  const limpo = /^[0-9a-f]{6}$/i.test(hex) ? hex : '43c9b8'
  const valor = parseInt(limpo, 16)
  return [(valor >> 16) & 255, (valor >> 8) & 255, valor & 255]
}

function rgbParaHex(rgb: [number, number, number]): string {
  const paraHex = (valor: number) => valor.toString(16).padStart(2, '0')
  return `#${paraHex(rgb[0])}${paraHex(rgb[1])}${paraHex(rgb[2])}`.toLowerCase()
}

function misturar(hexA: string, hexB: string, peso: number): string {
  const a = hexParaRgb(hexA)
  const b = hexParaRgb(hexB)
  const canal = (indice: number) => Math.round(a[indice] * (1 - peso) + b[indice] * peso)
  return rgbParaHex([canal(0), canal(1), canal(2)])
}

function luminancia(hex: string) {
  const rgb = hexParaRgb(hex)
  const linear = rgb.map((valor) => {
    const normalizado = valor / 255
    return normalizado <= 0.03928 ? normalizado / 12.92 : ((normalizado + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

function aplicarTema(site: SiteConfig) {
  const raiz = document.documentElement
  const fundo = site.corFundo
  const fundo2 = misturar(fundo, '#ffffff', 0.06)
  const fundoEscuro = misturar(fundo, '#000000', 0.28)
  const painel = misturar(fundo, '#ffffff', 0.05)
  const destaque = site.corDestaque
  const ouro = site.corDourado
  const fundoRgb = hexParaRgb(fundo)
  const fundo2Rgb = hexParaRgb(fundo2)
  const fundoEscuroRgb = hexParaRgb(fundoEscuro)
  const painelRgb = hexParaRgb(painel)
  const destaqueRgb = hexParaRgb(destaque)
  const ouroRgb = hexParaRgb(ouro)

  raiz.style.setProperty('--fundo', fundo)
  raiz.style.setProperty('--fundo-rgb', `${fundoRgb[0]} ${fundoRgb[1]} ${fundoRgb[2]}`)
  raiz.style.setProperty('--fundo-2', fundo2)
  raiz.style.setProperty('--fundo-2-rgb', `${fundo2Rgb[0]} ${fundo2Rgb[1]} ${fundo2Rgb[2]}`)
  raiz.style.setProperty('--fundo-escuro', fundoEscuro)
  raiz.style.setProperty('--fundo-escuro-rgb', `${fundoEscuroRgb[0]} ${fundoEscuroRgb[1]} ${fundoEscuroRgb[2]}`)
  raiz.style.setProperty('--acento', destaque)
  raiz.style.setProperty('--acento-rgb', `${destaqueRgb[0]} ${destaqueRgb[1]} ${destaqueRgb[2]}`)
  raiz.style.setProperty('--acento-forte', misturar(destaque, '#000000', 0.12))
  raiz.style.setProperty('--acento-hover', misturar(destaque, '#ffffff', 0.16))
  raiz.style.setProperty('--acento-claro', misturar(destaque, '#ffffff', 0.42))
  raiz.style.setProperty('--acento-texto', luminancia(destaque) > 0.5 ? '#03211d' : '#f4fffd')
  raiz.style.setProperty('--ouro', ouro)
  raiz.style.setProperty('--ouro-rgb', `${ouroRgb[0]} ${ouroRgb[1]} ${ouroRgb[2]}`)
  raiz.style.setProperty('--painel-rgb', `${painelRgb[0]} ${painelRgb[1]} ${painelRgb[2]}`)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', fundo)
}

function SiteProvider({ children }: { children: ReactNode }) {
  const [site, setSiteState] = useState<SiteConfig>(SITE_PADRAO)
  const [carregado, setCarregado] = useState(false)

  useEffect(() => {
    let ativo = true
    api<{ settings: SiteConfig }>('/api/site')
      .then((resultado) => {
        if (!ativo) return
        const servidos = resultado?.settings
        if (servidos) setSiteState({ ...SITE_PADRAO, ...servidos })
      })
      .catch(() => undefined)
      .finally(() => { if (ativo) setCarregado(true) })
    return () => { ativo = false }
  }, [])

  useEffect(() => { aplicarTema(site) }, [site])

  const setSite = useCallback((atualizacoes: Partial<SiteConfig>) => {
    setSiteState((anterior) => ({ ...anterior, ...atualizacoes }))
  }, [])

  const valor = useMemo(() => ({ site, setSite, carregado }), [site, setSite, carregado])
  return <SiteContext.Provider value={valor}>{children}</SiteContext.Provider>
}

/* ---------- utilidades ---------- */

type WorkPhoto = { id: number; url: string; thumb: string; alt: string; position: number }
type Work = { id: number; title: string; service: string; description: string; workDate: string | null; location: string | null; published: boolean; photos: WorkPhoto[] }
type Album = { titulo: string; subtitulo: string; photos: WorkPhoto[] }
type AdminUser = { id: number; name: string; email: string; role: string }
type Message = { id: number; name: string; phone: string; service: string; city: string; details: string; status: 'novo' | 'lido' | 'respondido'; createdAt: string }

function useMedia(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = () => setMatches(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [query])
  return matches
}

const useReducedMotion = () => useMedia('(prefers-reduced-motion: reduce)')

function useReveal<T extends HTMLElement>(threshold = 0.12) {
  const ref = useRef<T | null>(null)
  useEffect(() => {
    const target = ref.current
    if (!target) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      target.classList.add('visto')
      return
    }
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          target.classList.add('visto')
          observer.disconnect()
        }
      }
    }, { rootMargin: '0px 0px -8% 0px', threshold })
    observer.observe(target)
    return () => observer.disconnect()
  }, [threshold])
  return ref
}

function formatarData(iso: string | null) {
  if (!iso) return ''
  const data = new Date(`${iso}T12:00:00`)
  if (Number.isNaN(data.getTime())) return ''
  return data.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
}

function formatarDataHora(sqlite: string) {
  const data = new Date(`${sqlite.replace(' ', 'T')}Z`)
  if (Number.isNaN(data.getTime())) return sqlite
  return data.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function telefoneWhatsApp(telefone: string) {
  const digitos = telefone.replace(/\D/g, '')
  return digitos.startsWith('55') ? digitos : `55${digitos}`
}

/* ---------- ícones ---------- */

type IconeNome = 'manutencao' | 'instalacao' | 'venda' | 'projeto' | 'plantao' | 'pecas' | 'local' | 'telefone' | 'email' | 'seta' | 'mais' | 'fechar' | 'enviar' | 'check' | 'menu' | 'camera' | 'voltar' | 'zoom' | 'shopping' | 'hospital' | 'academia' | 'condominio' | 'industria'

const ICONES: Record<IconeNome, ReactNode> = {
  manutencao: <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.1-3.1a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9l-3.1 3.1Z" />,
  instalacao: <><path d="M12 3s6 6.2 6 10a6 6 0 0 1-12 0c0-3.8 6-10 6-10Z" /><path d="M12 17v-5" /></>,
  venda: <><path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" /><path d="m3 8 9 5 9-5" /><path d="M12 13v8" /></>,
  projeto: <><path d="M4 20a8 8 0 1 1 16 0" /><path d="m12 20 3.2-7.5" /><path d="M12 4v2M4.8 7.2l1.4 1.4M19.2 7.2l-1.4 1.4" /></>,
  plantao: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  pecas: <><path d="M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></>,
  local: <><path d="M12 21s7-5.1 7-11a7 7 0 1 0-14 0c0 5.9 7 11 7 11Z" /><circle cx="12" cy="10" r="2.5" /></>,
  telefone: <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.6a2 2 0 0 1-.5 2.1L8 9.6a16 16 0 0 0 6 6l1.2-1.2a2 2 0 0 1 2.1-.5c.8.3 1.7.5 2.6.6a2 2 0 0 1 1.7 2Z" />,
  email: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  seta: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
  mais: <><path d="M12 5v14" /><path d="M5 12h14" /></>,
  fechar: <><path d="m6 6 12 12" /><path d="M18 6 6 18" /></>,
  enviar: <><path d="m22 2-7 20-4-9-9-4 20-7Z" /><path d="M22 2 11 13" /></>,
  check: <path d="m4 12 5 5L20 6" />,
  menu: <><path d="M4 7h16" /><path d="M4 12h16" /><path d="M4 17h16" /></>,
  camera: <><path d="M4 7h3l2-3h6l2 3h3v13H4V7Z" /><circle cx="12" cy="13" r="3.5" /></>,
  voltar: <><path d="M19 12H5" /><path d="m11 6-6 6 6 6" /></>,
  zoom: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /><path d="M11 8v6M8 11h6" /></>,
  shopping: <><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" /><path d="M3 6h18" /><path d="M16 10a4 4 0 0 1-8 0" /></>,
  hospital: <><path d="M4 21V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16" /><path d="M2 21h20" /><path d="M12 7v6M9 10h6" /></>,
  academia: <><path d="M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10" /></>,
  condominio: <><path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16" /><path d="M16 9h2a2 2 0 0 1 2 2v10" /><path d="M2 21h20" /><path d="M8 7h1M8 11h1M8 15h1M12 7h1M12 11h1M12 15h1" /></>,
  industria: <><path d="M3 21V11l6 3V11l6 3V7h6v14H3Z" /><path d="M7 17h2M13 17h2M19 17h2" /></>,
}

function Icone({ nome, className = 'icone' }: { nome: IconeNome; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONES[nome]}
    </svg>
  )
}

function IconeWhatsApp({ className = 'icone' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.454.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.472.099-.174.05-.369-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.378-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a10.007 10.007 0 0 1-3.102-.793c-.423-.173-1.399-.718-2.055-1.066L3.05 19.228l1.527-4.971a9.925 9.925 0 0 1-1.13-2.193c-.114-.447-.08-1.239.343-1.928.856-1.384 1.68-2.245 3.304-2.857 1.773-.67 4.272-.67 6.321 0 1.623.612 2.447 1.474 3.304 2.856.424.69.458 1.482.344 1.928a9.916 9.916 0 0 1-1.13 2.192l-4.811 1.425a27.7 27.7 0 0 1-1.97.909c-.274.105-.598.173-1.12.173-.164 0-.354-.004-.52-.014z" />
    </svg>
  )
}

/* ---------- blocos reutilizáveis ---------- */

function Botao({ children, href, target, rel, type = 'button', onClick, disabled, className = '' }: {
  children: ReactNode
  href?: string
  target?: string
  rel?: string
  type?: 'button' | 'submit'
  onClick?: () => void
  disabled?: boolean
  className?: string
}) {
  if (href) {
    return <a className={`botao ${className}`} href={href} target={target} rel={rel} onClick={onClick}>{children}</a>
  }
  return <button className={`botao ${className}`} type={type} onClick={onClick} disabled={disabled}>{children}</button>
}

function Sobrescrito({ children }: { children: ReactNode }) {
  return <p className="sobrescrito">{children}</p>
}

function Secao({ id, children, className = '', rotulo }: { id?: string; children: ReactNode; className?: string; rotulo?: string }) {
  const ref = useReveal<HTMLElement>()
  return (
    <section id={id} ref={ref} className={`secao revelar ${className}`} aria-labelledby={rotulo}>
      <div className="container">{children}</div>
    </section>
  )
}

function Revelar({ children, className = '', atraso = 0 }: { children: ReactNode; className?: string; atraso?: number }) {
  const ref = useReveal<HTMLDivElement>()
  return (
    <div ref={ref} className={`revelar ${className}`} style={atraso ? { transitionDelay: `${atraso}ms` } : undefined}>
      {children}
    </div>
  )
}

/* ---------- abertura ---------- */

type Momento = { de: number; ate: number; titulo: string; texto: string }

const MOMENTOS: Momento[] = [
  { de: 0, ate: 0.34, titulo: 'Sua bomba funcionando de novo.', texto: 'Atendimento residencial, comercial e industrial em São João de Meriti e região.' },
  { de: 0.34, ate: 0.67, titulo: 'Bomba parada? A gente avalia.', texto: 'Diagnóstico e reparo de bombas centrífugas, periféricas e submersas.' },
  { de: 0.67, ate: 1.01, titulo: 'Fale direto com a equipe.', texto: 'Tire dúvidas e combine o atendimento pelo WhatsApp.' },
]

function Abertura() {
  const reduzido = useReducedMotion()
  const celular = useMedia('(max-width: 760px)')
  const site = useSite()
  const [progresso, setProgresso] = useState(0)
  const [videoPronto, setVideoPronto] = useState(false)
  const secaoRef = useRef<HTMLElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const pronto = () => setVideoPronto(true)
    video.addEventListener('loadedmetadata', pronto)
    if (video.readyState >= 1) pronto()
    return () => video.removeEventListener('loadedmetadata', pronto)
  }, [])

  useEffect(() => {
    if (!videoPronto || reduzido || celular) return
    const video = videoRef.current
    if (video) video.currentTime = 0.04
  }, [videoPronto, reduzido, celular])

  useEffect(() => {
    if (reduzido) return
    const secao = secaoRef.current
    if (!secao) return
    let frame = 0
    const atualizar = () => {
      const altura = secao.offsetHeight
      const vh = window.innerHeight
      const topo = secao.getBoundingClientRect().top
      const p = Math.min(1, Math.max(0, -topo / Math.max(1, altura - vh)))
      setProgresso(p)
      const video = videoRef.current
      if (!celular && video && videoPronto && Number.isFinite(video.duration) && video.duration > 0) {
        const alvo = Math.min(video.duration - 0.05, p * video.duration)
        if (Math.abs(video.currentTime - alvo) > 0.04) {
          try { video.currentTime = alvo } catch { /* busca indisponível */ }
        }
      }
    }
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(atualizar)
    }
    atualizar()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [reduzido, celular, videoPronto])

  const indiceAtivo = reduzido
    ? 0
    : MOMENTOS.reduce((acc, momento, indice) => (progresso >= momento.de ? indice : acc), 0)

  return (
    <section ref={secaoRef} className={`hero ${reduzido ? 'hero--estatico' : ''}`} aria-label="Inácio Bombas">
      <div className="hero-palco">
        {reduzido ? (
          <img className="hero-midia" src="/images/poster-hero.webp" alt="" aria-hidden="true" />
        ) : (
          <video
            ref={videoRef}
            className="hero-midia"
            src="/video-background.mp4"
            poster="/images/poster-hero.webp"
            muted
            playsInline
            preload="auto"
            autoPlay={celular}
            loop={celular}
            tabIndex={-1}
            aria-hidden="true"
          />
        )}
        <div className="hero-sombra" aria-hidden="true" />
        <h1 className="sr-only">Inácio Bombas — manutenção, instalação e venda de bombas em São João de Meriti e região</h1>
        <div className="hero-conteudo">
          <div className="hero-textos">
            {MOMENTOS.map((momento, indice) => {
              if (reduzido && indice > 0) return null
              return (
                <div key={momento.titulo} className={`hero-momento ${indice === indiceAtivo ? 'hero-momento--ativo' : ''}`} aria-hidden={indice !== indiceAtivo}>
                  {indice === 0 && <Sobrescrito>Manutenção e instalação de bombas</Sobrescrito>}
                  <p className="hero-titulo">{momento.titulo}</p>
                  <p className="hero-apoio">{momento.texto}</p>
                </div>
              )
            })}
          </div>
          <div className="hero-rodape">
            <div className="hero-acoes">
              <Botao href={linkWhatsApp(site)} target="_blank" rel="noopener" className="botao--whats">
                <IconeWhatsApp /> Chamar no WhatsApp
              </Botao>
              <a className="hero-link" href="#servicos">Ver serviços <Icone nome="seta" /></a>
            </div>
            {!reduzido && progresso < 0.08 && <p className="hero-dica" aria-hidden="true"><span />Role para continuar</p>}
          </div>
        </div>
      </div>
    </section>
  )
}

/* ---------- topo ---------- */

function Topo() {
  const [solido, setSolido] = useState(false)
  const [menuAberto, setMenuAberto] = useState(false)
  const site = useSite()
  const topoRef = useRef<HTMLElement>(null)
  const botaoRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const onScroll = () => setSolido(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (!menuAberto) return
    const fecharNoEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuAberto(false)
        botaoRef.current?.focus()
      }
    }
    const fecharFora = (event: PointerEvent) => {
      if (!topoRef.current?.contains(event.target as Node)) setMenuAberto(false)
    }
    const overflowAnterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', fecharNoEsc)
    document.addEventListener('pointerdown', fecharFora)
    return () => {
      document.body.style.overflow = overflowAnterior
      window.removeEventListener('keydown', fecharNoEsc)
      document.removeEventListener('pointerdown', fecharFora)
    }
  }, [menuAberto])

  useEffect(() => {
    const aoRedimensionar = () => { if (window.innerWidth > 1000) setMenuAberto(false) }
    window.addEventListener('resize', aoRedimensionar)
    return () => window.removeEventListener('resize', aoRedimensionar)
  }, [])

  const fechar = () => setMenuAberto(false)

  return (
    <header ref={topoRef} className={`topo ${solido || menuAberto ? 'topo--solido' : ''}`}>
      <a href="/" className="marca" aria-label="Inácio Bombas — início">
        <img src={site.logo} alt="" width="42" height="42" className="marca-icone" />
        <span className="marca-texto">
          <span className="marca-nome">Inácio Bombas</span>
          <span className="marca-sub">Manutenção e instalação</span>
        </span>
      </a>
      <button ref={botaoRef} className="menu-botao" type="button" aria-expanded={menuAberto} aria-controls="menu-principal" onClick={() => setMenuAberto((aberto) => !aberto)}>
        <Icone nome={menuAberto ? 'fechar' : 'menu'} />
        <span>{menuAberto ? 'Fechar' : 'Menu'}</span>
      </button>
      <nav id="menu-principal" className={`menu ${menuAberto ? 'menu--aberto' : ''}`} aria-label="Navegação principal">
        <a href="#servicos" onClick={fechar}>Serviços</a>
        <a href="#segmentos" onClick={fechar}>Segmentos</a>
        <a href="#sobre" onClick={fechar}>Sobre</a>
        <a href="#processo" onClick={fechar}>Como funciona</a>
        <a href="#obras" onClick={fechar}>Obras</a>
        <a href="#localizacao" onClick={fechar}>Onde estamos</a>
        <Link className="menu-login" to="/login" onClick={fechar} aria-label="Entrar no painel administrativo">Login</Link>
        <a className="botao botao--pequeno" href={linkWhatsApp(site)} target="_blank" rel="noopener" onClick={fechar}>WhatsApp</a>
      </nav>
    </header>
  )
}

/* ---------- serviços ---------- */

const SERVICOS: Array<{ icone: IconeNome; titulo: string; texto: string }> = [
  { icone: 'manutencao', titulo: 'Manutenção de bombas', texto: 'Revisão, limpeza, troca de vedação e teste do equipamento.' },
  { icone: 'instalacao', titulo: 'Instalação', texto: 'Montagem da bomba, ajuste de pressão e conexões hidráulicas.' },
  { icone: 'venda', titulo: 'Venda de bombas', texto: 'Equipamentos novos com orientação para escolher o modelo certo.' },
  { icone: 'projeto', titulo: 'Projetos e pressurização', texto: 'Solução para caixa d’água, chuveiro fraco e falta de pressão.' },
  { icone: 'plantao', titulo: 'Plantão de atendimento', texto: 'Chamados de bomba parada, conforme a disponibilidade da equipe.' },
  { icone: 'pecas', titulo: 'Peças e garantia', texto: 'Peças de reposição e serviços com garantia.' },
]

function Servicos() {
  const site = useSite()
  return (
    <Secao id="servicos" rotulo="servicos-titulo">
      <div className="secao-topo">
        <Sobrescrito>Serviços</Sobrescrito>
        <h2 id="servicos-titulo">Manutenção, instalação e venda de bombas</h2>
        <p>Atendimento residencial, comercial e industrial. A equipe avalia o equipamento e indica o que precisa ser feito antes de qualquer serviço.</p>
      </div>
      <div className="servicos-grade">
        {SERVICOS.map((servico, indice) => (
          <Revelar key={servico.titulo} className="servico" atraso={indice * 45}>
            <span className="servico-icone"><Icone nome={servico.icone} /></span>
            <h3>{servico.titulo}</h3>
            <p>{servico.texto}</p>
          </Revelar>
        ))}
      </div>
      <div className="secao-acao">
        <p>Não sabe qual é o problema? Mande uma foto da bomba no WhatsApp.</p>
        <Botao href={linkWhatsApp(site, 'Olá! Pode me ajudar a identificar o problema da minha bomba?')} target="_blank" rel="noopener">Pedir avaliação</Botao>
      </div>
    </Secao>
  )
}

/* ---------- segmentos ---------- */

const SEGMENTOS: Array<{ icone: IconeNome; titulo: string; texto: string }> = [
  {
    icone: 'shopping',
    titulo: 'Shoppings de Alto Fluxo',
    texto: 'Soluções em bombeamento, pressurização e sistemas térmicos para shoppings que dependem de uma operação eficiente e segura. Atuamos para reduzir riscos, evitar paradas e garantir conforto para lojistas e clientes.',
  },
  {
    icone: 'hospital',
    titulo: 'Hospitais de Alto Fluxo',
    texto: 'Soluções hidráulicas e térmicas desenvolvidas para ambientes que exigem segurança, continuidade e alta confiabilidade. Atuamos para que sistemas críticos operem com eficiência e sem surpresas, preservando o que mais importa: a vida.',
  },
  {
    icone: 'academia',
    titulo: 'Clubes e Academias de Alto Fluxo',
    texto: 'Sistemas de bombeamento, pressurização e aquecimento projetados para suportar picos de uso e alta demanda. Mais segurança, mais conforto e menos risco de interrupções que impactem seus clientes.',
  },
  {
    icone: 'condominio',
    titulo: 'Condomínios de Alto Padrão',
    texto: 'Soluções técnicas em bombeamento, pressurização e sistemas térmicos para condomínios que não aceitam imprevistos. Atuamos para entregar mais eficiência, segurança hídrica e confiabilidade na rotina dos moradores.',
  },
  {
    icone: 'industria',
    titulo: 'Indústrias, Galpões e Fábricas',
    texto: 'Soluções robustas em bombeamento, pressurização e transferência térmica, pensadas para processos industriais que não podem correr riscos. Reduzimos paradas, otimizamos eficiência e entregamos suporte técnico especializado.',
  },
]

function Segmentos() {
  const site = useSite()
  return (
    <Secao id="segmentos" rotulo="segmentos-titulo">
      <div className="secao-topo">
        <Sobrescrito>Segmentos</Sobrescrito>
        <h2 id="segmentos-titulo">Serviço altamente especializado para</h2>
      </div>
      <div className="segmentos-grade">
        {SEGMENTOS.map((segmento, indice) => (
          <Revelar key={segmento.titulo} className="segmento" atraso={indice * 55}>
            <span className="segmento-icone"><Icone nome={segmento.icone} /></span>
            <h3>{segmento.titulo}</h3>
            <p>{segmento.texto}</p>
            <a className="segmento-link" href={linkWhatsApp(site, `Olá! Quero saber mais sobre atendimento para ${segmento.titulo}.`)} target="_blank" rel="noopener">
              Saiba mais sobre este serviço <Icone nome="seta" />
            </a>
          </Revelar>
        ))}
      </div>
    </Secao>
  )
}

/* ---------- sobre ---------- */

function Sobre() {
  const site = useSite()
  return (
    <Secao id="sobre" className="secao--alt" rotulo="sobre-titulo">
      <div className="sobre">
        <div className="sobre-texto">
          <Sobrescrito>Quem atende</Sobrescrito>
          <h2 id="sobre-titulo">Bomba é o nosso serviço, não um extra.</h2>
          <p>Manutenção, instalação e venda de bombas para residências, comércios e indústrias. O atendimento é direto pelo WhatsApp: você explica o problema, a equipe avalia o equipamento e combina o serviço.</p>
          <ul className="lista-check">
            <li><Icone nome="check" /> Atendimento residencial, comercial e industrial</li>
            <li><Icone nome="check" /> Manutenção, instalação e venda</li>
            <li><Icone nome="check" /> Peças e serviços com garantia</li>
          </ul>
          <Botao href={linkWhatsApp(site)} target="_blank" rel="noopener">Falar com a equipe</Botao>
        </div>
        <Revelar className="marca-painel">
          <img src="/og.jpg" alt="Logo Inácio Bombas — manutenção e instalações" width="1200" height="630" loading="lazy" />
          <p className="marca-painel-texto">Manutenção e instalações hidráulicas</p>
        </Revelar>
      </div>
    </Secao>
  )
}

/* ---------- processo ---------- */

const PASSOS = [
  { titulo: 'Contato', texto: 'Mande a marca ou modelo da bomba, o endereço e o que está acontecendo pelo WhatsApp.' },
  { titulo: 'Avaliação', texto: 'A equipe verifica o equipamento e indica o que precisa ser feito.' },
  { titulo: 'Orçamento', texto: 'Você recebe o valor e decide se quer seguir com o serviço.' },
  { titulo: 'Execução', texto: 'O serviço é feito e testado no local.' },
]

function Processo() {
  return (
    <Secao id="processo" rotulo="processo-titulo">
      <div className="secao-topo">
        <Sobrescrito>Como funciona</Sobrescrito>
        <h2 id="processo-titulo">Do primeiro contato ao teste final</h2>
        <p>Sem etapa escondida: você acompanha cada passo antes de autorizar o serviço.</p>
      </div>
      <ol className="passos">
        {PASSOS.map((passo, indice) => (
          <Revelar className="passo" key={passo.titulo} atraso={indice * 60}>
            <span className="passo-num">{String(indice + 1).padStart(2, '0')}</span>
            <h3>{passo.titulo}</h3>
            <p>{passo.texto}</p>
          </Revelar>
        ))}
      </ol>
    </Secao>
  )
}

/* ---------- obras ---------- */

function Obras() {
  const site = useSite()
  const [obras, setObras] = useState<Work[] | null>(null)
  const [fotos, setFotos] = useState<WorkPhoto[] | null>(null)
  const [falhou, setFalhou] = useState(false)
  const [album, setAlbum] = useState<Album | null>(null)
  const [foto, setFoto] = useState(0)
  const [zoom, setZoom] = useState(false)
  const fecharRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let ativo = true
    Promise.all([
      api<{ works: Work[] }>('/api/works'),
      api<{ photos: WorkPhoto[] }>('/api/gallery'),
    ])
      .then(([resultadoObras, resultadoFotos]) => {
        if (!ativo) return
        setObras(resultadoObras.works)
        setFotos(resultadoFotos.photos)
      })
      .catch(() => { if (ativo) { setObras([]); setFotos([]); setFalhou(true) } })
    return () => { ativo = false }
  }, [])

  useEffect(() => {
    if (!album) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAlbum(null)
      if (event.key === 'ArrowRight') setFoto((atual) => (atual + 1) % Math.max(1, album.photos.length))
      if (event.key === 'ArrowLeft') setFoto((atual) => (atual - 1 + Math.max(1, album.photos.length)) % Math.max(1, album.photos.length))
    }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    fecharRef.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [album])

  useEffect(() => { setZoom(false) }, [foto, album])

  const abrirObra = (obra: Work) => {
    setAlbum({ titulo: obra.title, subtitulo: obra.service, photos: obra.photos })
    setFoto(0)
  }
  const abrirGaleria = (inicio = 0) => {
    if (!fotos?.length) return
    setAlbum({ titulo: 'Fotos dos serviços', subtitulo: 'Enviadas pela equipe', photos: fotos })
    setFoto(inicio)
  }
  const fotoAtual = album?.photos[foto]
  const exibindoFotos = obras !== null && obras.length === 0 && (fotos?.length ?? 0) > 0

  return (
    <Secao id="obras" className="secao--alt" rotulo="obras-titulo">
      <div className="secao-topo">
        <Sobrescrito>{exibindoFotos ? 'Fotos enviadas' : 'Obras recentes'}</Sobrescrito>
        <h2 id="obras-titulo">{exibindoFotos ? 'Serviços em fotos' : 'Serviços entregues'}</h2>
        <p>{exibindoFotos ? 'Fotos enviadas pela equipe no painel. Toque em uma foto para ampliar.' : 'Registros de serviços realizados pela equipe. Toque em uma foto para ver os detalhes.'}</p>
      </div>

      {obras === null && (
        <div className="obras-grade" aria-hidden="true">
          {[0, 1, 2].map((item) => <div className="obra obra--esqueleto" key={item} />)}
        </div>
      )}

      {exibindoFotos && fotos && (
        <div className="obras-grade fotos-grade">
          {fotos.map((item, indice) => (
            <Revelar className="obra" key={item.id} atraso={indice * 40}>
              <button type="button" className="obra-foto" onClick={() => abrirGaleria(indice)} aria-label={item.alt || 'Ampliar foto'}>
                <img src={item.thumb} alt={item.alt || 'Foto de serviço realizado'} loading="lazy" />
                <span className="foto-ampliar"><Icone nome="zoom" /> Ampliar</span>
              </button>
            </Revelar>
          ))}
        </div>
      )}

      {obras !== null && obras.length === 0 && !exibindoFotos && (
        <Revelar className="obras-vazio">
          <span className="obras-vazio-icone"><Icone nome="camera" /></span>
          <h3>{falhou ? 'Não foi possível carregar as obras agora' : 'As fotos dos últimos serviços estão sendo organizadas'}</h3>
          <p>{falhou ? 'Você pode falar com a equipe pelo WhatsApp para ver serviços parecidos.' : 'Enquanto isso, peça referências e fotos de serviços parecidos pelo WhatsApp.'}</p>
          <Botao href={linkWhatsApp(site, 'Olá! Gostaria de ver fotos de serviços de bomba já realizados.')} target="_blank" rel="noopener">Pedir referências</Botao>
        </Revelar>
      )}

      {obras !== null && obras.length > 0 && (
        <div className="obras-grade">
          {obras.slice(0, 6).map((obra, indice) => (
            <Revelar className="obra" key={obra.id} atraso={indice * 50}>
              {obra.photos[0] && (
                <button type="button" className="obra-foto" onClick={() => abrirObra(obra)} aria-label={`Ver fotos: ${obra.title}`}>
                  <img src={obra.photos[0].thumb} alt={obra.photos[0].alt || obra.title} loading="lazy" />
                  {obra.photos.length > 1 && <span className="obra-contagem">{obra.photos.length} fotos</span>}
                </button>
              )}
              <div className="obra-corpo">
                <p className="obra-meta">
                  <span>{obra.service}</span>
                  {obra.location && <span>{obra.location}</span>}
                  {obra.workDate && <span>{formatarData(obra.workDate)}</span>}
                </p>
                <h3>{obra.title}</h3>
                {obra.description && <p className="obra-desc">{obra.description}</p>}
              </div>
            </Revelar>
          ))}
        </div>
      )}

      {album && fotoAtual && (
        <div className="galeria" role="dialog" aria-modal="true" aria-label={`Fotos: ${album.titulo}`} onClick={() => setAlbum(null)}>
          <div className="galeria-caixa" onClick={(event) => event.stopPropagation()}>
            <div className="galeria-topo">
              <div>
                <p className="sobrescrito">{album.subtitulo}</p>
                <h3>{album.titulo}</h3>
              </div>
              <div className="galeria-acoes">
                <button type="button" className="icone-botao" onClick={() => setZoom((valor) => !valor)} aria-label={zoom ? 'Reduzir imagem' : 'Ampliar imagem'} aria-pressed={zoom} title={zoom ? 'Reduzir imagem' : 'Ampliar imagem'}>
                  <Icone nome="zoom" />
                </button>
                <button ref={fecharRef} type="button" className="galeria-fechar" onClick={() => setAlbum(null)} aria-label="Fechar galeria">
                  <Icone nome="fechar" />
                </button>
              </div>
            </div>
            <div
              className={`galeria-palco ${zoom ? 'galeria-palco--zoom' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => setZoom((valor) => !valor)}
              onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setZoom((valor) => !valor) } }}
              aria-label={zoom ? 'Reduzir imagem' : 'Ampliar imagem'}
            >
              <img className="galeria-imagem" src={fotoAtual.url} alt={fotoAtual.alt || album.titulo} />
            </div>
            <p className="galeria-dica"><Icone nome="zoom" /> {zoom ? 'Clique na foto para reduzir' : 'Clique na foto para ver mais perto'}</p>
            {album.photos.length > 1 && (
              <>
                <div className="galeria-nav">
                  <button type="button" onClick={() => setFoto((foto + album.photos.length - 1) % album.photos.length)} aria-label="Foto anterior"><Icone nome="voltar" /></button>
                  <span>{foto + 1} / {album.photos.length}</span>
                  <button type="button" onClick={() => setFoto((foto + 1) % album.photos.length)} aria-label="Próxima foto"><Icone nome="seta" /></button>
                </div>
                <div className="galeria-minis">
                  {album.photos.map((item, indice) => (
                    <button key={item.id} type="button" className={indice === foto ? 'ativo' : ''} onClick={() => setFoto(indice)} aria-label={`Ver foto ${indice + 1}`}>
                      <img src={item.thumb} alt="" />
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </Secao>
  )
}

/* ---------- localização ---------- */

function Localizacao() {
  const site = useSite()
  return (
    <Secao id="localizacao" rotulo="localizacao-titulo">
      <div className="localizacao">
        <div>
          <Sobrescrito>Onde estamos</Sobrescrito>
          <h2 id="localizacao-titulo">São João de Meriti e região</h2>
          <p>A base fica em São João de Meriti, na Baixada Fluminense. O deslocamento é combinado junto com o orçamento, antes da visita.</p>
          <Botao href={linkWhatsApp(site, 'Olá! Queria saber se vocês atendem no meu endereço.')} target="_blank" rel="noopener">Consultar atendimento</Botao>
        </div>
        <Revelar className="localizacao-cartao">
          <span className="localizacao-icone"><Icone nome="local" /></span>
          <p className="localizacao-cidade">São João de Meriti</p>
          <p className="localizacao-estado">Rio de Janeiro — RJ</p>
          <p className="localizacao-nota">Atendimento residencial, comercial e industrial.</p>
        </Revelar>
      </div>
    </Secao>
  )
}

/* ---------- contato ---------- */

function Contato() {
  const site = useSite()
  const [status, setStatus] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const [erros, setErros] = useState<Record<string, string>>({})
  const [enviando, setEnviando] = useState(false)

  async function enviar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (enviando) return
    const formulario = event.currentTarget
    const dados = new FormData(formulario)
    const payload = {
      name: String(dados.get('name') ?? '').trim(),
      phone: String(dados.get('phone') ?? '').trim(),
      service: String(dados.get('service') ?? '').trim(),
      city: String(dados.get('city') ?? '').trim(),
      details: String(dados.get('details') ?? '').trim(),
      website: String(dados.get('website') ?? ''),
    }
    const novosErros: Record<string, string> = {}
    if (payload.name.length < 2) novosErros.name = 'Informe seu nome.'
    if (payload.phone.replace(/\D/g, '').length < 10) novosErros.phone = 'Informe o WhatsApp com DDD.'
    if (payload.city.length < 2) novosErros.city = 'Informe o bairro e a cidade.'
    setErros(novosErros)
    if (Object.keys(novosErros).length) {
      setStatus({ tipo: 'erro', texto: 'Confira os campos destacados.' })
      return
    }
    setEnviando(true)
    setStatus(null)
    try {
      await api('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      formulario.reset()
      setStatus({ tipo: 'ok', texto: 'Recebido! A equipe responde pelo WhatsApp.' })
    } catch (erro) {
      setStatus({ tipo: 'erro', texto: erro instanceof Error ? erro.message : 'Não foi possível enviar. Chame no WhatsApp.' })
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Secao id="contato" className="secao--alt" rotulo="contato-titulo">
      <div className="contato">
        <div className="contato-info">
          <Sobrescrito>Contato</Sobrescrito>
          <h2 id="contato-titulo">Conte o que está acontecendo</h2>
          <p>Preencha os campos ou chame direto no WhatsApp. O retorno é feito pelo mesmo número que você informar.</p>
          <div className="canais">
            <a className="canal" href={linkWhatsApp(site)} target="_blank" rel="noopener">
              <span className="canal-icone canal-icone--whats"><IconeWhatsApp /></span>
              <span><strong>WhatsApp</strong><small>{formatarTelefone(site.whatsapp)}</small></span>
            </a>
            <a className="canal" href={`tel:+${site.telefone}`}>
              <span className="canal-icone"><Icone nome="telefone" /></span>
              <span><strong>Telefone</strong><small>{formatarTelefone(site.telefone)}</small></span>
            </a>
            {site.email && (
              <a className="canal" href={`mailto:${site.email}`}>
                <span className="canal-icone"><Icone nome="email" /></span>
                <span><strong>E-mail</strong><small>{site.email}</small></span>
              </a>
            )}
            <div className="canal">
              <span className="canal-icone"><Icone nome="local" /></span>
              <span><strong>{site.regiao}</strong><small>Atendimento residencial, comercial e industrial</small></span>
            </div>
          </div>
        </div>

        <Revelar className="contato-form">
          <form className="form" onSubmit={enviar} noValidate>
            <div className={`campo campo--inteiro ${erros.name ? 'campo--erro' : ''}`}>
              <label htmlFor="name">Nome</label>
              <input id="name" name="name" autoComplete="name" aria-invalid={Boolean(erros.name)} aria-describedby={erros.name ? 'erro-name' : undefined} />
              {erros.name && <span className="campo-erro" id="erro-name">{erros.name}</span>}
            </div>
            <div className={`campo ${erros.phone ? 'campo--erro' : ''}`}>
              <label htmlFor="phone">WhatsApp com DDD</label>
              <input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(21) 99999-9999" aria-invalid={Boolean(erros.phone)} aria-describedby={erros.phone ? 'erro-phone' : undefined} />
              {erros.phone && <span className="campo-erro" id="erro-phone">{erros.phone}</span>}
            </div>
            <div className={`campo ${erros.city ? 'campo--erro' : ''}`}>
              <label htmlFor="city">Bairro e cidade</label>
              <input id="city" name="city" autoComplete="address-level2" aria-invalid={Boolean(erros.city)} aria-describedby={erros.city ? 'erro-city' : undefined} />
              {erros.city && <span className="campo-erro" id="erro-city">{erros.city}</span>}
            </div>
            <div className="campo campo--inteiro">
              <label htmlFor="service">Assunto</label>
              <select id="service" name="service" defaultValue="">
                <option value="">Selecione</option>
                <option value="Manutenção">Manutenção</option>
                <option value="Instalação">Instalação</option>
                <option value="Venda de bomba">Venda de bomba</option>
                <option value="Pressurização">Pressurização</option>
                <option value="Não sei / outro">Não sei / outro</option>
              </select>
            </div>
            <div className="campo campo--inteiro">
              <label htmlFor="details">Detalhes (opcional)</label>
              <textarea id="details" name="details" rows={4} placeholder="Marca/modelo da bomba, o que está acontecendo, há quanto tempo..." />
            </div>
            <div className="pote" aria-hidden="true">
              <label htmlFor="website">Site</label>
              <input id="website" name="website" tabIndex={-1} autoComplete="off" />
            </div>
            <div className="campo campo--inteiro form-rodape">
              <Botao type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar pedido'}</Botao>
              <p className="nota">Seus dados são usados apenas para responder este contato.</p>
            </div>
            {status && <p className={`form-status form-status--${status.tipo}`} role="status">{status.texto}</p>}
          </form>
        </Revelar>
      </div>
    </Secao>
  )
}

/* ---------- rodapé ---------- */

function Rodape() {
  const site = useSite()
  return (
    <footer className="rodape">
      <div className="container">
        <div className="rodape-grade">
          <div className="rodape-marca">
            <div className="rodape-logo">
              <img src="/marca-icone.webp" alt="" width="40" height="40" loading="lazy" />
              <strong>Inácio Bombas</strong>
            </div>
            <p>Manutenção, instalação e venda de bombas. Atendimento residencial, comercial e industrial.</p>
          </div>
          <nav className="rodape-col" aria-label="Links do site">
            <strong>Site</strong>
            <a href="#servicos">Serviços</a>
            <a href="#sobre">Sobre</a>
            <a href="#obras">Obras</a>
            <a href="#contato">Contato</a>
          </nav>
          <div className="rodape-col">
            <strong>Contato</strong>
            <a href={linkWhatsApp(site)} target="_blank" rel="noopener">WhatsApp {formatarTelefone(site.whatsapp)}</a>
            <a href={`tel:+${site.telefone}`}>Ligar agora</a>
            {site.email && <a href={`mailto:${site.email}`}>{site.email}</a>}
            <span>{site.regiao}</span>
          </div>
        </div>
        <div className="rodape-base">
          <span>© {new Date().getFullYear()} Inácio Bombas</span>
          <Link to="/login">Área do administrador</Link>
        </div>
      </div>
    </footer>
  )
}

function WhatsAppFlutuante() {
  const site = useSite()
  const [visivel, setVisivel] = useState(false)

  useEffect(() => {
    const atualizar = () => {
      const contato = document.getElementById('contato')?.getBoundingClientRect()
      const sobreContato = contato ? contato.top < window.innerHeight * 0.85 && contato.bottom > 0 : false
      setVisivel(window.scrollY > window.innerHeight * 0.6 && !sobreContato)
    }
    atualizar()
    window.addEventListener('scroll', atualizar, { passive: true })
    window.addEventListener('resize', atualizar)
    return () => {
      window.removeEventListener('scroll', atualizar)
      window.removeEventListener('resize', atualizar)
    }
  }, [])

  return (
    <a
      className={`whats-flutuante ${visivel ? 'whats-flutuante--visivel' : ''}`}
      href={linkWhatsApp(site)}
      target="_blank"
      rel="noopener"
      aria-label="Falar no WhatsApp"
      aria-hidden={!visivel}
      tabIndex={visivel ? 0 : -1}
    >
      <IconeWhatsApp />
    </a>
  )
}

function Publico() {
  return (
    <>
      <a className="pular" href="#conteudo">Pular para o conteúdo</a>
      <Topo />
      <main id="conteudo" tabIndex={-1}>
        <Abertura />
        <Servicos />
        <Segmentos />
        <Sobre />
        <Processo />
        <Obras />
        <Localizacao />
        <Contato />
      </main>
      <Rodape />
      <WhatsAppFlutuante />
    </>
  )
}

/* ---------- painel ---------- */

function AdminLayout() {
  const [usuario, setUsuario] = useState<AdminUser | null>(null)
  const site = useSite()
  const [carregando, setCarregando] = useState(true)
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    let ativo = true
    api<{ user: AdminUser }>('/api/auth/me')
      .then((resultado) => { if (ativo) setUsuario(resultado.user) })
      .catch(() => { if (ativo) navigate(`/login?next=${encodeURIComponent(location.pathname)}`, { replace: true }) })
      .finally(() => { if (ativo) setCarregando(false) })
    return () => { ativo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate])

  async function sair() {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => undefined)
    navigate('/')
  }

  if (carregando) return <div className="admin-carregando">Carregando painel…</div>
  if (!usuario) return null

  return (
    <div className="admin">
      <header className="admin-topo">
        <Link to="/admin/obras" className="marca">
          <img src={site.logo} alt="" width="36" height="36" className="marca-icone" />
          <span className="marca-texto"><span className="marca-nome">Painel Inácio</span><span className="marca-sub">Administração</span></span>
        </Link>
        <nav className="admin-menu" aria-label="Navegação do painel">
          <Link className={location.pathname.startsWith('/admin/obras') ? 'ativo' : ''} to="/admin/obras">Obras</Link>
          <Link className={location.pathname.startsWith('/admin/mensagens') ? 'ativo' : ''} to="/admin/mensagens">Mensagens</Link>
          <Link className={location.pathname.startsWith('/admin/site') ? 'ativo' : ''} to="/admin/site">Site</Link>
          <Link className={location.pathname.startsWith('/admin/seguranca') ? 'ativo' : ''} to="/admin/seguranca">Segurança</Link>
          <a href="/" target="_blank" rel="noopener">Ver site</a>
        </nav>
        <div className="admin-usuario">
          <span title={usuario.email}>{usuario.name}</span>
          <button type="button" className="botao botao--secundario botao--mini" onClick={sair}>Sair</button>
        </div>
      </header>
      <main className="admin-main"><Outlet /></main>
    </div>
  )
}

function FormObra({ obra, onSalvo, onCancelar }: { obra: Work | null; onSalvo: (obra: Work) => void; onCancelar: () => void }) {
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  async function salvar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (salvando) return
    const dados = new FormData(event.currentTarget)
    const payload = {
      title: String(dados.get('title') ?? '').trim(),
      service: String(dados.get('service') ?? '').trim(),
      description: String(dados.get('description') ?? '').trim(),
      workDate: String(dados.get('workDate') ?? '') || null,
      location: String(dados.get('location') ?? '').trim() || null,
      published: dados.get('published') === 'on',
    }
    if (!payload.title || !payload.service) {
      setErro('Título e tipo de serviço são obrigatórios.')
      return
    }
    setSalvando(true)
    setErro('')
    try {
      const resultado = obra
        ? await api<{ work: Work }>(`/api/admin/works/${obra.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        : await api<{ work: Work }>('/api/admin/works', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      onSalvo(resultado.work)
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível salvar.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <form className="admin-form painel" onSubmit={salvar}>
      <div className="admin-form-topo">
        <h2>{obra ? 'Editar obra' : 'Nova obra'}</h2>
        <button type="button" className="icone-botao" onClick={onCancelar} aria-label="Fechar formulário"><Icone nome="fechar" /></button>
      </div>
      <div className="campo">
        <label htmlFor="work-title">Título</label>
        <input id="work-title" name="title" defaultValue={obra?.title ?? ''} required maxLength={120} />
      </div>
      <div className="campo">
        <label htmlFor="work-service">Serviço</label>
        <input id="work-service" name="service" defaultValue={obra?.service ?? ''} required maxLength={80} placeholder="Manutenção, instalação, venda..." />
      </div>
      <div className="campo">
        <label htmlFor="work-date">Data</label>
        <input id="work-date" name="workDate" type="date" defaultValue={obra?.workDate ?? ''} />
      </div>
      <div className="campo">
        <label htmlFor="work-location">Local</label>
        <input id="work-location" name="location" defaultValue={obra?.location ?? ''} maxLength={100} placeholder="Bairro, cidade" />
      </div>
      <div className="campo campo--inteiro">
        <label htmlFor="work-description">Descrição</label>
        <textarea id="work-description" name="description" rows={4} defaultValue={obra?.description ?? ''} maxLength={1600} placeholder="O que foi feito no serviço." />
      </div>
      <label className="check">
        <input type="checkbox" name="published" defaultChecked={obra?.published ?? false} />
        <span>Publicar no site</span>
      </label>
      {erro && <p className="form-status form-status--erro" role="alert">{erro}</p>}
      <div className="admin-form-acoes">
        <Botao type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar obra'}</Botao>
        <button type="button" className="botao botao--secundario" onClick={onCancelar}>Cancelar</button>
      </div>
      {!obra && <p className="nota">Depois de salvar, use “Fotos” para enviar as imagens do serviço.</p>}
    </form>
  )
}

// Reduz a foto no navegador antes de enviar: economiza banda e cabe no limite de 4,5 MB da Vercel.
async function reduzirFoto(arquivo: File): Promise<File> {
  if (!arquivo.type.startsWith('image/') || arquivo.size < 350 * 1024) return arquivo
  try {
    const bitmap = await createImageBitmap(arquivo)
    const escala = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
    const largura = Math.max(1, Math.round(bitmap.width * escala))
    const altura = Math.max(1, Math.round(bitmap.height * escala))
    const canvas = document.createElement('canvas')
    canvas.width = largura
    canvas.height = altura
    const contexto = canvas.getContext('2d')
    if (!contexto) return arquivo
    contexto.drawImage(bitmap, 0, 0, largura, altura)
    bitmap.close?.()
    const blob = await new Promise<Blob | null>((resolver) => canvas.toBlob(resolver, 'image/webp', 0.82))
    if (!blob) return arquivo
    return new File([blob], arquivo.name.replace(/\.[^.]+$/, '') + '.webp', { type: 'image/webp' })
  } catch {
    return arquivo
  }
}

function PainelFotos({ obra, onMudou }: { obra: Work; onMudou: () => Promise<void> }) {
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')

  async function enviar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formulario = event.currentTarget
    const dados = new FormData(formulario)
    const arquivos = dados.getAll('photos').filter((item): item is File => item instanceof File && item.size > 0)
    if (!arquivos.length) {
      setErro('Selecione pelo menos uma foto.')
      return
    }
    setEnviando(true)
    setErro('')
    try {
      const alt = String(dados.get('alt') ?? '').trim() || obra.title
      const preparadas: File[] = []
      for (const arquivo of arquivos) preparadas.push(await reduzirFoto(arquivo))
      // A Vercel limita o corpo da requisição a ~4,5 MB: envia em lotes seguros.
      const lotes: File[][] = []
      let lote: File[] = []
      let tamanho = 0
      for (const arquivo of preparadas) {
        if (lote.length && (tamanho + arquivo.size > 3.5 * 1024 * 1024 || lote.length >= 8)) {
          lotes.push(lote)
          lote = []
          tamanho = 0
        }
        lote.push(arquivo)
        tamanho += arquivo.size
      }
      if (lote.length) lotes.push(lote)
      for (const parte of lotes) {
        const corpo = new FormData()
        for (const arquivo of parte) corpo.append('photos', arquivo)
        corpo.append('alt', alt)
        await api(`/api/admin/works/${obra.id}/photos`, { method: 'POST', body: corpo })
      }
      formulario.reset()
      await onMudou()
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Falha no upload.')
    } finally {
      setEnviando(false)
    }
  }

  async function remover(id: number) {
    if (!window.confirm('Excluir esta foto?')) return
    setErro('')
    try {
      await api(`/api/admin/photos/${id}`, { method: 'DELETE' })
      await onMudou()
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível excluir.')
    }
  }

  return (
    <div className="fotos-painel">
      <div className="fotos-topo">
        <h3>Fotos da obra</h3>
        <span>{obra.photos.length} {obra.photos.length === 1 ? 'foto' : 'fotos'}</span>
      </div>
      {obra.photos.length > 0 && (
        <div className="fotos-grade">
          {obra.photos.map((item) => (
            <figure key={item.id} className="foto-item">
              <img src={item.thumb} alt={item.alt || obra.title} />
              <button type="button" onClick={() => remover(item.id)} aria-label={`Excluir foto ${item.alt || obra.title}`}>
                <Icone nome="fechar" />
              </button>
            </figure>
          ))}
        </div>
      )}
      <form className="fotos-form" onSubmit={enviar}>
        <div className="campo">
          <label htmlFor={`photos-${obra.id}`}>Enviar fotos (até 8, 12 MB cada)</label>
          <input id={`photos-${obra.id}`} name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple />
        </div>
        <div className="campo">
          <label htmlFor={`alt-${obra.id}`}>Descrição para acessibilidade</label>
          <input id={`alt-${obra.id}`} name="alt" maxLength={200} defaultValue={obra.title} />
        </div>
        <Botao type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar fotos'}</Botao>
      </form>
      {erro && <p className="form-status form-status--erro" role="alert">{erro}</p>}
    </div>
  )
}

function AdminObras() {
  const [obras, setObras] = useState<Work[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [editando, setEditando] = useState<Work | 'nova' | null>(null)
  const [fotosId, setFotosId] = useState<number | null>(null)

  const carregar = useCallback(async () => {
    const resultado = await api<{ works: Work[] }>('/api/admin/works')
    setObras(resultado.works)
  }, [])

  useEffect(() => {
    carregar().catch((falha) => setErro(falha instanceof Error ? falha.message : 'Erro ao carregar.')).finally(() => setCarregando(false))
  }, [carregar])

  async function alternarPublicacao(obra: Work) {
    setErro('')
    try {
      await api(`/api/admin/works/${obra.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: obra.title,
          service: obra.service,
          description: obra.description,
          workDate: obra.workDate,
          location: obra.location,
          published: !obra.published,
        }),
      })
      await carregar()
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível alterar a publicação.')
    }
  }

  async function excluir(obra: Work) {
    if (!window.confirm(`Excluir “${obra.title}”? As fotos também serão removidas.`)) return
    setErro('')
    try {
      await api(`/api/admin/works/${obra.id}`, { method: 'DELETE' })
      if (fotosId === obra.id) setFotosId(null)
      await carregar()
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível excluir.')
    }
  }

  const obraFotos = obras.find((obra) => obra.id === fotosId)

  return (
    <div className="admin-pagina">
      <div className="admin-cabecalho">
        <div>
          <Sobrescrito>Painel</Sobrescrito>
          <h1>Obras</h1>
          <p className="admin-resumo">{obras.length} cadastradas · {obras.filter((obra) => obra.published).length} {obras.filter((obra) => obra.published).length === 1 ? 'publicada' : 'publicadas'} no site</p>
        </div>
        <Botao type="button" onClick={() => { setEditando('nova'); setFotosId(null) }}><Icone nome="mais" /> Nova obra</Botao>
      </div>

      {erro && <p className="admin-erro" role="alert">{erro}</p>}

      {editando && (
        <FormObra
          obra={editando === 'nova' ? null : editando}
          onSalvo={async (obraSalva) => {
            await carregar()
            setEditando(null)
            setFotosId(obraSalva.id)
          }}
          onCancelar={() => setEditando(null)}
        />
      )}

      {carregando ? (
        <p className="admin-vazio">Carregando obras…</p>
      ) : obras.length === 0 ? (
        <div className="admin-vazio">
          <Icone nome="camera" />
          <h2>Nenhuma obra cadastrada</h2>
          <p>Cadastre o primeiro serviço, envie as fotos e marque “Publicar no site” para exibir na página inicial.</p>
          <Botao type="button" onClick={() => setEditando('nova')}>Cadastrar obra</Botao>
        </div>
      ) : (
        <div className="admin-lista">
          {obras.map((obra) => (
            <div className="obra-linha" key={obra.id}>
              {obra.photos[0] ? (
                <img className="obra-linha-foto" src={obra.photos[0].thumb} alt="" />
              ) : (
                <span className="obra-linha-foto obra-linha-foto--vazia" aria-hidden="true"><Icone nome="camera" /></span>
              )}
              <div className="obra-linha-info">
                <div className="obra-linha-titulo">
                  <strong>{obra.title}</strong>
                  <span className={`selo ${obra.published ? 'selo--publicada' : 'selo--rascunho'}`}>{obra.published ? 'Publicada' : 'Rascunho'}</span>
                </div>
                <p>{obra.service}{obra.location ? ` · ${obra.location}` : ''}{obra.workDate ? ` · ${formatarData(obra.workDate)}` : ''}</p>
                <p className="obra-linha-fotos">{obra.photos.length} {obra.photos.length === 1 ? 'foto' : 'fotos'}</p>
              </div>
              <div className="obra-linha-acoes">
                <button type="button" className="botao botao--secundario botao--mini" onClick={() => { setEditando(obra); setFotosId(null) }}>Editar</button>
                <button type="button" className="botao botao--secundario botao--mini" onClick={() => setFotosId(fotosId === obra.id ? null : obra.id)}>Fotos</button>
                <button type="button" className="botao botao--secundario botao--mini" onClick={() => alternarPublicacao(obra)}>{obra.published ? 'Despublicar' : 'Publicar'}</button>
                <button type="button" className="botao botao--perigo botao--mini" onClick={() => excluir(obra)}>Excluir</button>
              </div>
              {fotosId === obra.id && obraFotos && (
                <div className="obra-linha-fotos-painel">
                  <PainelFotos obra={obraFotos} onMudou={carregar} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function AdminMensagens() {
  const [mensagens, setMensagens] = useState<Message[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')

  const carregar = useCallback(async () => {
    const resultado = await api<{ messages: Message[] }>('/api/admin/messages')
    setMensagens(resultado.messages)
  }, [])

  useEffect(() => {
    carregar().catch((falha) => setErro(falha instanceof Error ? falha.message : 'Erro ao carregar.')).finally(() => setCarregando(false))
  }, [carregar])

  async function mudarStatus(id: number, status: Message['status']) {
    setErro('')
    try {
      await api(`/api/admin/messages/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) })
      await carregar()
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível atualizar.')
    }
  }

  async function excluir(mensagem: Message) {
    if (!window.confirm(`Excluir a mensagem de ${mensagem.name}?`)) return
    setErro('')
    try {
      await api(`/api/admin/messages/${mensagem.id}`, { method: 'DELETE' })
      await carregar()
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível excluir.')
    }
  }

  const novos = mensagens.filter((mensagem) => mensagem.status === 'novo').length

  return (
    <div className="admin-pagina">
      <div className="admin-cabecalho">
        <div>
          <Sobrescrito>Painel</Sobrescrito>
          <h1>Mensagens</h1>
          <p className="admin-resumo">{mensagens.length} no total · {novos} novas</p>
        </div>
      </div>

      {erro && <p className="admin-erro" role="alert">{erro}</p>}

      {carregando ? (
        <p className="admin-vazio">Carregando mensagens…</p>
      ) : mensagens.length === 0 ? (
        <div className="admin-vazio">
          <Icone nome="enviar" />
          <h2>Nenhuma mensagem ainda</h2>
          <p>Os pedidos enviados pelo formulário do site aparecem aqui.</p>
        </div>
      ) : (
        <div className="admin-lista">
          {mensagens.map((mensagem) => (
            <article className="msg-card" key={mensagem.id}>
              <div className="msg-topo">
                <div>
                  <strong>{mensagem.name}</strong>
                  <span className={`selo selo--${mensagem.status}`}>{mensagem.status === 'novo' ? 'Nova' : mensagem.status === 'lido' ? 'Lida' : 'Respondida'}</span>
                </div>
                <time dateTime={mensagem.createdAt}>{formatarDataHora(mensagem.createdAt)}</time>
              </div>
              <p className="msg-contato">
                <a href={`https://wa.me/${telefoneWhatsApp(mensagem.phone)}`} target="_blank" rel="noopener">WhatsApp {mensagem.phone}</a>
                {mensagem.city && <span> · {mensagem.city}</span>}
                {mensagem.service && <span> · {mensagem.service}</span>}
              </p>
              {mensagem.details && <p className="msg-detalhes">{mensagem.details}</p>}
              <div className="msg-acoes">
                <a className="botao botao--mini botao--whats" href={`https://wa.me/${telefoneWhatsApp(mensagem.phone)}?text=${encodeURIComponent(`Olá, ${mensagem.name}! Recebemos seu contato pelo site da Inácio Bombas.`)}`} target="_blank" rel="noopener"><IconeWhatsApp /> Responder</a>
                {mensagem.status === 'novo' && <button type="button" className="botao botao--secundario botao--mini" onClick={() => mudarStatus(mensagem.id, 'lido')}>Marcar como lida</button>}
                {mensagem.status !== 'respondido' && <button type="button" className="botao botao--secundario botao--mini" onClick={() => mudarStatus(mensagem.id, 'respondido')}>Marcar como respondida</button>}
                <button type="button" className="botao botao--perigo botao--mini" onClick={() => excluir(mensagem)}>Excluir</button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}

function Login() {
  const site = useSite()
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const proximo = new URLSearchParams(location.search).get('next') || '/admin/obras'

  async function entrar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (enviando) return
    setEnviando(true)
    setErro('')
    try {
      await api<{ user: AdminUser }>('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: senha }),
      })
      navigate(proximo, { replace: true })
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível entrar.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="admin-login">
      <div className="admin-login-caixa">
        <Link to="/" className="admin-login-marca">
          <img src={site.logo} alt="" width="52" height="52" />
          <span>Inácio Bombas</span>
        </Link>
        <h1>Painel de administração</h1>
        <p>Entre para gerenciar as obras publicadas e as mensagens recebidas.</p>
        <form className="admin-login-form" onSubmit={entrar}>
          <div className="campo">
            <label htmlFor="email">E-mail</label>
            <input id="email" name="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" />
          </div>
          <div className="campo">
            <label htmlFor="password">Senha</label>
            <input id="password" name="password" type="password" value={senha} onChange={(event) => setSenha(event.target.value)} required autoComplete="current-password" />
          </div>
          {erro && <p className="form-status form-status--erro" role="alert">{erro}</p>}
          <Botao type="submit" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</Botao>
        </form>
        <Link to="/" className="admin-login-voltar"><Icone nome="voltar" /> Voltar ao site</Link>
      </div>
    </div>
  )
}

function NaoEncontrada() {
  return (
    <div className="erro-pagina">
      <h1>Página não encontrada</h1>
      <p>O endereço acessado não existe.</p>
      <Link className="botao" to="/">Voltar ao site</Link>
    </div>
  )
}

/* ---------- configurações do site ---------- */

type CamposSite = {
  corDestaque: string
  corFundo: string
  corDourado: string
  whatsapp: string
  telefone: string
  email: string
  regiao: string
}

function camposDe(site: SiteConfig): CamposSite {
  return {
    corDestaque: site.corDestaque,
    corFundo: site.corFundo,
    corDourado: site.corDourado,
    whatsapp: site.whatsapp,
    telefone: site.telefone,
    email: site.email,
    regiao: site.regiao,
  }
}

function CorCampo({ rotulo, valor, onMudar }: { rotulo: string; valor: string; onMudar: (valor: string) => void }) {
  return (
    <div className="cor-campo">
      <span>{rotulo}</span>
      <span className="cor-controle">
        <input type="color" value={valor} onChange={(event) => onMudar(event.target.value)} aria-label={rotulo} />
        <input type="text" value={valor} maxLength={7} onChange={(event) => onMudar(event.target.value)} aria-label={`Código da cor ${rotulo}`} />
      </span>
    </div>
  )
}

function AdminSite() {
  const { site, setSite, carregado } = useSiteContext()
  const [campos, setCampos] = useState<CamposSite | null>(null)
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [enviandoLogo, setEnviandoLogo] = useState(false)
  const [logoErro, setLogoErro] = useState('')
  const inputLogo = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (carregado && campos === null) setCampos(camposDe(site))
  }, [carregado, campos, site])

  if (!carregado || !campos) {
    return (
      <div className="admin-pagina">
        <p className="admin-vazio">Carregando configurações…</p>
      </div>
    )
  }

  const atualizar = (campo: keyof CamposSite, valor: string) => setCampos((atual) => (atual ? { ...atual, [campo]: valor } : atual))

  async function salvar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (salvando) return
    setErro('')
    setOk('')
    const body = {
      corDestaque: campos?.corDestaque,
      corFundo: campos?.corFundo,
      corDourado: campos?.corDourado,
      whatsapp: campos?.whatsapp,
      telefone: campos?.telefone,
      email: campos?.email,
      regiao: campos?.regiao,
    }
    setSalvando(true)
    try {
      const resultado = await api<{ settings: SiteConfig }>('/api/admin/site', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      setSite({ ...resultado.settings })
      setCampos(camposDe(resultado.settings))
      setOk('Configurações salvas. Cores, contatos e logo já aparecem no site.')
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível salvar.')
    } finally {
      setSalvando(false)
    }
  }

  async function enviarLogo() {
    const arquivo = inputLogo.current?.files?.[0]
    if (!arquivo) {
      setLogoErro('Selecione uma imagem para o logo.')
      return
    }
    setEnviandoLogo(true)
    setLogoErro('')
    setOk('')
    try {
      const preparada = await reduzirFoto(arquivo)
      const dados = new FormData()
      dados.append('logo', preparada)
      const resultado = await api<{ settings: SiteConfig }>('/api/admin/site/logo', { method: 'POST', body: dados })
      setSite({ ...resultado.settings })
      setOk('Logo atualizado.')
    } catch (falha) {
      setLogoErro(falha instanceof Error ? falha.message : 'Não foi possível enviar o logo.')
    } finally {
      setEnviandoLogo(false)
    }
  }

  async function resetarLogo() {
    setEnviandoLogo(true)
    setLogoErro('')
    setOk('')
    try {
      const resultado = await api<{ settings: SiteConfig }>('/api/admin/site/logo', { method: 'DELETE' })
      setSite({ ...resultado.settings })
      setOk('Logo restaurado para o padrão.')
    } catch (falha) {
      setLogoErro(falha instanceof Error ? falha.message : 'Não foi possível restaurar o logo.')
    } finally {
      setEnviandoLogo(false)
    }
  }

  async function restaurarPadrao() {
    setSalvando(true)
    setErro('')
    setOk('')
    const body = {
      corDestaque: SITE_PADRAO.corDestaque,
      corFundo: SITE_PADRAO.corFundo,
      corDourado: SITE_PADRAO.corDourado,
      whatsapp: SITE_PADRAO.whatsapp,
      telefone: SITE_PADRAO.telefone,
      email: '',
      regiao: SITE_PADRAO.regiao,
    }
    try {
      const resultado = await api<{ settings: SiteConfig }>('/api/admin/site', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      setSite({ ...resultado.settings })
      setCampos(camposDe(resultado.settings))
      setOk('Configurações restauradas para o padrão.')
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível restaurar as configurações.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="admin-pagina">
      <div className="admin-cabecalho">
        <div>
          <Sobrescrito>Painel</Sobrescrito>
          <h1>Site</h1>
          <p className="admin-resumo">Aparência, cores, logo e contatos</p>
        </div>
      </div>

      {erro && <p className="admin-erro" role="alert">{erro}</p>}
      {ok && <p className="form-status form-status--ok" role="status">{ok}</p>}

      <form className="admin-form painel" onSubmit={salvar}>
        <section className="admin-site-secao">
          <h2>Cores do site</h2>
          <p>O fundo fica sempre escuro para manter a leitura; as outras cores são de destaque e detalhe.</p>
          <div className="admin-site-grade">
            <CorCampo rotulo="Cor de destaque" valor={campos.corDestaque} onMudar={(valor) => atualizar('corDestaque', valor)} />
            <CorCampo rotulo="Cor de fundo" valor={campos.corFundo} onMudar={(valor) => atualizar('corFundo', valor)} />
            <CorCampo rotulo="Cor de detalhe" valor={campos.corDourado} onMudar={(valor) => atualizar('corDourado', valor)} />
          </div>
        </section>

        <section className="admin-site-secao">
          <h2>Contatos</h2>
          <p>WhatsApp, telefone, e-mail comercial e região que aparecem no site.</p>
          <div className="campo campo--inteiro">
            <label htmlFor="site-whatsapp">WhatsApp</label>
            <input id="site-whatsapp" type="tel" inputMode="tel" value={campos.whatsapp} maxLength={14} onChange={(event) => atualizar('whatsapp', event.target.value)} />
          </div>
          <div className="campo campo--inteiro">
            <label htmlFor="site-telefone">Telefone</label>
            <input id="site-telefone" type="tel" inputMode="tel" value={campos.telefone} maxLength={14} onChange={(event) => atualizar('telefone', event.target.value)} />
            <p className="nota">Deixe em branco para usar o mesmo número do WhatsApp.</p>
          </div>
          <div className="campo campo--inteiro">
            <label htmlFor="site-email">E-mail comercial</label>
            <input id="site-email" type="email" value={campos.email} maxLength={160} onChange={(event) => atualizar('email', event.target.value)} placeholder="comercial@exemplo.com.br" />
          </div>
          <div className="campo campo--inteiro">
            <label htmlFor="site-regiao">Região</label>
            <input id="site-regiao" value={campos.regiao} maxLength={120} onChange={(event) => atualizar('regiao', event.target.value)} />
          </div>
        </section>

        <section className="admin-site-secao">
          <h2>Logo</h2>
          <p>O logo usado no cabeçalho, no rodapé e na tela de login.</p>
          <div className="admin-logo-grid">
            <div className="logo-site-preview"><img src={site.logo} alt="Logo atual" /></div>
            <div className="admin-site-formulario">
              <div className="campo">
                <label htmlFor="logo">Enviar novo logo</label>
                <input id="logo" ref={inputLogo} type="file" accept="image/png,image/jpeg,image/webp,image/avif,image/svg+xml,image/tiff,image/heif" />
              </div>
              <div className="admin-form-acoes">
                <button type="button" className="botao" disabled={enviandoLogo} onClick={enviarLogo}>Enviar logo</button>
                <button type="button" className="botao botao--secundario" disabled={enviandoLogo} onClick={resetarLogo}>Usar logo padrão</button>
              </div>
            </div>
          </div>
          {logoErro && <p className="form-status form-status--erro" role="alert">{logoErro}</p>}
        </section>

        <div className="admin-form-acoes">
          <Botao type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar configurações'}</Botao>
          <button type="button" className="botao botao--secundario" disabled={salvando} onClick={restaurarPadrao}>Restaurar padrões</button>
        </div>
      </form>
    </div>
  )
}

/* ---------- segurança ---------- */

function AdminSenha() {
  const [atual, setAtual] = useState('')
  const [nova, setNova] = useState('')
  const [confirmar, setConfirmar] = useState('')
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState('')
  const [salvando, setSalvando] = useState(false)

  async function salvar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (salvando) return
    setErro('')
    setOk('')
    if (nova.length < 8) { setErro('A nova senha precisa ter pelo menos 8 caracteres.'); return }
    if (nova !== confirmar) { setErro('A confirmação não confere com a nova senha.'); return }
    if (nova === atual) { setErro('A nova senha deve ser diferente da senha atual.'); return }
    setSalvando(true)
    try {
      await api('/api/auth/password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ currentPassword: atual, newPassword: nova }) })
      setAtual('')
      setNova('')
      setConfirmar('')
      setOk('Senha alterada. Outras sessões foram encerradas; esta continua ativa.')
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível alterar a senha.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="admin-pagina">
      <div className="admin-cabecalho">
        <div>
          <Sobrescrito>Painel</Sobrescrito>
          <h1>Segurança</h1>
          <p className="admin-resumo">Trocar a senha do administrador</p>
        </div>
      </div>
      <form className="admin-form painel" onSubmit={salvar}>
        <div className="admin-form-topo"><h2>Trocar senha</h2></div>
        <div className="campo">
          <label htmlFor="senha-atual">Senha atual</label>
          <input id="senha-atual" type="password" value={atual} onChange={(event) => setAtual(event.target.value)} required autoComplete="current-password" />
        </div>
        <div className="campo">
          <label htmlFor="senha-nova">Nova senha</label>
          <input id="senha-nova" type="password" value={nova} onChange={(event) => setNova(event.target.value)} required minLength={8} autoComplete="new-password" />
        </div>
        <div className="campo">
          <label htmlFor="senha-confirmar">Confirmar nova senha</label>
          <input id="senha-confirmar" type="password" value={confirmar} onChange={(event) => setConfirmar(event.target.value)} required minLength={8} autoComplete="new-password" />
        </div>
        {erro && <p className="form-status form-status--erro" role="alert">{erro}</p>}
        {ok && <p className="form-status form-status--ok" role="status">{ok}</p>}
        <div className="admin-form-acoes"><Botao type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Alterar senha'}</Botao></div>
      </form>
      <p className="nota">A nova senha precisa ter pelo menos 8 caracteres. Depois de trocar, guarde a senha em local seguro e apague <code>server/CREDENCIAIS-ADMIN.txt</code>. Nada é gravado no navegador.</p>
    </div>
  )
}

/* ---------- limite de erro ---------- */

class LimiteDeErro extends Component<{ children: ReactNode }, { falhou: boolean }> {
  state = { falhou: false }

  static getDerivedStateFromError() {
    return { falhou: true }
  }

  componentDidCatch(erro: unknown) {
    console.error('[site] erro inesperado', erro)
  }

  render() {
    if (this.state.falhou) {
      return (
        <div className="erro-pagina">
          <h1>Não foi possível carregar esta página</h1>
          <p>Tente recarregar. Se continuar, fale com a equipe pelo WhatsApp.</p>
          <div className="erro-pagina-acoes">
            <button type="button" className="botao" onClick={() => window.location.reload()}>Recarregar</button>
            <SiteContext.Consumer>
              {({ site }) => (
                <a className="botao botao--secundario" href={linkWhatsApp(site)} target="_blank" rel="noopener">WhatsApp</a>
              )}
            </SiteContext.Consumer>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

function RotaRolar() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  }, [pathname])
  return null
}

function App() {
  return (
    <LimiteDeErro>
      <SiteProvider>
        <BrowserRouter>
        <RotaRolar />
        <Routes>
          <Route path="/" element={<Publico />} />
          <Route path="/login" element={<Login />} />
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<Navigate to="obras" replace />} />
            <Route path="obras" element={<AdminObras />} />
            <Route path="mensagens" element={<AdminMensagens />} />
            <Route path="site" element={<AdminSite />} />
            <Route path="seguranca" element={<AdminSenha />} />
          </Route>
          <Route path="*" element={<NaoEncontrada />} />
        </Routes>
        </BrowserRouter>
      </SiteProvider>
    </LimiteDeErro>
  )
}

export default App
