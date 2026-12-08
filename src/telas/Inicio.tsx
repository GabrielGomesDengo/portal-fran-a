import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, CalendarClock, CalendarRange, CheckCircle2, ChevronRight, Clock3, FilePen, Inbox, Layers, MessageSquareReply, PlaneTakeoff, Plus, Ship, Trash2 } from 'lucide-react'
import { CabecalhoPagina, Kpi, Selo, Vazio } from '../components/ui'
import { useAuth } from '../contexts/AuthContext'
import { descartarRascunho, listarPedidos, listarTodosEventos, listarTodosItens } from '../dados/pedidos'
import { carregarParametros } from '../dados/parametros'
import { calcularCiclo, ETAPAS, type EventoCiclo } from '../dominio/ciclo'
import { regrasDoModal } from '../dominio/modal'
import { ProgressoMini } from '../components/Ciclo'
import { ROTULO_STATUS, type Pedido, type PedidoItem, type Perfil, type StatusPedido } from '../tipos/dominio'
import { fmtData, fmtDataHora, fmtEur } from '../lib/formatos'
import { Carregando, Erro } from '../components/Carregando'
import { t, tp } from '../i18n/idioma'
import { listarCampanhas } from '../dados/campanhas'
import { campanhasAbertas, type Campanha } from '../dominio/campanhas'
import { SeloSazonal, rotuloCampanha } from '../components/Sazonal'
import { FOTOS_FAIXA, ImagemMarca, useFotoDaVez } from '../components/Marca'
import { hoje, hoje as hojeL } from '../lib/formatos'
import { listarSkusPlanejados, listarTodasInclusoes } from '../dados/inclusoes'
import { inclusoesSemPlano, planoJaConcluido, type Inclusao } from '../dominio/inclusao'
import { SeloInclusoesPedido } from '../components/Inclusao'

/** Quais status pedem ação de cada perfil. */
const MINHA_VEZ: Record<Perfil, StatusPedido[]> = {
  franca: ['aguardando_fr', 'recusado_supply'],
  supply: ['enviado', 'em_validacao_supply'],
  pcp: ['aprovado', 'em_planejamento_pcp'],
  operacoes: ['plano_concluido', 'em_recebimento', 'packing_list', 'invoice_gerada'],
  admin: [],
}

/** pedidos: só os enviados (rascunho não entra em filas nem indicadores); rascunhos à parte. */
/** inclusoes: por pedido; semPlano: itens incluídos depois do plano concluído que o PCP ainda não planejou. */
export type Base = { pedidos: Pedido[]; rascunhos: Pedido[]; eventos: Map<string, EventoCiclo[]>; itens: PedidoItem[]; params: Record<string, string>; campanhas: Campanha[]
  inclusoes: Map<string, Inclusao[]>; semPlano: Map<string, number> }

export async function carregarBaseInicio(): Promise<Base> {
  const [todos, evs, itens, params, campanhas, incs] = await Promise.all([listarPedidos(), listarTodosEventos(), listarTodosItens(), carregarParametros(), listarCampanhas().catch(() => []), listarTodasInclusoes().catch(() => [])])
  const eventos = new Map<string, EventoCiclo[]>(); for (const e of evs) { const l = eventos.get(e.pedido_id) ?? []; l.push(e); eventos.set(e.pedido_id, l) }
  const inclusoes = new Map<string, Inclusao[]>(); for (const i of incs) { const l = inclusoes.get(i.pedido_id) ?? []; l.push(i); inclusoes.set(i.pedido_id, l) }
  // Só busca o plano dos pedidos que têm item incluído e o plano já concluído.
  const comIncluido = new Set(itens.filter((i) => i.inclusao_id).map((i) => i.pedido_id))
  const alvo = todos.filter((p) => comIncluido.has(p.id) && planoJaConcluido(p.status)).map((p) => p.id)
  const planejados = await listarSkusPlanejados(alvo).catch(() => null)
  const semPlano = new Map<string, number>()
  if (planejados) for (const id of alvo) {
    const p = todos.find((x) => x.id === id)!
    const its = itens.filter((i) => i.pedido_id === id)
    const n = inclusoesSemPlano(p.status, its, new Set(its.filter((i) => planejados.has(`${id}|${i.sku}`)).map((i) => i.sku))).length
    if (n) semPlano.set(id, n)
  }
  return { pedidos: todos.filter((p) => p.status !== 'rascunho'), rascunhos: todos.filter((p) => p.status === 'rascunho'), eventos, itens, params, campanhas, inclusoes, semPlano }
}

