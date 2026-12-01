import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  BarChart3, Boxes, CalendarRange, ChevronDown, ClipboardList, Database, LayoutDashboard, LogOut, Package, PlusCircle, Settings2, SlidersHorizontal, UserRound, Users,
  type LucideIcon,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { ROTULO_PERFIL, type Perfil } from '../tipos/dominio'
import { Logo } from './Logo'
import { Credito, MarcaDagua } from './Marca'
import { t } from '../i18n/idioma'
import { SeletorIdioma, useIdioma } from '../i18n/contexto'
import { temPreferencia } from '../i18n/idioma'

type Item = { para: string; rotulo: string; icone: LucideIcon; curto?: string }
const INICIO: Item = { para: '/', rotulo: 'Início', icone: LayoutDashboard }
const PEDIDOS: Item = { para: '/pedidos', rotulo: 'Pedidos', icone: ClipboardList }
const NOVO: Item = { para: '/pedidos/novo', rotulo: 'Novo pedido', icone: PlusCircle, curto: 'Novo' }
const INDICADORES: Item = { para: '/indicadores', rotulo: 'Indicadores', icone: BarChart3 }
const CAD: Record<string, Item> = {
  portfolio: { para: '/admin/produtos', rotulo: 'Portfólio', icone: Boxes },
  campanhas: { para: '/campanhas', rotulo: 'Campanhas', icone: CalendarRange },
  parametros: { para: '/admin/parametros', rotulo: 'Parâmetros', icone: SlidersHorizontal },
  usuarios: { para: '/admin/usuarios', rotulo: 'Usuários', icone: Users },
  manutencao: { para: '/admin/manutencao', rotulo: 'Manutenção', icone: Database },
}

/** Menu principal (sempre visível) e cadastros (agrupados em "Cadastros"). */
const MENU: Record<Perfil, { principal: Item[]; cadastros: Item[] }> = {
  franca: { principal: [{ para: '/', rotulo: 'Meus pedidos', icone: Package, curto: 'Pedidos' }, NOVO, INDICADORES], cadastros: [] },
  supply: { principal: [INICIO, PEDIDOS, INDICADORES], cadastros: [CAD.portfolio, CAD.campanhas] },
  pcp: { principal: [INICIO, PEDIDOS, INDICADORES], cadastros: [] },
  operacoes: { principal: [INICIO, PEDIDOS, INDICADORES], cadastros: [] },
  admin: { principal: [INICIO, PEDIDOS, NOVO, INDICADORES], cadastros: [CAD.portfolio, CAD.campanhas, CAD.parametros, CAD.usuarios, CAD.manutencao] },
}

/** Menu suspenso simples (fecha ao clicar fora ou com Esc). */
function useSuspenso() {
  const [aberto, setAberto] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false) }
    document.addEventListener('mousedown', fora); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc) }
  }, [aberto])
  return { aberto, setAberto, ref }
}

const iniciais = (nome: string) => nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')

