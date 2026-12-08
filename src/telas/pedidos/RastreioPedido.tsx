import { useState } from 'react'
import { CalendarClock, Clock3, Download, MapPin, PackagePlus, PartyPopper, PlaneTakeoff, Receipt, Ship, X, type LucideIcon } from 'lucide-react'
import { Aviso, Barra, CabecalhoPagina, Selo } from '../../components/ui'
import { ImagemMarca } from '../../components/Marca'
import { Marcos, Atualizacoes } from '../../components/RastreioDetalhado'
import { CartoesAtendimento, ROTULO_FONTE, TabelaAtendimento } from '../../components/Atendimento'
import { linhasAtendimento, resumirAtendimento } from '../../dominio/atendimento'
import { montarRastreio } from '../../dominio/rastreio'
import { totaisPallet, linhaPesoDe } from '../../dominio/pesos'
import { hoje } from '../../lib/formatos'
import { exportarPedidoExcel } from '../../documentos/exportarPedido'
import { calcularCiclo } from '../../dominio/ciclo'
import type { RegrasModal } from '../../dominio/modal'
import { fmtData, fmtEur, fmtNum } from '../../lib/formatos'
import { PainelFranca } from './PainelFranca'
import { SolicitarInclusao } from './SolicitarInclusao'
import { cancelarInclusao } from '../../dados/inclusoes'
import { aceitaInclusao, atualizacoesInclusao, motivoExpiracao } from '../../dominio/inclusao'
import { LegendaInclusao, SeloInclusao, fundoInclusao, inclusoesPorSku } from '../../components/Inclusao'
import { Erro } from '../../components/Carregando'
import type { Dados } from './Pedido'
import { t, tp, nomeProduto } from '../../i18n/idioma'