/** Pendência do perfil além da etapa: inclusões para o Supply responder e itens incluídos para o PCP planejar. */
function vezPorInclusao(base: Base, p: Pedido, perfil: Perfil): boolean {
  if (perfil === 'supply') return (base.inclusoes.get(p.id) ?? []).some((i) => i.status === 'pendente')
  if (perfil === 'pcp') return (base.semPlano.get(p.id) ?? 0) > 0
  return false
}

export function Inicio() {
  const { perfil } = useAuth()
  const [base, setBase] = useState<Base | null>(null)
  const [erro, setErro] = useState<unknown>(null)
  const carregar = () => { carregarBaseInicio().then(setBase).catch(setErro) }
  useEffect(carregar, [])
  if (erro) return <Erro erro={erro} />
  if (!base || !perfil) return <Carregando />
  return perfil.perfil === 'franca' ? <InicioFranca base={base} nome={perfil.nome} recarregar={carregar} /> : <InicioInterno base={base} perfil={perfil.perfil} nome={perfil.nome} recarregar={carregar} />
}

const totalPedido = (p: Pedido, itens: PedidoItem[]) => itens.filter((i) => i.pedido_id === p.id).reduce((s, i) => s + (i.preco_eur ?? 0) * (i.qtd_aprovada ?? i.qtd_solicitada), 0)