export function Layout() {
  const { perfil, sair } = useAuth()
  const menu = perfil ? MENU[perfil.perfil] : { principal: [], cadastros: [] }
  const { trocar } = useIdioma()
  const local = useLocation()
  // Primeiro acesso da França sem preferência salva: abre em francês.
  useEffect(() => { if (perfil?.perfil === 'franca' && !temPreferencia()) trocar('fr') }, [perfil?.perfil]) // eslint-disable-line react-hooks/exhaustive-deps
  const cab = useRef<HTMLElement>(null)
  // Publica a altura do cabeçalho para que barras "sticky" das telas fiquem logo abaixo dele.
  useEffect(() => {
    const el = cab.current; if (!el) return
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--altura-cabecalho', `${el.offsetHeight}px`))
    ro.observe(el); return () => ro.disconnect()
  }, [])
  const cad = useSuspenso()
  const usuario = useSuspenso()
  useEffect(() => { cad.setAberto(false); usuario.setAberto(false) }, [local.pathname]) // eslint-disable-line react-hooks/exhaustive-deps
  const emCadastro = menu.cadastros.some((i) => local.pathname.startsWith(i.para))
  // No fluxo de novo pedido o celular já tem a barra do carrinho embaixo
  const semBarraInferior = local.pathname.startsWith('/pedidos/novo')
  const linkClasse = ({ isActive }: { isActive: boolean }) =>
    `relative inline-flex h-full items-center gap-2 px-3 text-sm transition ${isActive ? 'font-semibold text-tinta after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-t after:bg-marca' : 'text-tinta-2 hover:text-tinta'}`

  return (
    <div className="min-h-dvh">
      <MarcaDagua />
      <header ref={cab} className="sticky top-0 z-30 border-b border-linha bg-cartao/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4 sm:h-16">
          <NavLink to="/" className="flex shrink-0 items-center gap-2.5" aria-label={t('Portal de Pedidos França')}>
            <Logo tamanho={32} />
            <span className="text-sm font-semibold leading-tight text-tinta">{t('Portal de Pedidos')} <span className="font-normal text-tinta-3">{t('França')}</span></span>
          </NavLink>

          <nav className="ml-4 hidden h-full items-stretch md:flex" aria-label="Principal">
            {menu.principal.map((i) => <NavLink key={i.para} to={i.para} end className={linkClasse}>{t(i.rotulo)}</NavLink>)}
            {menu.cadastros.length > 0 && (
              <div ref={cad.ref} className="relative flex h-full items-stretch">
                <button type="button" onClick={() => cad.setAberto(!cad.aberto)} aria-expanded={cad.aberto} aria-haspopup="menu"
                  className={`relative inline-flex h-full items-center gap-1 px-3 text-sm transition ${emCadastro ? 'font-semibold text-tinta after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-t after:bg-marca' : 'text-tinta-2 hover:text-tinta'}`}>
                  {t('Cadastros')} <ChevronDown size={15} className={`transition ${cad.aberto ? 'rotate-180' : ''}`} aria-hidden />
                </button>
                {cad.aberto && (
                  <div role="menu" className="surgir absolute left-0 top-full mt-1 w-56 rounded-xl border border-linha bg-cartao p-1.5 shadow-lg">
                    {menu.cadastros.map(({ para, rotulo, icone: I }) => (
                      <NavLink key={para} to={para} role="menuitem" className={({ isActive }) => `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm ${isActive ? 'bg-tinta/[0.06] font-semibold' : 'hover:bg-tinta/[0.04]'}`}>
                        <I size={16} className="text-tinta-3" aria-hidden /> {t(rotulo)}
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            )}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <span className="hidden sm:block"><SeletorIdioma /></span>
            {perfil && (
              <div ref={usuario.ref} className="relative">
                <button type="button" onClick={() => usuario.setAberto(!usuario.aberto)} aria-expanded={usuario.aberto} aria-haspopup="menu"
                  className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 transition hover:bg-tinta/5">
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-tinta text-xs font-semibold text-white">{iniciais(perfil.nome)}</span>
                  <span className="hidden text-left leading-tight lg:block">
                    <span className="block text-sm font-medium text-tinta">{perfil.nome.split(' ')[0]}</span>
                    <span className="block text-[11px] text-tinta-3">{t(ROTULO_PERFIL[perfil.perfil])}</span>
                  </span>
                  <ChevronDown size={14} className="hidden text-tinta-3 lg:block" aria-hidden />
                </button>
                {usuario.aberto && (
                  <div role="menu" className="surgir absolute right-0 top-full mt-2 w-64 rounded-xl border border-linha bg-cartao p-1.5 shadow-lg">
                    <div className="px-3 py-2">
                      <p className="text-sm font-semibold text-tinta">{perfil.nome}</p>
                      <p className="text-xs text-tinta-3">{t(ROTULO_PERFIL[perfil.perfil])}</p>
                    </div>
                    <div className="px-3 pb-2 sm:hidden"><SeletorIdioma /></div>
                    {menu.cadastros.length > 0 && (
                      <div className="border-t border-linha py-1 md:hidden">
                        <p className="px-3 py-1 text-[11px] font-medium text-tinta-3">{t('Cadastros')}</p>
                        {menu.cadastros.map(({ para, rotulo, icone: I }) => (
                          <NavLink key={para} to={para} role="menuitem" className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm hover:bg-tinta/[0.04]"><I size={16} className="text-tinta-3" aria-hidden /> {t(rotulo)}</NavLink>
                        ))}
                      </div>
                    )}
                    <div className="border-t border-linha pt-1">
                      <NavLink to="/conta" role="menuitem" className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm hover:bg-tinta/[0.04]"><UserRound size={16} className="text-tinta-3" aria-hidden /> {t('Minha conta')}</NavLink>
                      <button type="button" role="menuitem" onClick={() => sair()} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-erro hover:bg-erro-suave"><LogOut size={16} aria-hidden /> {t('Sair')}</button>
                    </div>
                    <Credito className="border-t border-linha px-3 pb-1 pt-2 !text-[11px]" />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className={`relative z-[1] mx-auto max-w-7xl px-4 py-6 sm:py-8 ${semBarraInferior ? '' : 'pb-24 md:pb-8'}`}>
        <Outlet />
        <footer className="mt-12 flex flex-wrap items-center justify-between gap-2 border-t border-linha pt-4">
          <Credito />
          <p className="text-xs text-tinta-3">Dengo Chocolates · Dengo Europe</p>
        </footer>
      </main>

      {/* Celular: navegação principal embaixo, ao alcance do polegar */}
      {!semBarraInferior && menu.principal.length > 0 && (
        <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-linha bg-cartao/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden" aria-label="Principal">
          <div className="mx-auto grid max-w-md" style={{ gridTemplateColumns: `repeat(${menu.principal.length + (menu.cadastros.length ? 1 : 0)}, minmax(0, 1fr))` }}>
            {menu.principal.map(({ para, rotulo, curto, icone: I }) => (
              <NavLink key={para} to={para} end className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2 text-[11px] ${isActive ? 'font-semibold text-tinta' : 'text-tinta-3'}`}>
                {({ isActive }) => (<>
                  <span className={`grid h-7 w-12 place-items-center rounded-full transition ${isActive ? 'bg-marca' : ''}`}><I size={19} aria-hidden /></span>
                  {t(curto ?? rotulo)}
                </>)}
              </NavLink>
            ))}
            {menu.cadastros.length > 0 && (
              <button type="button" onClick={() => usuario.setAberto(true)} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${emCadastro ? 'font-semibold text-tinta' : 'text-tinta-3'}`}>
                <span className={`grid h-7 w-12 place-items-center rounded-full ${emCadastro ? 'bg-marca' : ''}`}><Settings2 size={19} aria-hidden /></span>
                {t('Cadastros')}
              </button>
            )}
          </div>
        </nav>
      )}
    </div>
  )
}
