import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CalendarClock, CheckCircle2, ChevronRight, Clock3, Inbox, Layers, PlaneTakeoff, Plus, Ship } from 'lucide-react'
import { CabecalhoPagina, Kpi, Selo, Vazio } from '../components/ui'
import { useAuth } from '../contexts/AuthContext'
import { listarPedidos, listarTodosEventos, listarTodosItens } from '../dados/pedidos'
import { carregarParametros } from '../dados/parametros'
import { calcularCiclo, ETAPAS, type EventoCiclo } from '../dominio/ciclo'
import { regrasDoModal } from '../dominio/modal'
import { ProgressoMini } from '../components/Ciclo'
import { ROTULO_STATUS, type Pedido, type PedidoItem, type Perfil, type StatusPedido } from '../tipos/dominio'
import { fmtData, fmtEur } from '../lib/formatos'
import { Carregando, Erro } from '../components/Carregando'
import { t } from '../i18n/idioma'
import { listarCampanhas } from '../dados/campanhas'
import { campanhasAbertas, type Campanha } from '../dominio/campanhas'
import { SeloSazonal, rotuloCampanha } from '../components/Sazonal'
import { hoje, hoje as hojeL } from '../lib/formatos'

/** Quais status pedem ação de cada perfil. */
const MINHA_VEZ: Record<Perfil, StatusPedido[]> = {
  franca: ['rascunho', 'aguardando_fr', 'recusado_supply'],
  supply: ['enviado', 'em_validacao_supply'],
  pcp: ['aprovado', 'em_planejamento_pcp'],
  operacoes: ['plano_concluido', 'em_recebimento', 'packing_list', 'invoice_gerada'],
  admin: [],
}

type Base = { pedidos: Pedido[]; eventos: Map<string, EventoCiclo[]>; itens: PedidoItem[]; params: Record<string, string>; campanhas: Campanha[] }

export function Inicio() {
  const { perfil } = useAuth()
  const [base, setBase] = useState<Base | null>(null)
  const [erro, setErro] = useState<unknown>(null)
  useEffect(() => {
    Promise.all([listarPedidos(), listarTodosEventos(), listarTodosItens(), carregarParametros(), listarCampanhas().catch(() => [])]).then(([pedidos, evs, itens, params, campanhas]) => {
      const eventos = new Map<string, EventoCiclo[]>(); for (const e of evs) { const l = eventos.get(e.pedido_id) ?? []; l.push(e); eventos.set(e.pedido_id, l) }
      setBase({ pedidos, eventos, itens, params, campanhas })
    }).catch(setErro)
  }, [])
  if (erro) return <Erro erro={erro} />
  if (!base || !perfil) return <Carregando />
  return perfil.perfil === 'franca' ? <InicioFranca base={base} nome={perfil.nome} /> : <InicioInterno base={base} perfil={perfil.perfil} nome={perfil.nome} />
}

const totalPedido = (p: Pedido, itens: PedidoItem[]) => itens.filter((i) => i.pedido_id === p.id).reduce((s, i) => s + (i.preco_eur ?? 0) * (i.qtd_aprovada ?? i.qtd_solicitada), 0)

