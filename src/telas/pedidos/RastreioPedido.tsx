import { CalendarClock, Clock3, Download, MapPin, PartyPopper, PlaneTakeoff, Receipt, Ship, type LucideIcon } from 'lucide-react'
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
import type { Dados } from './Pedido'
import { t, tp, nomeProduto } from '../../i18n/idioma'

/** Visão da França: rastreio do pedido, como um acompanhamento de entrega. Nada de telas internas. */
export function RastreioPedido({ dados, novo, userId, regras, recarregar }: { dados: Dados; novo: boolean; userId: string; regras: RegrasModal; recarregar: () => void }) {
  const { pedido, itens, produtos, eventos, alteracoes, plano, recebimentos, packing, invoice } = dados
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
  const atual = rastreio.marcos.find((m) => m.estado === 'atual')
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
  const ultima = rastreio.atualizacoes.find((a) => a.tipo !== 'previsao')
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
        acoes={<button className="btn-secundario" onClick={() => exportarPedidoExcel(dados, { somenteResumo: true })}><Download size={16} aria-hidden /> {t('Resumo em Excel')}</button>}
      />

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
          <Atualizacoes itens={rastreio.atualizacoes} hoje={hj} />
        </div>

        <section className="min-w-0 space-y-4">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">{t('Produtos')} {ajustado && <Selo tom="atencao">{t('com ajustes do Supply')}</Selo>}</h2>
          <div className="cartao overflow-hidden p-0">
            <div className="overflow-x-auto">
              <table className="grade">
                <thead><tr><th>{t('Produto')}</th><th className="num">{t('Pedido')}</th><th className="num">{t('Confirmado')}</th><th className="num">{t('Preço un.')}</th><th className="num">{t('Total')}</th></tr></thead>
                <tbody>
                  {itens.map((i) => { const p = prod(i.sku); const dif = i.qtd_aprovada !== null && i.qtd_aprovada !== i.qtd_solicitada; const preco = i.preco_eur ?? p?.preco_interco_eur ?? 0; return (
                    <tr key={i.id}>
                      <td className="min-w-56"><div className="font-medium text-tinta">{nomeProduto(p, i.sku)}</div><div className="font-mono text-xs text-tinta-3">{i.sku}</div></td>
                      <td className="num">{fmtNum(i.qtd_solicitada)}</td>
                      <td className="num">{i.qtd_aprovada === null ? <span className="text-tinta-3">{t('em análise')}</span> : <span className={dif ? 'font-semibold text-alerta' : ''}>{fmtNum(i.qtd_aprovada)}</span>}</td>
                      <td className="num">{fmtEur(preco)}</td>
                      <td className="num font-medium">{fmtEur(preco * qtdFinal(i))}</td>
                    </tr>) })}
                </tbody>
                <tfoot><tr><td colSpan={4} className="border-t border-linha px-3 py-3 text-right text-sm text-tinta-2">{t('Total estimado')}</td><td className="num border-t border-linha px-3 py-3 text-base font-semibold">{fmtEur(total)}</td></tr></tfoot>
              </table>
            </div>
            {pedido.observacao && <p className="border-t border-linha px-4 py-3 text-sm"><span className="text-tinta-3">{t('Suas observações')}:</span> {pedido.observacao}</p>}
          </div>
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
