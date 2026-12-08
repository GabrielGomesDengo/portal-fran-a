import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { PackagePlus, Search, X } from 'lucide-react'
import { solicitarInclusao } from '../../dados/inclusoes'
import { listarCampanhas } from '../../dados/campanhas'
import { liberacaoSazonal, type Campanha } from '../../dominio/campanhas'
import { diasEntre } from '../../dominio/calendario'
import { qtdDeCaixas } from '../../dominio/caixas'
import type { Inclusao } from '../../dominio/inclusao'
import { fmtData, fmtEur, fmtNum, hoje } from '../../lib/formatos'
import { Erro } from '../../components/Carregando'
import { Stepper } from '../../components/CaixasStepper'
import { SeloInclusao } from '../../components/Inclusao'
import { SeloSazonal } from '../../components/Sazonal'
import type { Pedido, PedidoItem, Produto } from '../../tipos/dominio'
import { t, tp, nomeProduto } from '../../i18n/idioma'

const um = (p: Produto) => (p.unidade.toLowerCase() === 'kg' ? 'kg' : t('UNID'))

/** A França pede itens novos num pedido já enviado. Cada item vira uma linha pendente para o Supply aprovar. */
export function SolicitarInclusao({ pedido, itens, inclusoes, produtos, aoFechar, aoEnviar }: {
  pedido: Pedido; itens: PedidoItem[]; inclusoes: Inclusao[]; produtos: Produto[]; aoFechar: () => void; aoEnviar: (n: number) => void
}) {
  const [campanhas, setCampanhas] = useState<Campanha[]>([])
  const [busca, setBusca] = useState('')
  const [carrinho, setCarrinho] = useState<Record<string, number>>({})
  const [motivo, setMotivo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<unknown>(null)
  useEffect(() => { listarCampanhas().then(setCampanhas).catch(() => setCampanhas([])) }, [])
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !enviando) aoFechar() }; window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc) }, [aoFechar, enviando])

  const hj = hoje()
  const dias = diasEntre(hj, pedido.data_embarque)
  const jaNoPedido = useMemo(() => new Set([...itens.map((i) => i.sku), ...inclusoes.filter((i) => i.status === 'pendente').map((i) => i.sku)]), [itens, inclusoes])
  // Mesmas regras do catálogo: ativo, com múltiplo de caixa e, se sazonal, dentro da campanha para esta data.
  const disponiveis = useMemo(() => produtos.filter((p) => {
    if (!p.ativo || jaNoPedido.has(p.sku) || !p.multiplo_caixa || p.multiplo_caixa <= 0) return false
    const l = liberacaoSazonal(p.sazonalidade, campanhas, hj, pedido.data_embarque)
    return !l || l.liberado
  }).sort((a, b) => (b.qtd_10_meses ?? 0) - (a.qtd_10_meses ?? 0)), [produtos, jaNoPedido, campanhas, hj, pedido.data_embarque])
  const visiveis = useMemo(() => {
    const b = busca.trim().toLowerCase()
    return disponiveis.filter((p) => !b || p.sku.includes(b) || p.descricao_br.toLowerCase().includes(b) || (p.descricao_fr ?? '').toLowerCase().includes(b) || (p.familia ?? '').toLowerCase().includes(b))
  }, [disponiveis, busca])
  const escolhidos = Object.entries(carrinho).filter(([, c]) => c > 0).map(([sku, caixas]) => { const p = produtos.find((x) => x.sku === sku)!; const qtd = qtdDeCaixas(caixas, p.multiplo_caixa ?? 0); return { p, caixas, qtd, total: qtd * (p.preco_interco_eur ?? 0) } })
  const total = escolhidos.reduce((s, e) => s + e.total, 0)
  const podeEnviar = escolhidos.length > 0 && motivo.trim().length >= 5 && !enviando

  async function enviar() {
    setEnviando(true); setErro(null)
    try {
      const n = await solicitarInclusao(pedido.id, escolhidos.map((e) => ({ sku: e.p.sku, caixas: e.caixas })), motivo.trim())
      aoEnviar(n)
    } catch (e) { setErro(e); setEnviando(false) }
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-tinta/40 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="titulo-inclusao"
      onClick={(e) => { if (e.target === e.currentTarget && !enviando) aoFechar() }}>
      <div className="surgir flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-cartao shadow-xl sm:rounded-2xl">
        <header className="flex items-start gap-3 border-b border-linha px-5 py-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-tinta/[0.06] text-tinta"><PackagePlus size={20} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <h2 id="titulo-inclusao" className="text-lg font-semibold">{t('Solicitar inclusão no pedido {n}', { n: pedido.numero })}</h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-tinta-2">
              {t('Embarque em {d} (faltam {n} dias).', { d: fmtData(pedido.data_embarque), n: dias })} <SeloInclusao dias={dias} />
            </p>
          </div>
          <button className="btn-fantasma !p-2" onClick={aoFechar} disabled={enviando} aria-label={t('Fechar')}><X size={18} aria-hidden /></button>
        </header>

        <div className="space-y-4 overflow-y-auto px-5 py-4">
          <p className="rounded-xl bg-tinta/[0.04] px-4 py-3 text-sm text-tinta-2">{t('O Supply aprova ou recusa cada item. O pedido continua na etapa atual e os itens aprovados entram destacados como inclusão. Só produtos que ainda não estão no pedido, em caixas fechadas.')}</p>
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-tinta-3" aria-hidden />
            <input className="w-full !pl-9" type="search" placeholder={t('Buscar produto ou SKU')} value={busca} onChange={(e) => setBusca(e.target.value)} aria-label={t('Buscar produto ou SKU')} />
          </div>
          <ul className="rolagem-fina max-h-80 space-y-1.5 overflow-y-auto pr-1">
            {visiveis.length === 0 && <li className="rounded-lg border border-linha px-3 py-4 text-center text-sm text-tinta-3">{t('Nenhum produto encontrado com esses filtros.')}</li>}
            {visiveis.slice(0, 60).map((p) => { const cx = carrinho[p.sku] ?? 0; return (
              <li key={p.sku} className={`grid grid-cols-[1fr_auto] items-center gap-3 rounded-lg border px-3 py-2 ${cx > 0 ? 'border-marca bg-marca-suave/60' : 'border-linha'}`}>
                <div className="min-w-0">
                  <div className="text-sm font-medium leading-tight">{p.sazonalidade && <SeloSazonal s={p.sazonalidade} className="mr-1.5 align-middle" />}{nomeProduto(p)}</div>
                  <div className="mt-0.5 text-xs text-tinta-3"><span className="font-mono">{p.sku}</span> · {t('caixa com')} {fmtNum(p.multiplo_caixa)} {um(p)} · {fmtEur(p.preco_interco_eur)}/{um(p)}</div>
                </div>
                <Stepper caixas={cx} porCaixa={p.multiplo_caixa ?? 0} um={um(p)} rotulo={nomeProduto(p)} onChange={(v) => setCarrinho((c) => ({ ...c, [p.sku]: Math.max(0, Math.trunc(v || 0)) }))} />
              </li>) })}
            {visiveis.length > 60 && <li className="px-1 text-xs text-tinta-3">{t('Mostrando 60 de {n}. Use a busca para encontrar outros.', { n: visiveis.length })}</li>}
          </ul>
          <label className="block">
            <span className="rotulo">{t('Motivo da inclusão (obrigatório)')}</span>
            <textarea className="mt-1 w-full" rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={t('Ex.: pedido de um cliente novo para o Natal')} />
          </label>
          {erro ? <Erro erro={erro} /> : null}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-linha bg-fundo/60 px-5 py-3">
          <div className="text-sm text-tinta-2">{escolhidos.length ? <><b className="text-tinta">{tp(escolhidos.length, '{n} item', '{n} itens')}</b> · {tp(escolhidos.reduce((s, e) => s + e.caixas, 0), '{n} caixa', '{n} caixas')} · <b className="tabular-nums text-tinta">{fmtEur(total)}</b></> : t('Escolha os produtos e as caixas.')}</div>
          <div className="flex gap-2">
            <button className="btn-secundario" onClick={aoFechar} disabled={enviando}>{t('Cancelar')}</button>
            <button className="btn-primario" disabled={!podeEnviar} onClick={enviar} title={escolhidos.length && motivo.trim().length < 5 ? t('Informe o motivo da inclusão.') : ''}>{enviando ? t('Enviando…') : t('Enviar solicitação')}</button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  )
}