/** Visão da França: rastreio do pedido, como um acompanhamento de entrega. Nada de telas internas. */
export function RastreioPedido({ dados, novo, userId, regras, recarregar }: { dados: Dados; novo: boolean; userId: string; regras: RegrasModal; recarregar: () => void }) {
  const { pedido, itens, produtos, eventos, alteracoes, plano, recebimentos, packing, invoice, inclusoes } = dados
  const [incluindo, setIncluindo] = useState(false)
  const [incEnviadas, setIncEnviadas] = useState<number | null>(null)
  const [cancelando, setCancelando] = useState<number | null>(null)
  const [erroInc, setErroInc] = useState<unknown>(null)
  const prod = (sku: string) => produtos.find((p) => p.sku === sku)
  const ciclo = calcularCiclo(eventos, pedido.criado_em, pedido.data_embarque)
  const hj = hoje()
  const nomeSku = (sku: string) => nomeProduto(prod(sku), sku)
  const pallets = packing?.pallets.filter((p) => p.linhas.length > 0) ?? []
  const pesoBruto = packing ? pallets.reduce((s, p) => s + totaisPallet(p.linhas.map((l) => linhaPesoDe(prod(l.sku), l.qtd, l.caixas)), packing.pl.tara_master_box_kg, packing.pl.tara_pallet_kg).bruto, 0) : null
  const rastreio = montarRastreio({
    criadoEm: pedido.criado_em, dataEmbarque: pedido.data_embarque, dataChegada: pedido.data_chegada_fr, foraPrazo: pedido.fora_prazo, antecedenciaDias: pedido.antecedencia_dias,
    status: pedido.status, hoje: hj, eventos, plano, recebimentos, nome: nomeSku,
    pallets: pallets.length || null, pesoBrutoKg: pesoBruto || null, invoiceNumero: invoice?.invoice.numero ?? null,
  })
  const atualizacoes = [...rastreio.atualizacoes, ...atualizacoesInclusao(inclusoes, nomeSku)].sort((a, b) => b.data.localeCompare(a.data))
  const atual = rastreio.marcos.find((m) => m.estado === 'atual')
  // Inclusões: aprovadas viram linhas do pedido; pendentes aparecem logo abaixo, à espera do Supply.
  const incPorSku = inclusoesPorSku(itens, inclusoes)
  const incPendentes = inclusoes.filter((i) => i.status === 'pendente')
  const incNaoAprovadas = inclusoes.filter((i) => i.status === 'recusada' || i.status === 'expirada')
  const podeIncluir = aceitaInclusao(pedido.status) && pedido.data_embarque > hj
  const valorPendente = incPendentes.reduce((s, i) => s + (prod(i.sku)?.preco_interco_eur ?? 0) * i.qtd, 0)
  async function cancelar(id: number) {
    setErroInc(null); setCancelando(id)
    try { await cancelarInclusao(id); recarregar() } catch (e) { setErroInc(e) } finally { setCancelando(null) }
  }
  const linhasAt = linhasAtendimento({ itens, plano, recebimentos, faturado: invoice ? invoice.linhas : null, precoCadastro: (s) => prod(s)?.preco_interco_eur ?? null })
  const resumoAt = resumirAtendimento(linhasAt)
  const qtdFinal = (q: { qtd_aprovada: number | null; qtd_solicitada: number }) => q.qtd_aprovada ?? q.qtd_solicitada
  const total = itens.reduce((s, i) => s + (i.preco_eur ?? prod(i.sku)?.preco_interco_eur ?? 0) * qtdFinal(i), 0)
  const ajustado = itens.some((i) => i.qtd_aprovada !== null && i.qtd_aprovada !== i.qtd_solicitada)
  const precisaAcao = pedido.status === 'aguardando_fr' || pedido.status === 'recusado_supply'
  // Progresso de produção: volume já no estoque / volume planejado (sem expor o plano interno).
  const planejado = plano.filter((l) => l.atendimento !== 'nao').reduce((s, l) => s + (l.qtd_planejada ?? 0), 0)
  const pronto = recebimentos.reduce((s, r) => s + r.qtd_recebida, 0)
  const pctPronto = planejado > 0 ? Math.min(1, pronto / planejado) : null
  const mostrarProducao = ['producao', 'expedicao', 'embarcado'].includes(ciclo.etapaAtual ?? '') && pctPronto !== null

  const ModalI = regras.modal === 'maritimo' ? Ship : PlaneTakeoff
  const ultima = atualizacoes.find((a) => a.tipo !== 'previsao')
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {novo && (
        <section className="surgir flex flex-col overflow-hidden rounded-2xl border border-ok/30 bg-ok-suave sm:flex-row">
          <ImagemMarca arquivo="pedido-enviado.jpg" className="h-40 w-full object-cover sm:h-auto sm:w-56" />
          <div className="flex flex-1 items-start gap-3 p-5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ok text-white"><PartyPopper size={20} aria-hidden /></span>
            <div>
              <p className="text-lg font-semibold text-tinta">{t('Pedido enviado!')}</p>
              <p className="mt-0.5 text-sm text-tinta-2">{t('O time de Supply da Dengo Brasil vai analisar e você acompanha cada etapa por aqui.')}</p>
            </div>
          </div>
        </section>
      )}

      <CabecalhoPagina
        voltar={{ para: '/', rotulo: t('Meus pedidos') }}
        sobre={<>{t('Pedido')} {pedido.numero}{pedido.po_franca ? ` · PO ${pedido.po_franca}` : ''}</>}
        titulo={ciclo.cancelado ? t('Pedido cancelado') : atual?.rotulo ?? t('Entregue na França')}
        subtitulo={!ciclo.cancelado && <>{atual?.detalhe && <span className="block">{atual.detalhe}</span>}{ultima && <span className="mt-0.5 block text-xs text-tinta-3">{t('Última atualização')}: {ultima.titulo}</span>}</>}
        acoes={<>
          {podeIncluir && <button className="btn-secundario" onClick={() => { setIncEnviadas(null); setIncluindo(true) }}><PackagePlus size={16} aria-hidden /> {t('Solicitar inclusão')}</button>}
          <button className="btn-secundario" onClick={() => exportarPedidoExcel(dados, { somenteResumo: true })}><Download size={16} aria-hidden /> {t('Resumo em Excel')}</button>
        </>}
      />
      {incEnviadas !== null && (
        <Aviso tom="ok" icone={PackagePlus} titulo={tp(incEnviadas, 'Inclusão de {n} produto enviada ao Supply', 'Inclusão de {n} produtos enviada ao Supply')}>
          {t('O pedido continua na etapa atual. Você vê a resposta aqui, item a item.')}
        </Aviso>
      )}
      {incluindo && <SolicitarInclusao pedido={pedido} itens={itens} inclusoes={inclusoes} produtos={produtos} aoFechar={() => setIncluindo(false)}
        aoEnviar={(n) => { setIncluindo(false); setIncEnviadas(n); recarregar() }} />}

      {precisaAcao && <PainelFranca pedido={pedido} itens={itens} produtos={produtos} alteracoes={alteracoes} userId={userId} aoConcluir={recarregar}
        motivoRecusa={[...eventos].reverse().find((e) => e.para_status === 'recusado_supply')?.motivo ?? null} />}

      <section className="cartao">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-4">
          <Cartao icone={ModalI} rotulo={t('Modal')} valor={t(regras.rotulo)} detalhe={regras.modal === 'maritimo' ? t('{n} semanas de trânsito', { n: Math.round(regras.transitDias / 7) }) : t('{n} dias de trânsito', { n: regras.transitDias })} />
          <Cartao icone={CalendarClock} rotulo={t('Embarque previsto')} valor={fmtData(pedido.data_embarque)} detalhe={!ciclo.cancelado && ciclo.etapaAtual !== 'embarcado' && ciclo.diasAteEmbarque >= 0 ? t('em {n} dias', { n: ciclo.diasAteEmbarque }) : undefined} />
          <Cartao icone={MapPin} rotulo={t('Chegada prevista na França')} valor={fmtData(pedido.data_chegada_fr)} />
          <Cartao icone={Receipt} rotulo={t('Valor estimado')} valor={fmtEur(total)} detalhe={tp(itens.length, '{n} produto', '{n} produtos')} />
        </dl>
      </section>
      {pedido.fora_prazo && <Aviso tom="atencao" icone={Clock3}>{t('Pedido colocado com {n} dias de antecedência (o recomendado para {modal} é {min}). Ele seguiu com aprovação especial do Supply.', { n: pedido.antecedencia_dias ?? 0, modal: t(regras.rotulo).toLowerCase(), min: regras.antecedenciaPedidoDias })}</Aviso>}

      <div className="grid gap-6 lg:grid-cols-[330px_1fr]">
        <div className="space-y-4">
          <h2 className="text-base font-semibold">{t('Acompanhamento')}</h2>
          <Marcos marcos={rastreio.marcos} />
          {mostrarProducao && (
            <div className="cartao">
              <div className="flex items-baseline justify-between"><span className="text-sm font-medium text-tinta-2">{t('Produção no estoque')}</span><span className="text-lg font-semibold num">{Math.round(pctPronto! * 100)}%</span></div>
              <Barra className="mt-2" valor={pctPronto!} tom="ok" />
              <p className="mt-2 text-xs text-tinta-3">{t('{a} de {b} UNID/kg prontas.', { a: fmtNum(pronto), b: fmtNum(planejado) })}</p>
            </div>
          )}
          <Atualizacoes itens={atualizacoes} hoje={hj} />
        </div>

        <section className="min-w-0 space-y-4">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">{t('Produtos')} {ajustado && <Selo tom="atencao">{t('com ajustes do Supply')}</Selo>}
            {incPendentes.length > 0 && <Selo tom="marca">{tp(incPendentes.length, '{n} inclusão aguardando o Supply', '{n} inclusões aguardando o Supply')}</Selo>}</h2>
          <div className="cartao overflow-hidden p-0">
            <div className="overflow-x-auto">
              <table className="grade">
                <thead><tr><th>{t('Produto')}</th><th className="num">{t('Pedido')}</th><th className="num">{t('Confirmado')}</th><th className="num">{t('Preço un.')}</th><th className="num">{t('Total')}</th></tr></thead>
                <tbody>
                  {itens.map((i) => { const p = prod(i.sku); const dif = i.qtd_aprovada !== null && i.qtd_aprovada !== i.qtd_solicitada; const preco = i.preco_eur ?? p?.preco_interco_eur ?? 0; const inc = incPorSku.get(i.sku); return (
                    <tr key={i.id} className={fundoInclusao(inc?.antecedencia_dias)}>
                      <td className="min-w-56"><div className="font-medium text-tinta">{nomeProduto(p, i.sku)}</div><div className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-tinta-3">{i.sku}{inc && <SeloInclusao dias={inc.antecedencia_dias} className="font-sans" />}</div></td>
                      <td className="num">{fmtNum(i.qtd_solicitada)}</td>
                      <td className="num">{i.qtd_aprovada === null ? <span className="text-tinta-3">{t('em análise')}</span> : <span className={dif ? 'font-semibold text-alerta' : ''}>{fmtNum(i.qtd_aprovada)}</span>}</td>
                      <td className="num">{fmtEur(preco)}</td>
                      <td className="num font-medium">{fmtEur(preco * qtdFinal(i))}</td>
                    </tr>) })}
                  {incPendentes.map((inc) => { const p = prod(inc.sku); const preco = p?.preco_interco_eur ?? 0; return (
                    <tr key={`inc-${inc.id}`} className={`${fundoInclusao(inc.antecedencia_dias)} text-tinta-2`}>
                      <td className="min-w-56">
                        <div className="font-medium text-tinta">{nomeProduto(p, inc.sku)}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-tinta-3"><span className="font-mono">{inc.sku}</span><SeloInclusao dias={inc.antecedencia_dias} />
                          <button className="inline-flex items-center gap-1 rounded px-1 font-medium text-tinta-2 underline-offset-2 hover:text-erro hover:underline disabled:opacity-50" disabled={cancelando === inc.id} onClick={() => cancelar(inc.id)}>
                            <X size={12} aria-hidden />{cancelando === inc.id ? t('Cancelando…') : t('Cancelar solicitação')}</button></div>
                      </td>
                      <td className="num">{fmtNum(inc.qtd)}</td>
                      <td className="num"><span className="pill bg-cartao/70 text-tinta-2">{t('aguardando Supply')}</span></td>
                      <td className="num">{fmtEur(preco)}</td>
                      <td className="num text-tinta-3">{fmtEur(preco * inc.qtd)}</td>
                    </tr>) })}
                </tbody>
                <tfoot>
                  <tr><td colSpan={4} className="border-t border-linha px-3 py-3 text-right text-sm text-tinta-2">{t('Total estimado')}</td><td className="num border-t border-linha px-3 py-3 text-base font-semibold">{fmtEur(total)}</td></tr>
                  {incPendentes.length > 0 && <tr><td colSpan={4} className="px-3 pb-3 text-right text-xs text-tinta-3">{t('Inclusões aguardando o Supply (fora do total)')}</td><td className="num px-3 pb-3 text-xs text-tinta-3">+ {fmtEur(valorPendente)}</td></tr>}
                </tfoot>
              </table>
            </div>
            {pedido.observacao && <p className="border-t border-linha px-4 py-3 text-sm"><span className="text-tinta-3">{t('Suas observações')}:</span> {pedido.observacao}</p>}
            {(incPorSku.size > 0 || incPendentes.length > 0) && <LegendaInclusao className="border-t border-linha px-4 py-3" />}
          </div>
          {erroInc ? <Erro erro={erroInc} /> : null}
          {incNaoAprovadas.length > 0 && (
            <div className="cartao space-y-2">
              <h3 className="text-sm font-semibold">{t('Inclusões não aprovadas')}</h3>
              <ul className="divide-y divide-linha text-sm">
                {incNaoAprovadas.map((inc) => (
                  <li key={inc.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 py-2">
                    <Selo tom={inc.status === 'recusada' ? 'erro' : 'neutro'}>{inc.status === 'recusada' ? t('Recusada') : t('Não analisada a tempo')}</Selo>
                    <span className="font-medium text-tinta">{nomeSku(inc.sku)}</span><span className="text-xs text-tinta-3">{fmtNum(inc.qtd)}</span>
                    {inc.resposta && <span className="basis-full text-xs text-tinta-2">{inc.status === 'expirada' ? motivoExpiracao(inc.resposta) : inc.resposta}</span>}
                  </li>))}
              </ul>
            </div>
          )}
          <p className="text-xs text-tinta-3">{t('Valores aproximados. O valor final é o da invoice comercial emitida no embarque.')}</p>
        </section>
      </div>
      {resumoAt.fonte === 'nota' && (
        <section className="cartao space-y-4">
          <div><h2 className="text-base font-semibold">{t('Pedido × atendimento')}</h2><p className="text-sm text-tinta-3">{ROTULO_FONTE[resumoAt.fonte]}</p></div>
          <CartoesAtendimento r={resumoAt} />
          <TabelaAtendimento linhas={linhasAt} nome={nomeSku} />
        </section>
      )}
    </div>
  )
}

function Cartao({ icone: I, rotulo, valor, detalhe }: { icone: LucideIcon; rotulo: string; valor: string; detalhe?: string }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-xs font-medium text-tinta-3"><I size={14} aria-hidden /> {rotulo}</dt>
      <dd className="mt-1 text-lg font-semibold text-tinta num">{valor}</dd>
      {detalhe && <dd className="text-xs text-tinta-3">{detalhe}</dd>}
    </div>
  )
}