function InicioFranca({ base, nome, recarregar }: { base: Base; nome: string; recarregar: () => void }) {
  const ativos = base.pedidos.filter((p) => !['concluido', 'cancelado'].includes(p.status)).sort((a, b) => Number(MINHA_VEZ.franca.includes(b.status)) - Number(MINHA_VEZ.franca.includes(a.status)) || a.data_embarque.localeCompare(b.data_embarque))
  const historico = base.pedidos.filter((p) => ['concluido', 'cancelado'].includes(p.status)).sort((a, b) => b.data_embarque.localeCompare(a.data_embarque))
  const acao = ativos.filter((p) => MINHA_VEZ.franca.includes(p.status))
  const abertas = campanhasAbertas(base.campanhas, hoje())
  const faixa = useFotoDaVez(FOTOS_FAIXA)
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Faixa da marca: foto oficial (public/marca/banner.jpg) à direita, amarelo Dengo como base */}
      <section className="relative overflow-hidden rounded-3xl bg-marca px-6 py-8 sm:px-10 sm:py-10">
        <span className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/25" aria-hidden />
        <span className="pointer-events-none absolute -bottom-24 right-32 h-56 w-56 rounded-full bg-white/15" aria-hidden />
        <ImagemMarca arquivo={faixa.arquivo} posicao={faixa.posicao} className="absolute inset-y-0 right-0 hidden h-full w-3/5 object-cover sm:block">
          <span className="absolute inset-y-0 right-0 hidden w-3/5 bg-gradient-to-r from-marca from-0% via-marca/0 via-35% to-transparent sm:block" aria-hidden />
        </ImagemMarca>
        <div className="relative max-w-lg">
          <h1 className="text-3xl font-semibold tracking-tight text-tinta sm:text-4xl">{t('Olá, {nome}', { nome: nome.split(' ')[0] })}</h1>
          <p className="mt-2 text-base text-tinta/75">{t('Acompanhe seus pedidos à Dengo Brasil.')}</p>
          <Link to="/pedidos/novo" className="btn mt-6 bg-tinta px-5 py-2.5 text-white hover:bg-tinta/90"><Plus size={16} aria-hidden /> {t('Novo pedido')}</Link>
        </div>
      </section>

      {acao.map((p) => (
        <Link key={p.id} to={`/pedidos/${p.id}`} className="flex flex-col gap-3 rounded-2xl border border-marca bg-marca-suave px-5 py-4 transition hover:shadow-md sm:flex-row sm:items-center">
          <span className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-marca text-tinta"><MessageSquareReply size={20} aria-hidden /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-tinta">{p.status === 'recusado_supply' ? t('Pedido {n} recusado pelo Supply', { n: p.numero }) : t('O Supply ajustou o pedido {n}', { n: p.numero })}</span>
            <span className="block text-sm text-tinta-2">{t('Veja as mudanças e responda para o pedido seguir.')}</span>
          </span>
          </span>
          <span className="btn-primario pointer-events-none w-full sm:w-auto">{t('Responder')} <ArrowRight size={16} aria-hidden /></span>
        </Link>
      ))}

      <Rascunhos base={base} recarregar={recarregar} />

      {abertas.map((c) => (
        <Link key={c.id} to="/pedidos/novo" className="cartao flex flex-col gap-3 transition hover:shadow-md sm:flex-row sm:items-center">
          <span className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-tinta/[0.06] text-tinta"><CalendarRange size={20} aria-hidden /></span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2 font-semibold text-tinta"><SeloSazonal s={c.sazonalidade} /> {t('Campanha {nome} aberta', { nome: rotuloCampanha(c) })}</span>
            <span className="mt-0.5 block text-sm text-tinta-2">{t('pedidos até {ate}', { ate: fmtData(c.pedidos_ate) })}{c.embarque_de && c.embarque_ate ? ` · ${t('embarques de {de} a {ate}', { de: fmtData(c.embarque_de), ate: fmtData(c.embarque_ate) })}` : ''}</span>
          </span>
          </span>
          <span className="inline-flex items-center gap-1 pl-[52px] text-sm font-semibold text-tinta sm:pl-0">{t('Ver produtos da campanha')} <ArrowRight size={15} aria-hidden /></span>
        </Link>
      ))}

      <section className="space-y-3">
        <h2 className="text-base font-semibold">{t('Em andamento')} <span className="font-normal text-tinta-3">({ativos.length})</span></h2>
        {ativos.length === 0
          ? (
            <div className="cartao flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
              <ImagemMarca arquivo="pedido-enviado.jpg" className="h-32 w-48 shrink-0 rounded-xl object-cover" />
              <div className="flex-1">
                <p className="font-semibold text-tinta">{t('Nenhum pedido em andamento.')}</p>
                <p className="mt-1 text-sm text-tinta-2">{t('Monte o próximo pedido em caixas fechadas e acompanhe cada etapa por aqui.')}</p>
              </div>
              <Link to="/pedidos/novo" className="btn-primario"><Plus size={16} aria-hidden /> {t('Fazer um pedido')}</Link>
            </div>
          )
          : <div className="grid gap-4 md:grid-cols-2">{ativos.map((p) => <CartaoPedido key={p.id} p={p} base={base} />)}</div>}
      </section>

      {historico.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-semibold">{t('Histórico')}</h2>
          <ul className="cartao divide-y divide-linha p-0">
            {historico.map((p) => (
              <li key={p.id}>
                <Link to={`/pedidos/${p.id}`} className="flex items-center gap-4 px-5 py-3.5 transition hover:bg-tinta/[0.02]">
                  {p.modal === 'maritimo' ? <Ship size={16} className="shrink-0 text-tinta-3" aria-hidden /> : <PlaneTakeoff size={16} className="shrink-0 text-tinta-3" aria-hidden />}
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-tinta">{p.numero}{p.po_franca && <span className="font-normal text-tinta-3"> · {p.po_franca}</span>}</span>
                    <span className="block text-xs text-tinta-3">{t('Embarque')} {fmtData(p.data_embarque)}</span>
                  </span>
                  <Selo tom={p.status === 'cancelado' ? 'erro' : 'ok'}>{p.status === 'cancelado' ? t('Cancelado') : t('Embarcado')}</Selo>
                  <span className="hidden w-28 text-right text-sm font-medium num sm:block">{fmtEur(totalPedido(p, base.itens))}</span>
                  <ChevronRight size={16} className="text-tinta-3" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

/** Pedidos montados e ainda não enviados: continuar de onde parou ou descartar. */
function Rascunhos({ base, recarregar }: { base: Base; recarregar: () => void }) {
  const [erro, setErro] = useState<unknown>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  if (base.rascunhos.length === 0) return null
  async function descartar(p: Pedido) {
    if (!window.confirm(t('Descartar o rascunho com embarque em {d}? Os produtos escolhidos serão apagados e não dá para desfazer.', { d: fmtData(p.data_embarque) }))) return
    setOcupado(p.id); setErro(null)
    try { await descartarRascunho(p.id); recarregar() } catch (e) { setErro(e) } finally { setOcupado(null) }
  }
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-base font-semibold">{t('Rascunhos')} <span className="font-normal text-tinta-3">({base.rascunhos.length})</span></h2>
        <p className="text-sm text-tinta-3">{t('Pedidos montados e ainda não enviados à Dengo Brasil.')}</p>
      </div>
      {erro != null && <Erro erro={erro} />}
      <ul className="space-y-2">
        {base.rascunhos.map((p) => {
          const its = base.itens.filter((i) => i.pedido_id === p.id)
          const ModalI = p.modal === 'maritimo' ? Ship : PlaneTakeoff
          const passou = p.data_embarque <= hojeL()
          return (
            <li key={p.id} className="flex flex-col gap-3 rounded-2xl border border-dashed border-linha-forte bg-cartao px-5 py-4 sm:flex-row sm:items-center">
              <span className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-tinta/[0.06] text-tinta"><FilePen size={19} aria-hidden /></span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold text-tinta">
                    <Selo>{t('Rascunho')}</Selo>
                    <span className="inline-flex items-center gap-1.5"><ModalI size={14} className="text-tinta-3" aria-hidden />{t('Embarque')} {fmtData(p.data_embarque)}</span>
                    {p.po_franca && <span className="text-sm font-normal text-tinta-3">· {p.po_franca}</span>}
                  </span>
                  <span className="mt-0.5 block text-sm text-tinta-2">{tp(its.length, '{n} item', '{n} itens')} · <span className="tabular-nums">{fmtEur(totalPedido(p, base.itens))}</span> · <span className="text-tinta-3">{t('salvo em {d}', { d: fmtDataHora(p.atualizado_em) })}</span></span>
                  {passou && <span className="mt-0.5 block text-xs font-medium text-alerta">{t('A data de embarque já passou: escolha outra ao continuar.')}</span>}
                </span>
              </span>
              <span className="flex items-center gap-2 pl-[52px] sm:pl-0">
                <button type="button" className="btn-fantasma text-sm text-tinta-3 hover:!text-erro" disabled={ocupado === p.id} onClick={() => descartar(p)}><Trash2 size={15} aria-hidden /> {t('Descartar')}</button>
                <Link to={`/pedidos/novo?rascunho=${p.id}`} className="btn-secundario">{t('Continuar')} <ArrowRight size={16} aria-hidden /></Link>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function CartaoPedido({ p, base }: { p: Pedido; base: Base }) {
  const ev = base.eventos.get(p.id) ?? []
  const c = calcularCiclo(ev, p.criado_em, p.data_embarque)
  const etapa = ETAPAS.find((e) => e.chave === c.etapaAtual)
  const precisa = MINHA_VEZ.franca.includes(p.status)
  const ModalI = p.modal === 'maritimo' ? Ship : PlaneTakeoff
  return (
    <Link to={`/pedidos/${p.id}`} className={`cartao block space-y-4 transition hover:-translate-y-0.5 hover:shadow-md ${precisa ? 'ring-2 ring-marca' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs text-tinta-3">{p.numero}{p.po_franca ? ` · ${p.po_franca}` : ''}</div>
          <div className="mt-0.5 text-lg font-semibold text-tinta">{c.cancelado ? t('Cancelado') : t(etapa?.rotulo ?? '')}</div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-linha-forte px-2.5 py-1 text-xs font-medium text-tinta-2"><ModalI size={13} aria-hidden /> {t(p.modal === 'maritimo' ? 'Marítimo' : 'Aéreo')}</span>
      </div>
      <ProgressoMini pedido={p} eventos={ev} />
      <SeloInclusoesPedido inclusoes={base.inclusoes.get(p.id) ?? []} />
      <dl className="grid grid-cols-3 gap-3 text-sm">
        <div><dt className="text-xs text-tinta-3">{t('Embarque')}</dt><dd className="font-medium num">{fmtData(p.data_embarque)}</dd></div>
        <div><dt className="text-xs text-tinta-3">{t('Chegada')}</dt><dd className="font-medium num">{fmtData(p.data_chegada_fr)}</dd></div>
        <div className="text-right"><dt className="text-xs text-tinta-3">{t('Total')}</dt><dd className="font-semibold num">{fmtEur(totalPedido(p, base.itens))}</dd></div>
      </dl>
      {precisa && <div className="flex items-center justify-between rounded-xl bg-marca-suave px-3 py-2 text-sm font-semibold text-tinta">{t('Responder ao Supply')} <ArrowRight size={16} aria-hidden /></div>}
    </Link>
  )
}

const COM_QUEM: Partial<Record<StatusPedido, string>> = {
  rascunho: 'França', enviado: 'Supply', em_validacao_supply: 'Supply', ajustado_supply: 'França', aguardando_fr: 'França', recusado_supply: 'França',
  aprovado: 'PCP', em_planejamento_pcp: 'PCP', plano_concluido: 'Operações', em_recebimento: 'Operações', packing_list: 'Operações', invoice_gerada: 'Operações',
}
const ABERTO = (s: StatusPedido) => !['concluido', 'cancelado'].includes(s)
type FiltroInicio = 'minha_vez' | 'embarque' | 'fora_prazo' | 'andamento' | 'todos'

function InicioInterno({ base, perfil, nome, recarregar }: { base: Base; perfil: Perfil; nome: string; recarregar: () => void }) {
  const linhas = useMemo(() => montarLinhas(base, perfil), [base, perfil])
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

      <Rascunhos base={base} recarregar={recarregar} />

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
          <TabelaPedidos linhas={lista} />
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


export type LinhaPedidoLista = { p: Pedido; ev: EventoCiclo[]; c: ReturnType<typeof calcularCiclo>; r: ReturnType<typeof regrasDoModal>; total: number; minha: boolean; aberto: boolean
  incs: Inclusao[]; semPlano: number }

/** Linhas da lista de pedidos (início e página Pedidos). */
export function montarLinhas(base: Base, perfil: Perfil): LinhaPedidoLista[] {
  return base.pedidos.map((p) => {
    const ev = base.eventos.get(p.id) ?? []; const c = calcularCiclo(ev, p.criado_em, p.data_embarque); const r = regrasDoModal(base.params, p.modal ?? 'aereo')
    const minha = perfil === 'admin' ? false : MINHA_VEZ[perfil].includes(p.status) || vezPorInclusao(base, p, perfil)
    return { p, ev, c, r, total: totalPedido(p, base.itens), minha, aberto: ABERTO(p.status), incs: base.inclusoes.get(p.id) ?? [], semPlano: base.semPlano.get(p.id) ?? 0 }
  }).sort((a, b) => Number(b.minha) - Number(a.minha) || Number(b.aberto) - Number(a.aberto) || a.p.data_embarque.localeCompare(b.p.data_embarque))
}

/** Tabela de pedidos (cartões no celular). */
export function TabelaPedidos({ linhas, vazio = 'Nenhum pedido neste filtro.' }: { linhas: LinhaPedidoLista[]; vazio?: string }) {
  const nav = useNavigate()
  if (linhas.length === 0) return <div className="p-5"><Vazio icone={CheckCircle2} titulo="Tudo em dia" texto={vazio} /></div>
  return (
    <>
            {/* Celular: lista de cartões */}
            <ul className="divide-y divide-linha md:hidden">
              {linhas.map(({ p, ev, c, total, minha, aberto, incs, semPlano }) => (
                <li key={p.id}>
                  <Link to={`/pedidos/${p.id}`} className="block space-y-2 px-5 py-4 active:bg-tinta/[0.03]">
                    <div className="flex flex-wrap items-center gap-2">
                      {p.modal === 'maritimo' ? <Ship size={15} className="text-tinta-3" aria-hidden /> : <PlaneTakeoff size={15} className="text-tinta-3" aria-hidden />}
                      <span className="font-medium text-tinta">{p.numero}</span>
                      {minha && <Selo tom="marca">sua vez</Selo>}
                      {p.fora_prazo && aberto && <Selo tom="atencao" icone={Clock3}>fora do prazo</Selo>}
                      <SeloInclusoesPedido inclusoes={incs} semPlano={semPlano} />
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
                  {linhas.map(({ p, ev, c, r, total, minha, aberto, incs, semPlano }) => {
                    const ModalI = p.modal === 'maritimo' ? Ship : PlaneTakeoff
                    return (
                      <tr key={p.id} className="cursor-pointer" onClick={() => nav(`/pedidos/${p.id}`)}>
                        <td>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <ModalI size={15} className="shrink-0 text-tinta-3" aria-label={r.rotulo} />
                            <Link to={`/pedidos/${p.id}`} className="whitespace-nowrap font-medium text-tinta hover:underline" onClick={(e) => e.stopPropagation()}>{p.numero}</Link>
                            {minha && <Selo tom="marca">sua vez</Selo>}
                            {p.fora_prazo && aberto && <Selo tom="atencao" icone={Clock3} title={p.justificativa_prazo ?? ''}>fora do prazo</Selo>}
                            <SeloInclusoesPedido inclusoes={incs} semPlano={semPlano} />
                          </div>
                          {p.po_franca && <div className="mt-0.5 pl-6 text-xs text-tinta-3">PO {p.po_franca}</div>}
                        </td>
                        <td><div className="mb-1.5 text-xs text-tinta-2">{ROTULO_STATUS[p.status]}</div><ProgressoMini pedido={p} eventos={ev} /></td>
                        <td className="text-sm text-tinta-2">{aberto ? COM_QUEM[p.status] ?? '—' : '—'}</td>
                        <td className="whitespace-nowrap">
                          <div className="tabular-nums">{fmtData(p.data_embarque)}</div>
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
    </>
  )
}