function InicioFranca({ base, nome }: { base: Base; nome: string }) {
  const ativos = base.pedidos.filter((p) => !['concluido', 'cancelado'].includes(p.status))
  const historico = base.pedidos.filter((p) => ['concluido', 'cancelado'].includes(p.status))
  const acao = ativos.filter((p) => MINHA_VEZ.franca.includes(p.status))
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-semibold">{t('Olá, {nome}', { nome: nome.split(' ')[0] })}</h1><p className="text-sm text-tinta-2">{t('Acompanhe seus pedidos à Dengo Brasil.')}</p></div>
        <Link to="/pedidos/novo" className="btn-primario px-5 py-3">+ {t('Novo pedido')}</Link>
      </div>
      {campanhasAbertas(base.campanhas, hoje()).map((c) => (
        <Link key={c.id} to="/pedidos/novo" className="flex flex-wrap items-center gap-2 rounded-lg border border-marca/60 bg-cartao p-3 text-sm transition hover:shadow-md">
          <SeloSazonal s={c.sazonalidade} />
          <span><b>{t('Campanha {nome} aberta', { nome: rotuloCampanha(c) })}</b> · {t('pedidos até {ate}', { ate: fmtData(c.pedidos_ate) })}{c.embarque_de && c.embarque_ate ? ` · ${t('embarques de {de} a {ate}', { de: fmtData(c.embarque_de), ate: fmtData(c.embarque_ate) })}` : ''}</span>
          <span className="ml-auto font-semibold underline">{t('Ver produtos da campanha')} →</span>
        </Link>
      ))}
      {acao.length > 0 && (
        <div className="rounded-lg border border-marca bg-marca/15 p-3 text-sm"><b>{t('{n} pedido(s) precisam da sua resposta:', { n: acao.length })}</b> {acao.map((p) => <Link key={p.id} className="ml-2 underline" to={`/pedidos/${p.id}`}>{p.numero}</Link>)}</div>
      )}
      <section className="space-y-3">
        <h2 className="font-semibold">{t('Em andamento')} ({ativos.length})</h2>
        {ativos.length === 0 && <div className="cartao text-center text-sm text-tinta-3">{t('Nenhum pedido em andamento.')} <Link to="/pedidos/novo" className="underline">{t('Fazer um pedido')}</Link></div>}
        <div className="grid gap-3 md:grid-cols-2">{ativos.map((p) => <CartaoPedido key={p.id} p={p} base={base} />)}</div>
      </section>
      {historico.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">{t('Histórico')}</h2>
          <div className="grid gap-3 md:grid-cols-2">{historico.map((p) => <CartaoPedido key={p.id} p={p} base={base} />)}</div>
        </section>
      )}
    </div>
  )
}

