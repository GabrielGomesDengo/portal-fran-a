import { useCallback, useEffect, useState } from 'react'
import { Navigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowRight, CalendarClock, ClipboardCheck, Download, Factory, FileText, Hourglass, MessageSquareWarning, MoreHorizontal, PackageCheck, PackagePlus, PlaneTakeoff, Ship, Truck, Undo2, XCircle,
  type LucideIcon,
} from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { carregarPedido, listarAlteracoes, listarEventos, mudarStatus, type Alteracao } from '../../dados/pedidos'
import { listarProdutos } from '../../dados/produtos'
import { carregarTabelaContract } from '../../dados/contractDate'
import { Carregando, Erro } from '../../components/Carregando'
import { fmtData, fmtEur, fmtNum } from '../../lib/formatos'
import { exportarPedidoExcel } from '../../documentos/exportarPedido'
import { PainelSupply } from './PainelSupply'
import { PainelFranca } from './PainelFranca'
import { PainelPCP } from './PainelPCP'
import { PainelRecebimento } from './PainelRecebimento'
import { PainelPackingList } from './PainelPackingList'
import { PainelInvoice } from './PainelInvoice'
import { carregarInvoice, carregarPackingList, listarRecebimentos, type CreditNote, type Invoice, type InvoiceLinha, type PackingList, type Pallet, type Recebimento } from '../../dados/operacoes'
import { listarPlano, type LotePlano } from '../../dados/plano'
import { carregarParametros } from '../../dados/parametros'
import { regrasDoModal } from '../../dominio/modal'
import { IndicadorCiclo, SeloPrazo, resumoCiclo } from '../../components/Ciclo'
import { CartoesAtendimento, ROTULO_FONTE, TabelaAtendimento } from '../../components/Atendimento'
import { linhasAtendimento, resumirAtendimento } from '../../dominio/atendimento'
import { RastreioPedido } from './RastreioPedido'
import { PainelInclusoes } from './PainelInclusoes'
import { listarInclusoes } from '../../dados/inclusoes'
import { inclusoesSemPlano, type Inclusao } from '../../dominio/inclusao'
import { SeloInclusao, fundoInclusao, inclusoesPorSku } from '../../components/Inclusao'
import { Abas, Aviso, CabecalhoPagina, Selo, type Aba, type Tom } from '../../components/ui'
import type { FaixaContractDate } from '../../dominio/contractDate'
import { ROTULO_STATUS, type Perfil, type Pedido as TPedido, type PedidoItem, type Produto, type StatusPedido } from '../../tipos/dominio'

type Evento = { para_status: StatusPedido; motivo: string | null; criado_em: string }
export type Dados = { pedido: TPedido; itens: PedidoItem[]; produtos: Produto[]; eventos: Evento[]; alteracoes: Alteracao[]; contract: FaixaContractDate[]; plano: LotePlano[]; leadEstoque: number; antecedenciaEstoque: number
  recebimentos: Recebimento[]; packing: { pl: PackingList; pallets: Pallet[] } | null; invoice: { invoice: Invoice; linhas: InvoiceLinha[]; creditNotes: CreditNote[] } | null; params: Record<string, string>
  inclusoes: Inclusao[] }

type AbaId = 'pedido' | 'plano' | 'recebimento' | 'documentos' | 'historico'
const POS_PLANO: StatusPedido[] = ['plano_concluido', 'em_recebimento', 'packing_list', 'invoice_gerada', 'concluido']
const EM_OPS: StatusPedido[] = ['plano_concluido', 'em_recebimento', 'packing_list', 'invoice_gerada', 'concluido']
const DOCS: StatusPedido[] = ['packing_list', 'invoice_gerada', 'concluido']

/** Aba onde está o trabalho da etapa atual. */
function abaDaEtapa(s: StatusPedido): AbaId {
  if (s === 'aprovado' || s === 'em_planejamento_pcp') return 'plano'
  if (s === 'plano_concluido' || s === 'em_recebimento') return 'recebimento'
  if (DOCS.includes(s)) return 'documentos'
  return 'pedido'
}

/** Com quem está o pedido agora (para quem não tem ação). */
const COM_QUEM: Partial<Record<StatusPedido, string>> = {
  rascunho: 'França', enviado: 'Supply', em_validacao_supply: 'Supply', ajustado_supply: 'França', aguardando_fr: 'França', recusado_supply: 'França',
  aprovado: 'PCP', em_planejamento_pcp: 'PCP', plano_concluido: 'Operações', em_recebimento: 'Operações', packing_list: 'Operações', invoice_gerada: 'Operações',
}

/** Nome legível de cada tipo de registro da trilha de ajustes. */
const ROTULO_CAMPO: Record<string, string> = {
  quantidade: 'quantidade', item_incluido: 'item incluído pelo Supply', item_removido: 'item removido', data_embarque: 'Data de embarque', observacao: 'Observação',
  inclusao_solicitada: 'inclusão solicitada pela França', inclusao_aprovada: 'inclusão aprovada', inclusao_recusada: 'inclusão recusada', inclusao_cancelada: 'inclusão cancelada pela França',
}

type Acao = { tom: Tom; icone: LucideIcon; titulo: string; texto: string; botao?: { rotulo: string; onClick?: () => void; aba?: AbaId } }

export function Pedido() {
  const { id } = useParams()
  const [sp, setSp] = useSearchParams()
  const { user, perfil } = useAuth()
  const [dados, setDados] = useState<Dados | null>(null)
  const [erro, setErro] = useState<unknown>(null)
  const [ocupado, setOcupado] = useState(false)
  const [maisAberto, setMaisAberto] = useState(false)

  const carregar = useCallback(() => {
    if (!id) return
    Promise.all([carregarPedido(id), listarProdutos(), listarEventos(id), listarAlteracoes(id), carregarTabelaContract(), listarPlano(id), carregarParametros(), listarRecebimentos(id), carregarPackingList(id), carregarInvoice(id), listarInclusoes(id).catch(() => [] as Inclusao[])])
      .then(([d, produtos, eventos, alteracoes, c, plano, params, recebimentos, packing, invoice, inclusoes]) => setDados({ ...d, produtos, eventos: eventos as Evento[], alteracoes, contract: c.tabela, plano, inclusoes,
        ...(() => { const r = regrasDoModal(params, d.pedido.modal ?? 'aereo'); return { leadEstoque: r.leadEstoqueDias, antecedenciaEstoque: r.antecedenciaEstoqueDias } })(), recebimentos, packing, invoice, params }))
      .catch(setErro)
  }, [id])
  useEffect(carregar, [carregar])

  if (erro && !dados) return <Erro erro={erro} />
  if (!dados || !user || !perfil) return <Carregando />
  const { pedido, itens, produtos, eventos, alteracoes, contract, plano, leadEstoque, antecedenciaEstoque, recebimentos, packing, invoice, params, inclusoes } = dados
  const regras = regrasDoModal(params, pedido.modal ?? 'aereo')
  // Rascunho ainda não é pedido: abre direto no editor para continuar de onde parou.
  if (pedido.status === 'rascunho') return <Navigate to={`/pedidos/novo?rascunho=${pedido.id}`} replace />
  // A França vê só o rastreio do pedido (e a ação de aceitar ajustes, quando houver).
  if (perfil.perfil === 'franca') return <RastreioPedido dados={dados} novo={!!sp.get('novo')} userId={user.id} regras={regras} recarregar={carregar} />

  const p_: Perfil = perfil.perfil
  const ehAdmin = p_ === 'admin'
  const ehSupply = p_ === 'supply' || ehAdmin
  const ehPCP = p_ === 'pcp' || ehAdmin
  const ehOps = p_ === 'operacoes' || ehAdmin
  const st = pedido.status
  const chave = `${st}-${pedido.atualizado_em}-${eventos.length}`
  const prod = (sku: string) => produtos.find((p) => p.sku === sku)
  const qtdFinal = (i: PedidoItem) => i.qtd_aprovada ?? i.qtd_solicitada
  const total = itens.reduce((s, i) => s + (i.preco_eur ?? prod(i.sku)?.preco_interco_eur ?? 0) * qtdFinal(i), 0)
  const motivoRecusa = [...eventos].reverse().find((e) => e.para_status === 'recusado_supply')?.motivo ?? null
  const podeReabrir = ehAdmin && (st === 'aprovado' || st === 'em_planejamento_pcp' || st === 'plano_concluido')
  const ciclo = resumoCiclo(pedido, eventos)
  const incPendentes = inclusoes.filter((i) => i.status === 'pendente')
  const incPorSku = inclusoesPorSku(itens, inclusoes)
  const incSemPlano = inclusoesSemPlano(st, itens, new Set(plano.map((l) => l.sku)))

  const aba = ((sp.get('aba') as AbaId | null) ?? abaDaEtapa(st))
  const irPara = (a: AbaId) => { const n = new URLSearchParams(sp); n.set('aba', a); n.delete('novo'); setSp(n, { replace: true }); window.scrollTo({ top: document.getElementById('abas-pedido')!.offsetTop - 80, behavior: 'smooth' }) }

  async function mudar(para: StatusPedido, motivo: string | null = null) {
    setOcupado(true); setErro(null)
    try { await mudarStatus(pedido, para, user!.id, motivo); carregar() } catch (e) { setErro(e) } finally { setOcupado(false) }
  }
  async function reabrir(para: 'em_validacao_supply' | 'recusado_supply') {
    setMaisAberto(false)
    const motivo = window.prompt(para === 'recusado_supply' ? 'Motivo da reprovação (obrigatório):' : 'Motivo para reabrir a validação (obrigatório):')
    if (!motivo || !motivo.trim()) return
    await mudar(para, motivo.trim())
  }

  // ---------- "Sua ação agora" ----------
  const acao: Acao = (() => {
    if (st === 'cancelado') return { tom: 'erro', icone: XCircle, titulo: 'Pedido cancelado', texto: 'Nenhuma ação pendente.' }
    if (st === 'concluido') return { tom: 'ok', icone: PackageCheck, titulo: 'Pedido concluído', texto: 'Invoice emitida e carga liberada. Os documentos estão na aba Documentos.', botao: { rotulo: 'Ver documentos', aba: 'documentos' } }
    if (ehSupply && st === 'enviado') return { tom: 'marca', icone: ClipboardCheck, titulo: 'Validar o pedido da França', texto: pedido.fora_prazo ? 'Pedido colocado fora do prazo: ao aprovar, você confirma a exceção.' : 'Confira quantidades, data de embarque e aprove, ajuste ou recuse.', botao: { rotulo: 'Iniciar validação', onClick: () => mudar('em_validacao_supply') } }
    if (ehSupply && st === 'em_validacao_supply') return { tom: 'marca', icone: ClipboardCheck, titulo: 'Concluir a validação', texto: 'Edite o que precisar na aba Pedido e escolha aprovar, enviar ajuste para a França ou recusar.', botao: { rotulo: 'Ir para a validação', aba: 'pedido' } }
    if (ehSupply && incPendentes.length > 0) return { tom: 'marca', icone: PackagePlus, titulo: incPendentes.length === 1 ? 'Responder 1 inclusão da França' : `Responder ${incPendentes.length} inclusões da França`, texto: 'A França pediu itens novos neste pedido. Aprove ou recuse cada um; o pedido segue na etapa atual.', botao: { rotulo: 'Ver inclusões', aba: 'pedido' } }
    if (ehPCP && incSemPlano.length > 0) return { tom: 'marca', icone: Factory, titulo: incSemPlano.length === 1 ? 'Planejar 1 item incluído' : `Planejar ${incSemPlano.length} itens incluídos`, texto: 'Inclusões aprovadas depois do plano concluído. Defina atendimento, quantidade e data de produção e salve o plano.', botao: { rotulo: 'Ir para o plano', aba: 'plano' } }
    if (ehPCP && st === 'aprovado') return { tom: 'marca', icone: Factory, titulo: 'Montar o plano de produção', texto: `Produzir até ${fmtData(somarDiasLocal(pedido.data_embarque, -(leadEstoque + antecedenciaEstoque)))} para estar no estoque a tempo.`, botao: { rotulo: 'Iniciar plano', onClick: () => mudar('em_planejamento_pcp') } }
    if (ehPCP && st === 'em_planejamento_pcp') return { tom: 'marca', icone: Factory, titulo: 'Concluir o plano de produção', texto: 'Defina lotes, quantidades e datas; ao concluir, o convite da reunião no Teams é gerado.', botao: { rotulo: 'Ir para o plano', aba: 'plano' } }
    if (ehOps && (st === 'plano_concluido' || st === 'em_recebimento')) return { tom: 'marca', icone: Truck, titulo: 'Receber a produção', texto: `Confirme lote, fabricação e quantidade. Tudo no estoque até ${fmtData(somarDiasLocal(pedido.data_embarque, -antecedenciaEstoque))}.`, botao: { rotulo: 'Ir para o recebimento', aba: 'recebimento' } }
    if (ehOps && st === 'packing_list') return { tom: 'marca', icone: FileText, titulo: 'Montar o packing list', texto: 'Distribua os lotes nos pallets e conclua para gerar a invoice.', botao: { rotulo: 'Ir para documentos', aba: 'documentos' } }
    if (ehOps && st === 'invoice_gerada') return { tom: 'marca', icone: FileText, titulo: 'Emitir a invoice', texto: 'Confira número, PTAX e credit notes e emita a invoice.', botao: { rotulo: 'Ir para documentos', aba: 'documentos' } }
    if (ehAdmin && (st === 'aguardando_fr' || st === 'recusado_supply')) return { tom: 'atencao', icone: MessageSquareWarning, titulo: 'Aguardando a França', texto: 'Como Admin, você pode responder pela França na aba Pedido.', botao: { rotulo: 'Ver ajustes', aba: 'pedido' } }
    const quem = COM_QUEM[st]
    return { tom: 'neutro', icone: Hourglass, titulo: quem ? `Com ${quem}` : ROTULO_STATUS[st], texto: `Etapa atual: ${ROTULO_STATUS[st]}. Nenhuma ação sua agora.` }
  })()

  const abas: Aba<AbaId>[] = [
    { id: 'pedido', rotulo: 'Pedido', contador: incPendentes.length ? `${itens.length} +${incPendentes.length}` : itens.length, tom: incPendentes.length && ehSupply ? 'marca' : undefined },
    { id: 'plano', rotulo: 'Plano PCP', desabilitada: !(['aprovado', 'em_planejamento_pcp'] as StatusPedido[]).includes(st) && !POS_PLANO.includes(st), tom: aba !== 'plano' && abaDaEtapa(st) === 'plano' ? 'marca' : undefined, contador: abaDaEtapa(st) === 'plano' ? '•' : undefined },
    { id: 'recebimento', rotulo: 'Recebimento', desabilitada: !EM_OPS.includes(st), contador: recebimentos.length ? `${recebimentos.filter((r) => r.qtd_recebida > 0).length}` : abaDaEtapa(st) === 'recebimento' ? '•' : undefined, tom: abaDaEtapa(st) === 'recebimento' ? 'marca' : undefined },
    { id: 'documentos', rotulo: 'Documentos', desabilitada: !DOCS.includes(st), contador: abaDaEtapa(st) === 'documentos' && st !== 'concluido' ? '•' : undefined, tom: abaDaEtapa(st) === 'documentos' && st !== 'concluido' ? 'marca' : undefined },
    { id: 'historico', rotulo: 'Histórico', contador: eventos.length },
  ]
  const abaAtiva = abas.find((a) => a.id === aba && !a.desabilitada) ? aba : 'pedido'

  const atend = (() => {
    const ls = linhasAtendimento({ itens, plano, recebimentos, faturado: invoice ? invoice.linhas : null, precoCadastro: (s) => prod(s)?.preco_interco_eur ?? null })
    return { ls, r: resumirAtendimento(ls) }
  })()
  const ModalIcone = pedido.modal === 'maritimo' ? Ship : PlaneTakeoff

  return (
    <div className="space-y-6">
      <CabecalhoPagina
        voltar={{ para: '/pedidos', rotulo: 'Pedidos' }}
        titulo={<span className="flex flex-wrap items-center gap-3">{pedido.numero} <Selo tom={st === 'cancelado' ? 'erro' : st === 'concluido' ? 'ok' : 'neutro'} className="text-sm">{ROTULO_STATUS[st]}</Selo></span>}
        subtitulo={<span className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="inline-flex items-center gap-1.5"><ModalIcone size={15} className="text-tinta-3" aria-hidden />{regras.rotulo}</span>{pedido.po_franca && <span className="text-tinta-3">PO {pedido.po_franca}</span>}<SeloPrazo pedido={pedido} minimo={regras.antecedenciaPedidoDias} /></span>}
        acoes={<>
          <button className="btn-secundario" onClick={() => exportarPedidoExcel({ ...dados, recebimentos, packing, invoice })}><Download size={16} aria-hidden /> Excel</button>
          {podeReabrir && (
            <div className="relative">
              <button className="btn-secundario !px-2.5" aria-label="Mais ações" aria-expanded={maisAberto} onClick={() => setMaisAberto(!maisAberto)}><MoreHorizontal size={18} aria-hidden /></button>
              {maisAberto && (
                <div role="menu" className="surgir absolute right-0 top-full z-20 mt-1 w-64 rounded-xl border border-linha bg-cartao p-1.5 shadow-lg">
                  <button role="menuitem" disabled={ocupado} onClick={() => reabrir('em_validacao_supply')} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-tinta/[0.04]"><Undo2 size={16} className="text-tinta-3" aria-hidden /> Reabrir validação e editar</button>
                  <button role="menuitem" disabled={ocupado} onClick={() => reabrir('recusado_supply')} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-erro hover:bg-erro-suave"><XCircle size={16} aria-hidden /> Reprovar pedido</button>
                </div>
              )}
            </div>
          )}
        </>}
      />

      {sp.get('novo') && <Aviso tom="ok" icone={PackageCheck} titulo="Pedido enviado para a Dengo Brasil.">O time de Supply vai validar e você será avisado.</Aviso>}
      {erro != null && <Erro erro={erro} />}

      {/* Resumo + próxima ação */}
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <section className="cartao space-y-5">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
            <Dado icone={CalendarClock} rotulo="Embarque" valor={fmtData(pedido.data_embarque)}
              detalhe={st === 'concluido' || st === 'cancelado' ? undefined : ciclo.diasAteEmbarque < 0 ? `passou há ${-ciclo.diasAteEmbarque} d` : `em ${ciclo.diasAteEmbarque} dias`}
              tom={st !== 'concluido' && st !== 'cancelado' ? (ciclo.diasAteEmbarque < 0 ? 'erro' : ciclo.diasAteEmbarque <= 14 ? 'atencao' : undefined) : undefined} />
            <Dado icone={ModalIcone} rotulo="Chegada na França" valor={fmtData(pedido.data_chegada_fr)} detalhe={`${pedido.transit_dias} dias de trânsito`} />
            <Dado icone={FileText} rotulo="Valor estimado" valor={fmtEur(total)} detalhe={`${itens.length} produtos`} />
            <Dado icone={Hourglass} rotulo="Tempo no ciclo" valor={`${fmtNum(ciclo.diasNoCiclo, 1)} d`} detalhe={`desde ${fmtData(pedido.criado_em.slice(0, 10))}`} />
          </dl>
          <div className="border-t border-linha pt-5"><IndicadorCiclo pedido={pedido} eventos={eventos} /></div>
        </section>

        <section className={`cartao flex flex-col gap-3 ${acao.tom === 'marca' ? 'border-marca bg-marca-suave/60' : ''}`} aria-live="polite">
          <div className="flex items-center gap-2 text-xs font-medium text-tinta-3">{acao.tom === 'marca' ? 'Sua ação agora' : 'Situação'}</div>
          <div className="flex items-start gap-3">
            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${acao.tom === 'marca' ? 'bg-marca text-tinta' : acao.tom === 'ok' ? 'bg-ok-suave text-ok' : acao.tom === 'erro' ? 'bg-erro-suave text-erro' : acao.tom === 'atencao' ? 'bg-alerta-suave text-alerta' : 'bg-tinta/[0.06] text-tinta-2'}`}><acao.icone size={20} aria-hidden /></span>
            <div>
              <p className="font-semibold text-tinta">{acao.titulo}</p>
              <p className="mt-0.5 text-sm text-tinta-2">{acao.texto}</p>
            </div>
          </div>
          {acao.botao && (
            <button className={acao.tom === 'marca' ? 'btn-primario mt-auto w-full' : 'btn-secundario mt-auto w-full'} disabled={ocupado}
              onClick={() => (acao.botao!.onClick ? acao.botao!.onClick() : irPara(acao.botao!.aba!))}>
              {acao.botao.rotulo} <ArrowRight size={16} aria-hidden />
            </button>
          )}
        </section>
      </div>

      {pedido.fora_prazo && pedido.justificativa_prazo && (
        <Aviso tom="atencao" icone={MessageSquareWarning} titulo="Pedido fora do prazo — justificativa da França">{pedido.justificativa_prazo}</Aviso>
      )}

      {/* Abas por fase */}
      <div id="abas-pedido" className="space-y-5">
        <Abas abas={abas} ativa={abaAtiva} onChange={(a) => { const n = new URLSearchParams(sp); n.set('aba', a); setSp(n, { replace: true }) }} />

        {abaAtiva === 'pedido' && (
          <div className="space-y-5">
            <PainelInclusoes pedido={pedido} inclusoes={inclusoes} produtos={produtos} podeResponder={ehSupply} aoConcluir={carregar} />
            {ehSupply && st === 'em_validacao_supply' ? (
              <PainelSupply key={`${pedido.atualizado_em}-${itens.length}`} pedido={pedido} itens={itens} produtos={produtos} contract={contract} userId={user.id} aoConcluir={carregar} />
            ) : (
              <>
                {ehAdmin && (st === 'aguardando_fr' || st === 'recusado_supply') && (
                  <PainelFranca pedido={pedido} itens={itens} produtos={produtos} alteracoes={alteracoes} motivoRecusa={motivoRecusa} userId={user.id} aoConcluir={carregar} />
                )}
                <section className="cartao overflow-hidden p-0">
                  <div className="overflow-x-auto">
                    <table className="grade">
                      <thead><tr><th>Produto</th><th>UM</th><th className="num">Solicitado</th><th className="num">Aprovado</th><th className="num">Preço</th><th className="num">Total</th></tr></thead>
                      <tbody>
                        {itens.map((i) => { const p = prod(i.sku); const dif = i.qtd_aprovada !== null && i.qtd_aprovada !== i.qtd_solicitada; const inc = incPorSku.get(i.sku); return (
                          <tr key={i.id} className={fundoInclusao(inc?.antecedencia_dias)}>
                            <td><div className="font-medium text-tinta">{p?.descricao_br ?? i.sku}</div><div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-tinta-3"><span className="font-mono">{i.sku}</span>{i.observacao ? <span>· {i.observacao}</span> : null}{inc && <SeloInclusao dias={inc.antecedencia_dias} />}</div></td>
                            <td className="text-tinta-3">{p?.unidade === 'Kg' ? 'kg' : 'UNID'}</td>
                            <td className="num">{fmtNum(i.qtd_solicitada)}</td>
                            <td className="num">{i.qtd_aprovada === null ? <span className="text-tinta-3">—</span> : <span className={dif ? 'font-semibold text-alerta' : ''}>{fmtNum(i.qtd_aprovada)}</span>}</td>
                            <td className="num">{fmtEur(i.preco_eur ?? p?.preco_interco_eur)}</td>
                            <td className="num font-medium">{fmtEur((i.preco_eur ?? p?.preco_interco_eur ?? 0) * qtdFinal(i))}</td>
                          </tr>) })}
                      </tbody>
                      <tfoot><tr><td colSpan={5} className="border-t border-linha px-3 py-3 text-right text-sm text-tinta-2">Total estimado</td><td className="num border-t border-linha px-3 py-3 text-base font-semibold">{fmtEur(total)}</td></tr></tfoot>
                    </table>
                  </div>
                  {pedido.observacao && <p className="border-t border-linha px-4 py-3 text-sm"><span className="text-tinta-3">Observações da França:</span> {pedido.observacao}</p>}
                </section>
              </>
            )}
            {atend.r.fonte !== 'pendente' && (
              <section className="cartao space-y-4">
                <div><h2 className="text-base font-semibold">Pedido × atendimento</h2><p className="text-sm text-tinta-3">{ROTULO_FONTE[atend.r.fonte]}</p></div>
                <CartoesAtendimento r={atend.r} />
                <TabelaAtendimento linhas={atend.ls} nome={(s) => prod(s)?.descricao_br ?? s} interno />
              </section>
            )}
          </div>
        )}

        {abaAtiva === 'plano' && (
          st === 'aprovado' ? (
            <div className="cartao text-center text-sm text-tinta-2">
              <Factory size={28} className="mx-auto mb-2 text-tinta-3" aria-hidden />
              Pedido aprovado. {ehPCP ? 'Inicie o plano para definir lotes e datas de produção.' : 'Aguardando o PCP iniciar o plano.'}
              {ehPCP && <div className="mt-3"><button className="btn-primario" disabled={ocupado} onClick={() => mudar('em_planejamento_pcp')}>Iniciar plano de produção</button></div>}
            </div>
          ) : (
            <PainelPCP key={`pcp-${chave}-${itens.length}`} pedido={pedido} itens={itens} produtos={produtos} plano={plano} contract={contract} inclusoes={inclusoes}
              leadEstoque={leadEstoque} antecedenciaEstoque={antecedenciaEstoque} userId={user.id} editavel={ehPCP && ['em_planejamento_pcp', 'plano_concluido', 'em_recebimento'].includes(st)} aoConcluir={carregar} />
          )
        )}

        {abaAtiva === 'recebimento' && (
          <PainelRecebimento key={`rec-${chave}`} pedido={pedido} itens={itens} produtos={produtos} plano={plano} recebimentos={recebimentos} contract={contract} inclusoes={inclusoes}
            leadEstoque={leadEstoque} antecedenciaEstoque={antecedenciaEstoque} userId={user.id} editavel={ehOps && ['plano_concluido', 'em_recebimento', 'packing_list', 'invoice_gerada'].includes(st)} aoConcluir={carregar}
            depositoFranca={params.deposito_expedicao_franca ?? ''} />
        )}

        {abaAtiva === 'documentos' && (
          <div className="space-y-5">
            <PainelPackingList key={`pl-${chave}`} pedido={pedido} produtos={produtos} recebimentos={recebimentos} inicial={packing}
              dimensoesPadrao={regras.dimensoesPallet} taraPallet={regras.taraPalletKg} taraMasterBox={regras.taraMasterBoxKg}
              userId={user.id} editavel={ehOps && st !== 'concluido'} aoConcluir={carregar} />
            {['invoice_gerada', 'concluido'].includes(st) && packing && (
              <PainelInvoice key={`inv-${chave}`} pedido={pedido} produtos={produtos} pallets={packing.pallets} recebimentos={recebimentos} inicial={invoice} contract={contract}
                incoterm={params.incoterm ?? 'EXW'} moeda={params.moeda_invoice ?? 'EUR'} numeroPL={packing.pl.numero} userId={user.id} editavel={ehOps && st !== 'concluido'} aoConcluir={carregar} />
            )}
          </div>
        )}

        {abaAtiva === 'historico' && (
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="cartao">
              <h2 className="mb-4 text-base font-semibold">Movimentações</h2>
              <ol className="relative space-y-4 border-l border-linha pl-5">
                {[...eventos].reverse().map((e, i) => (
                  <li key={i} className="relative">
                    <span className={`absolute -left-[26px] top-1 h-3 w-3 rounded-full border-2 border-cartao ${i === 0 ? 'bg-marca' : 'bg-tinta/30'}`} aria-hidden />
                    <p className="text-sm font-medium text-tinta">{ROTULO_STATUS[e.para_status] ?? e.para_status}</p>
                    {e.motivo && <p className="text-sm text-tinta-2">{e.motivo}</p>}
                    <p className="text-xs text-tinta-3">{new Date(e.criado_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                  </li>
                ))}
              </ol>
            </section>
            <section className="cartao">
              <h2 className="mb-4 text-base font-semibold">Ajustes e inclusões <span className="font-normal text-tinta-3">({alteracoes.length})</span></h2>
              {alteracoes.length === 0 ? <p className="text-sm text-tinta-3">Nenhum ajuste no pedido.</p> : (
                <ul className="divide-y divide-linha text-sm">
                  {alteracoes.map((a) => (
                    <li key={a.id} className="py-2">
                      <p><span className="font-medium">{a.sku ? `${prod(a.sku)?.descricao_br ?? a.sku}` : ROTULO_CAMPO[a.campo] ?? a.campo}</span>{a.sku ? <span className="text-tinta-3"> · {ROTULO_CAMPO[a.campo] ?? a.campo}</span> : null}</p>
                      <p className="text-tinta-2"><span className="text-tinta-3 line-through">{a.valor_antigo ?? '—'}</span> → <b>{a.valor_novo ?? '—'}</b></p>
                      <p className="text-xs text-tinta-3">{new Date(a.criado_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  )
}

function Dado({ icone: I, rotulo, valor, detalhe, tom }: { icone: LucideIcon; rotulo: string; valor: string; detalhe?: string; tom?: 'erro' | 'atencao' }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-xs font-medium text-tinta-3"><I size={14} aria-hidden /> {rotulo}</dt>
      <dd className="mt-1 text-lg font-semibold text-tinta num">{valor}</dd>
      {detalhe && <dd className={`text-xs ${tom === 'erro' ? 'font-medium text-erro' : tom === 'atencao' ? 'font-medium text-alerta' : 'text-tinta-3'}`}>{detalhe}</dd>}
    </div>
  )
}

function somarDiasLocal(data: string, dias: number) {
  const [a, m, d] = data.split('-').map(Number)
  const dt = new Date(Date.UTC(a, m - 1, d + dias))
  return dt.toISOString().slice(0, 10)
}