function CartaoPedido({ p, base }: { p: Pedido; base: Base }) {
  const ev = base.eventos.get(p.id) ?? []
  const c = calcularCiclo(ev, p.criado_em, p.data_embarque)
  const etapa = ETAPAS.find((e) => e.chave === c.etapaAtual)
  const precisa = MINHA_VEZ.franca.includes(p.status)
  return (
    <Link to={`/pedidos/${p.id}`} className={`cartao block space-y-3 transition hover:shadow-md ${precisa ? 'border-marca' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <div><div className="font-mono text-xs text-tinta-3">{p.numero}{p.po_franca ? ` · ${p.po_franca}` : ''}</div><div className="text-lg font-semibold">{c.cancelado ? t('Cancelado') : t(etapa?.rotulo ?? '')}</div></div>
        <span className="pill bg-tinta text-white">{p.modal === 'maritimo' ? `⚓︎ ${t('Marítimo')}` : `✈︎ ${t('Aéreo')}`}</span>
      </div>
      <ProgressoMini pedido={p} eventos={ev} />
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <span><span className="text-tinta-3">{t('Embarque')}</span> {fmtData(p.data_embarque)}</span>
        <span><span className="text-tinta-3">{t('Chegada')}</span> {fmtData(p.data_chegada_fr)}</span>
        <span className="font-semibold">{fmtEur(totalPedido(p, base.itens))}</span>
      </div>
      {precisa && <div className="text-sm font-semibold text-tinta">{t('Responder ao Supply')} →</div>}
    </Link>
  )
}

const COM_QUEM: Partial<Record<StatusPedido, string>> = {
  rascunho: 'França', enviado: 'Supply', em_validacao_supply: 'Supply', ajustado_supply: 'França', aguardando_fr: 'França', recusado_supply: 'França',
  aprovado: 'PCP', em_planejamento_pcp: 'PCP', plano_concluido: 'Operações', em_recebimento: 'Operações', packing_list: 'Operações', invoice_gerada: 'Operações',
}
const ABERTO = (s: StatusPedido) => !['concluido', 'cancelado'].includes(s)
type FiltroInicio = 'minha_vez' | 'embarque' | 'fora_prazo' | 'andamento' | 'todos'

function InicioInterno({ base, perfil, nome }: { base: Base; perfil: Perfil; nome: string }) {
  const nav = useNavigate()
  const linhas = useMemo(() => base.pedidos.map((p) => {
    const ev = base.eventos.get(p.id) ?? []; const c = calcularCiclo(ev, p.criado_em, p.data_embarque); const r = regrasDoModal(base.params, p.modal ?? 'aereo')
    return { p, ev, c, r, total: totalPedido(p, base.itens), minha: perfil === 'admin' ? false : MINHA_VEZ[perfil].includes(p.status), aberto: ABERTO(p.status) }
  }).sort((a, b) => Number(b.minha) - Number(a.minha) || Number(b.aberto) - Number(a.aberto) || a.p.data_embarque.localeCompare(b.p.data_embarque)), [base, perfil])
  const conta = {
    minha: linhas.filter((l) => l.minha).length,
    embarque: linhas.filter((l) => l.aberto && l.c.diasAteEmbarque <= 14).length,
    fora: linhas.filter((l) => l.aberto && l.p.fora_prazo).length,
    andamento: linhas.filter((l) => l.aberto).length,
  }
  const [filtro, setFiltro] = useState<FiltroInicio>(() => (conta.minha ? 'minha_vez' : 'andamento'))
  const lista = linhas.filter((l) => filtro === 'todos' || (filtro === 'minha_vez' ? l.minha : filtro === 'embarque' ? l.aberto && l.c.diasAteEmbarque <= 14 : filtro === 'fora_prazo' ? l.aberto && l.p.fora_prazo : l.aberto))
  const proximos = linhas.filter((l) => l.aberto && l.c.diasAteEmbarque >= 0).sort((a, b) => a.p.data_embarque.localeCompare(b.p.data_embarque)).slice(0, 6)
  const hoje = new Date()
  const saudacao = hoje.getHours() < 12 ? 'Bom dia' : hoje.getHours() < 18 ? 'Boa tarde' : 'Boa noite'
  const abertas = campanhasAbertas(base.campanhas, hojeL())
  const TITULO: Record<FiltroInicio, string> = { minha_vez: 'Esperando a sua ação', embarque: 'Embarque em até 14 dias', fora_prazo: 'Colocados fora do prazo', andamento: 'Em andamento', todos: 'Todos os pedidos' }

  return (
    <div className="space-y-6">
      <CabecalhoPagina
        sobre={hoje.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })}
        titulo={`${saudacao}, ${nome.split(' ')[0]}`}
        subtitulo={conta.minha ? <>Você tem <b>{conta.minha} {conta.minha === 1 ? 'pedido' : 'pedidos'}</b> esperando a sua ação.</> : perfil === 'admin' ? 'Visão geral de todos os pedidos.' : 'Nada pendente com você agora.'}
        acoes={perfil === 'admin' && <Link to="/pedidos/novo" className="btn-primario"><Plus size={16} aria-hidden /> Novo pedido</Link>}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {perfil !== 'admin' && <Kpi rotulo="Sua vez" valor={conta.minha} icone={Inbox} tom={conta.minha ? 'marca' : undefined} detalhe={conta.minha ? 'pedem a sua ação' : 'nada pendente'} onClick={() => setFiltro('minha_vez')} ativo={filtro === 'minha_vez'} />}
        <Kpi rotulo="Embarque em até 14 dias" valor={conta.embarque} icone={CalendarClock} tom={conta.embarque ? 'atencao' : undefined} detalhe={conta.embarque ? 'acompanhar de perto' : 'nenhum'} onClick={() => setFiltro('embarque')} ativo={filtro === 'embarque'} />
        <Kpi rotulo="Fora do prazo" valor={conta.fora} icone={Clock3} tom={conta.fora ? 'atencao' : undefined} detalhe="colocados com menos antecedência" onClick={() => setFiltro('fora_prazo')} ativo={filtro === 'fora_prazo'} />
        <Kpi rotulo="Em andamento" valor={conta.andamento} icone={Layers} detalhe={`${linhas.length - conta.andamento} concluídos ou cancelados`} onClick={() => setFiltro('andamento')} ativo={filtro === 'andamento'} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <section className="cartao overflow-hidden p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-linha px-5 py-4">
            <h2 className="text-base font-semibold">{TITULO[filtro]} <span className="font-normal text-tinta-3">({lista.length})</span></h2>
            {filtro !== 'todos' && <button className="btn-fantasma !py-1 text-sm" onClick={() => setFiltro('todos')}>Ver todos</button>}
          </div>
          {lista.length === 0 ? <div className="p-5"><Vazio icone={CheckCircle2} titulo="Tudo em dia" texto="Nenhum pedido neste filtro." /></div> : (<>
            {/* Celular: lista de cartões */}
            <ul className="divide-y divide-linha md:hidden">
              {lista.map(({ p, ev, c, total, minha, aberto }) => (
                <li key={p.id}>
                  <Link to={`/pedidos/${p.id}`} className="block space-y-2 px-5 py-4 active:bg-tinta/[0.03]">
                    <div className="flex flex-wrap items-center gap-2">
                      {p.modal === 'maritimo' ? <Ship size={15} className="text-tinta-3" aria-hidden /> : <PlaneTakeoff size={15} className="text-tinta-3" aria-hidden />}
                      <span className="font-medium text-tinta">{p.numero}</span>
                      {minha && <Selo tom="marca">sua vez</Selo>}
                      {p.fora_prazo && aberto && <Selo tom="atencao" icone={Clock3}>fora do prazo</Selo>}
                      <ChevronRight size={16} className="ml-auto text-tinta-3" aria-hidden />
                    </div>
                    <div className="flex items-center justify-between gap-3 text-xs text-tinta-2"><span>{ROTULO_STATUS[p.status]}{aberto && COM_QUEM[p.status] ? ` · com ${COM_QUEM[p.status]}` : ''}</span></div>
                    <ProgressoMini pedido={p} eventos={ev} />
                    <div className="flex items-center justify-between text-sm">
                      <span className="num">{fmtData(p.data_embarque)} {aberto && <span className={`text-xs ${c.diasAteEmbarque < 0 ? 'text-erro' : c.diasAteEmbarque <= 14 ? 'text-alerta' : 'text-tinta-3'}`}>· {c.diasAteEmbarque < 0 ? `passou há ${-c.diasAteEmbarque} d` : `em ${c.diasAteEmbarque} d`}</span>}</span>
                      <span className="font-medium num">{fmtEur(total)}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="grade">
                <thead><tr><th>Pedido</th><th className="w-48">Etapa</th><th>Com</th><th>Embarque</th><th className="num">Valor</th><th className="w-8" /></tr></thead>
                <tbody>
                  {lista.map(({ p, ev, c, r, total, minha, aberto }) => {
                    const ModalI = p.modal === 'maritimo' ? Ship : PlaneTakeoff
                    return (
                      <tr key={p.id} className="cursor-pointer" onClick={() => nav(`/pedidos/${p.id}`)}>
                        <td>
                          <div className="flex items-center gap-2">
                            <ModalI size={15} className="shrink-0 text-tinta-3" aria-label={r.rotulo} />
                            <Link to={`/pedidos/${p.id}`} className="font-medium text-tinta hover:underline" onClick={(e) => e.stopPropagation()}>{p.numero}</Link>
                            {minha && <Selo tom="marca">sua vez</Selo>}
                            {p.fora_prazo && aberto && <Selo tom="atencao" icone={Clock3} title={p.justificativa_prazo ?? ''}>fora do prazo</Selo>}
                          </div>
                          {p.po_franca && <div className="mt-0.5 pl-6 text-xs text-tinta-3">PO {p.po_franca}</div>}
                        </td>
                        <td><div className="mb-1.5 text-xs text-tinta-2">{ROTULO_STATUS[p.status]}</div><ProgressoMini pedido={p} eventos={ev} /></td>
                        <td className="text-sm text-tinta-2">{aberto ? COM_QUEM[p.status] ?? '—' : '—'}</td>
                        <td className="whitespace-nowrap">
                          <div className="num">{fmtData(p.data_embarque)}</div>
                          {aberto && <div className={`text-xs ${c.diasAteEmbarque < 0 ? 'font-medium text-erro' : c.diasAteEmbarque <= 14 ? 'font-medium text-alerta' : 'text-tinta-3'}`}>{c.diasAteEmbarque < 0 ? `passou há ${-c.diasAteEmbarque} d` : c.diasAteEmbarque === 0 ? 'hoje' : `em ${c.diasAteEmbarque} d`}</div>}
                        </td>
                        <td className="num">{fmtEur(total)}</td>
                        <td className="text-tinta-3"><ChevronRight size={16} aria-hidden /></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>)}
        </section>

        <aside className="space-y-5">
          <section className="cartao">
            <h2 className="mb-3 text-base font-semibold">Próximos embarques</h2>
            {proximos.length === 0 ? <p className="text-sm text-tinta-3">Nenhum embarque previsto.</p> : (
              <ol className="space-y-3">
                {proximos.map(({ p, c }) => {
                  const d = new Date(`${p.data_embarque}T12:00:00`)
                  return (
                    <li key={p.id}>
                      <Link to={`/pedidos/${p.id}`} className="flex items-center gap-3 rounded-xl p-1 transition hover:bg-tinta/[0.03]">
                        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl text-center leading-none ${c.diasAteEmbarque <= 14 ? 'bg-alerta-suave text-alerta' : 'bg-tinta/[0.06] text-tinta'}`}>
                          <span><span className="block text-base font-semibold">{String(d.getDate()).padStart(2, '0')}</span><span className="block text-[10px] uppercase">{d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</span></span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-tinta">{p.numero}</span>
                          <span className="block truncate text-xs text-tinta-3">{ROTULO_STATUS[p.status]} · em {c.diasAteEmbarque} d</span>
                        </span>
                        {p.modal === 'maritimo' ? <Ship size={15} className="text-tinta-3" aria-hidden /> : <PlaneTakeoff size={15} className="text-tinta-3" aria-hidden />}
                      </Link>
                    </li>
                  )
                })}
              </ol>
            )}
          </section>
          {(perfil === 'supply' || perfil === 'admin') && (
            <section className="cartao">
              <div className="mb-3 flex items-center justify-between"><h2 className="text-base font-semibold">Campanhas</h2><Link to="/campanhas" className="text-sm text-tinta-3 hover:text-tinta">Gerenciar</Link></div>
              {abertas.length === 0 ? <p className="text-sm text-tinta-3">Nenhuma campanha aberta: itens de Páscoa e Natal não aparecem para a França.</p> : (
                <ul className="space-y-2">{abertas.map((c) => <li key={c.id} className="flex items-center gap-2 text-sm"><SeloSazonal s={c.sazonalidade} /><span className="font-medium">{c.nome}</span><span className="ml-auto text-xs text-tinta-3">até {fmtData(c.pedidos_ate)}</span></li>)}</ul>
              )}
            </section>
          )}
        </aside>
      </div>
    </div>
  )
}

/** Lista simples usada em /pedidos. */
export function ListaPedidos({ pedidos }: { pedidos: Pedido[] }) {
  return (
    <table className="grade">
      <thead><tr><th>Nº</th><th>Modal</th><th>Embarque</th><th>Chegada FR</th><th>Status</th><th></th></tr></thead>
      <tbody>
        {pedidos.map((p) => (
          <tr key={p.id}>
            <td className="font-mono">{p.numero}</td><td>{p.modal === 'maritimo' ? 'Marítimo' : 'Aéreo'}</td>
            <td>{fmtData(p.data_embarque)}</td><td>{fmtData(p.data_chegada_fr)}</td>
            <td><span className="pill bg-marca/30">{ROTULO_STATUS[p.status]}</span>{p.fora_prazo && <span className="pill ml-1 bg-alerta/15 text-alerta">fora do prazo</span>}</td>
            <td className="text-right"><Link className="text-sm underline" to={`/pedidos/${p.id}`}>Abrir</Link></td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
