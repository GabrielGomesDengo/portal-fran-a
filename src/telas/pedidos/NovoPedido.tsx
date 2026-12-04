import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, FilePen, Minus, PlaneTakeoff, Plus, Save, Ship, Sparkles, Trash2 } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { carregarParametros, type Parametros } from '../../dados/parametros'
import { listarProdutos } from '../../dados/produtos'
import { carregarTabelaContract } from '../../dados/contractDate'
import { carregarPedido, criarPedido, descartarRascunho, listarRascunhos, salvarRascunho, type DadosPedido } from '../../dados/pedidos'
import { Aviso } from '../../components/ui'
import { emCaixasFechadas, qtdDeCaixas } from '../../dominio/caixas'
import { listarCampanhas } from '../../dados/campanhas'
import { campanhasAbertas, liberacaoSazonal, type Campanha, type Sazonalidade } from '../../dominio/campanhas'
import { SeloSazonal, nomeSazonalidade, rotuloCampanha } from '../../components/Sazonal'
import { regrasDoModal, type Modal } from '../../dominio/modal'
import { dataChegadaFR } from '../../dominio/contractDate'
import { diaDaSemana, diasEntre, somarDias } from '../../dominio/calendario'
import { fmtData, fmtDataHora, fmtEur, fmtNum, hoje } from '../../lib/formatos'
import { Carregando, Erro } from '../../components/Carregando'
import type { Pedido, PedidoItem, Produto } from '../../tipos/dominio'
import { t, tp, nomeProduto } from '../../i18n/idioma'

type Passo = 'envio' | 'catalogo' | 'revisao'
type Ordem = 'relevancia' | 'preco_desc' | 'preco_asc' | 'total_desc' | 'nome'

/** Unidades (ou kg) por caixa. Pedido da França é sempre em caixas fechadas. */
const porCaixa = (p: Produto) => (p.multiplo_caixa && p.multiplo_caixa > 0 ? p.multiplo_caixa : 0)
/** Sem múltiplo cadastrado não dá para pedir em caixa fechada: o item fica bloqueado até o cadastro ser corrigido. */
const semMultiplo = (p: Produto) => porCaixa(p) === 0
const um = (p: Produto) => (p.unidade.toLowerCase() === 'kg' ? 'kg' : t('UNID'))

/** Retrato do que está na tela, para saber se há alterações ainda não salvas. */
const assinar = (modal: Modal, data: string, just: string, po: string, obs: string, cart: Record<string, number>) =>
  JSON.stringify([modal, data, just.trim(), po.trim(), obs.trim(), Object.entries(cart).filter(([, c]) => c > 0).sort()])
const VAZIO = assinar('aereo', '', '', '', '', {})

/**
 * Novo pedido ou rascunho (?rascunho=id). Trocar de rascunho pela URL recria o editor;
 * quando o próprio editor grava o id na URL ao salvar pela primeira vez, ele continua montado.
 */
export function NovoPedido() {
  const [sp, setSp] = useSearchParams()
  const id = sp.get('rascunho')
  const proprios = useRef(new Set<string>())
  const [chave, setChave] = useState(() => id ?? 'novo')
  const anterior = useRef(id)
  useEffect(() => {
    if (id === anterior.current) return
    anterior.current = id
    if (!(id && proprios.current.has(id))) setChave(`${id ?? 'novo'}-${Date.now()}`)
  }, [id])
  return <EditorPedido key={chave} idInicial={id} aoCriarRascunho={(novo) => { proprios.current.add(novo); setSp({ rascunho: novo }, { replace: true }) }} />
}

function EditorPedido({ idInicial, aoCriarRascunho }: { idInicial: string | null; aoCriarRascunho: (id: string) => void }) {
  const { user } = useAuth()
  const nav = useNavigate()
  const [params, setParams] = useState<Parametros | null>(null)
  const [produtos, setProdutos] = useState<Produto[] | null>(null)
  const [contractVersao, setContractVersao] = useState(1)
  const [erro, setErro] = useState<unknown>(null)

  const [passo, setPasso] = useState<Passo>('envio')
  const [modal, setModal] = useState<Modal>('aereo')
  const [dataEmbarque, setDataEmbarque] = useState('')
  const [justificativa, setJustificativa] = useState('')
  const [poFranca, setPoFranca] = useState('')
  const [obs, setObs] = useState('')
  const [carrinho, setCarrinho] = useState<Record<string, number>>({}) // sku → caixas
  const [busca, setBusca] = useState('')
  const [familia, setFamilia] = useState('')
  const [ordem, setOrdem] = useState<Ordem>('relevancia')
  const [soCarrinho, setSoCarrinho] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [campanhas, setCampanhas] = useState<Campanha[]>([])
  // Rascunho
  const [rascunhoId, setRascunhoId] = useState<string | null>(idInicial)
  const [salvoEm, setSalvoEm] = useState<string | null>(null)
  const [assinaturaSalva, setAssinaturaSalva] = useState(VAZIO)
  const [salvando, setSalvando] = useState(false)
  const [acabouDeSalvar, setAcabouDeSalvar] = useState(false)
  const [outrosRascunhos, setOutrosRascunhos] = useState<Pedido[]>([])
  const [revisarData, setRevisarData] = useState(false)
  const [retirados, setRetirados] = useState<string[]>([])
  const [saida, setSaida] = useState<string | null>(null)   // destino pendente quando há alterações não salvas
  const liberado = useRef(false)

  useEffect(() => {
    Promise.all([carregarParametros(), listarProdutos(true), carregarTabelaContract(), listarCampanhas(),
      idInicial ? carregarPedido(idInicial) : Promise.resolve(null), idInicial ? Promise.resolve([]) : listarRascunhos().catch(() => [] as Pedido[])])
      .then(([p, pr, c, camp, rasc, outros]) => {
        if (rasc && rasc.pedido.status !== 'rascunho') { nav(`/pedidos/${rasc.pedido.id}`, { replace: true }); return }
        setParams(p); setProdutos(pr); setContractVersao(c.versao); setCampanhas(camp); setOutrosRascunhos(outros)
        if (rasc) abrirRascunho(rasc.pedido, rasc.itens, p, pr)
      })
      .catch(setErro)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  /** Preenche a tela com o rascunho salvo e abre na etapa que faz sentido. */
  function abrirRascunho(r: Pedido, its: PedidoItem[], p: Parametros, pr: Produto[]) {
    const m: Modal = r.modal ?? 'aereo'
    const cart: Record<string, number> = {}; const fora: string[] = []
    for (const i of its) {
      const prd = pr.find((x) => x.sku === i.sku)
      if (!prd) { fora.push(i.sku); continue }   // produto inativado depois que o rascunho foi salvo
      cart[i.sku] = Number(i.caixas_solicitadas) || (porCaixa(prd) ? Math.round(Number(i.qtd_solicitada) / porCaixa(prd)) : 0)
    }
    const just = r.justificativa_prazo ?? ''
    setModal(m); setDataEmbarque(r.data_embarque); setJustificativa(just); setPoFranca(r.po_franca ?? ''); setObs(r.observacao ?? ''); setCarrinho(cart)
    setSalvoEm(r.atualizado_em); setAssinaturaSalva(fora.length ? '' : assinar(m, r.data_embarque, just, r.po_franca ?? '', r.observacao ?? '', cart)); setRetirados(fora)
    const rg = regrasDoModal(p, m); const hj = hoje()
    const dataOk = r.data_embarque > hj && (r.data_embarque >= somarDias(hj, rg.antecedenciaPedidoDias) || just.trim().length >= 5)
    setRevisarData(!dataOk)
    setPasso(!dataOk ? 'envio' : Object.keys(cart).length ? 'revisao' : 'catalogo')
  }
  useEffect(() => { window.scrollTo({ top: 0 }) }, [passo])

  const regras = params ? regrasDoModal(params, modal) : null
  const hojeL = hoje()
  const minimoRecomendado = regras ? somarDias(hojeL, regras.antecedenciaPedidoDias) : hojeL
  const antecedencia = dataEmbarque ? diasEntre(hojeL, dataEmbarque) : null
  const foraPrazo = !!dataEmbarque && dataEmbarque < minimoRecomendado
  const chegada = dataEmbarque && regras ? dataChegadaFR(dataEmbarque, regras.transitDias) : ''
  const dataValida = !!dataEmbarque && dataEmbarque > hojeL && (!foraPrazo || justificativa.trim().length >= 5)

  const prod = (sku: string) => produtos?.find((p) => p.sku === sku)
  // Itens sazonais: sem campanha aberta ficam fora do catálogo; com campanha aberta mas embarque fora da janela, aparecem bloqueados.
  const abertas = useMemo(() => campanhasAbertas(campanhas, hojeL), [campanhas, hojeL])
  const liberacao = (p: Produto) => liberacaoSazonal(p.sazonalidade, campanhas, hojeL, dataEmbarque || null)
  const catalogo = useMemo(() => (produtos ?? []).filter((p) => { const l = liberacao(p); return !l || l.liberado || l.motivo === 'fora_embarque' }),
    [produtos, campanhas, dataEmbarque]) // eslint-disable-line react-hooks/exhaustive-deps
  const familias = useMemo(() => {
    const m = new Map<string, number>()
    for (const p of catalogo) { const f = p.familia?.trim() || 'Outros'; m.set(f, (m.get(f) ?? 0) + 1) }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [catalogo])
  const sazonaisNoCatalogo = (s: Sazonalidade) => catalogo.filter((p) => p.sazonalidade === s).length

  const linhaTotal = (p: Produto, cx: number) => cx * porCaixa(p) * (p.preco_interco_eur ?? 0)
  const visiveis = useMemo(() => {
    const t = busca.trim().toLowerCase()
    const lista = catalogo.filter((p) => {
      if (soCarrinho && !carrinho[p.sku]) return false
      if (familia.startsWith('saz:')) { if (p.sazonalidade !== familia.slice(4)) return false }
      else if (familia && (p.familia?.trim() || 'Outros') !== familia) return false
      return !t || p.sku.includes(t) || p.descricao_br.toLowerCase().includes(t) || (p.descricao_fr ?? '').toLowerCase().includes(t) || (p.descricao_en ?? '').toLowerCase().includes(t)
    })
    const preco = (p: Produto) => p.preco_interco_eur ?? 0
    const cmp: Record<Ordem, (a: Produto, b: Produto) => number> = {
      relevancia: (a, b) => (b.qtd_10_meses ?? 0) * preco(b) - (a.qtd_10_meses ?? 0) * preco(a),
      preco_desc: (a, b) => preco(b) - preco(a),
      preco_asc: (a, b) => preco(a) - preco(b),
      total_desc: (a, b) => linhaTotal(b, carrinho[b.sku] ?? 0) - linhaTotal(a, carrinho[a.sku] ?? 0) || preco(b) - preco(a),
      nome: (a, b) => a.descricao_br.localeCompare(b.descricao_br),
    }
    return lista.sort(cmp[ordem])
  }, [catalogo, busca, familia, ordem, soCarrinho, carrinho]) // eslint-disable-line react-hooks/exhaustive-deps

  const itens = useMemo(() => Object.entries(carrinho).filter(([, cx]) => cx > 0).map(([sku, caixas]) => {
    const p = prod(sku)!; const qtd = qtdDeCaixas(caixas, porCaixa(p))
    const l = liberacao(p)
    return { sku, caixas, qtd, preco_eur: p.preco_interco_eur, total: qtd * (p.preco_interco_eur ?? 0), produto: p, bloqueado: !!l && !l.liberado }
  }).sort((a, b) => b.total - a.total), [carrinho, produtos, campanhas, dataEmbarque]) // eslint-disable-line react-hooks/exhaustive-deps
  const quebrados = itens.filter((i) => semMultiplo(i.produto) || !emCaixasFechadas(i.qtd, porCaixa(i.produto)))
  const bloqueados = itens.filter((i) => i.bloqueado || quebrados.includes(i))
  const total = itens.reduce((s, i) => s + i.total, 0)
  const totalCaixas = itens.reduce((s, i) => s + i.caixas, 0)
  const totalUn = itens.filter((i) => i.produto.unidade.toLowerCase() !== 'kg').reduce((s, i) => s + i.qtd, 0)
  const totalKg = itens.filter((i) => i.produto.unidade.toLowerCase() === 'kg').reduce((s, i) => s + i.qtd, 0)
  const rotuloTotais = [totalUn ? `${fmtNum(totalUn)} ${t('UNID')}` : '', totalKg ? `${fmtNum(totalKg, 3)} kg` : ''].filter(Boolean).join(' + ')

  const setCx = (sku: string, cx: number) => setCarrinho((c) => ({ ...c, [sku]: Math.max(0, Math.trunc(cx || 0)) }))

  // ---------- Rascunho: salvar, enviar depois, descartar ----------
  const assinatura = assinar(modal, dataEmbarque, justificativa, poFranca, obs, carrinho)
  const sujo = assinatura !== assinaturaSalva
  const temRascunho = itens.length > 0 || !!rascunhoId
  const podeSalvar = !!dataEmbarque && temRascunho && sujo && !salvando && !enviando
  const protegido = sujo && temRascunho && !enviando
  const protegidoRef = useRef(protegido); protegidoRef.current = protegido && !liberado.current

  // Sair com alterações não salvas: o navegador pergunta ao fechar/recarregar; links do portal abrem a nossa pergunta.
  useEffect(() => {
    const antes = (e: BeforeUnloadEvent) => { if (protegidoRef.current) { e.preventDefault(); e.returnValue = '' } }
    const clique = (e: MouseEvent) => {
      if (!protegidoRef.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a || a.target === '_blank' || a.hasAttribute('download') || a.origin !== window.location.origin) return
      const destino = a.pathname + a.search
      if (destino === window.location.pathname + window.location.search) return
      e.preventDefault(); e.stopPropagation(); setSaida(destino)
    }
    window.addEventListener('beforeunload', antes); document.addEventListener('click', clique, true)
    return () => { window.removeEventListener('beforeunload', antes); document.removeEventListener('click', clique, true) }
  }, [])

  const dadosPedido = (): DadosPedido => ({
    dataEmbarque, transitDias: regras!.transitDias, contractVersao,
    poFranca: poFranca.trim() || null, observacao: obs.trim() || null,
    itens: itens.map((i) => ({ sku: i.sku, qtd: i.qtd, caixas: i.caixas, preco_eur: i.preco_eur })),
    modal, antecedenciaDias: antecedencia ?? 0, foraPrazo, justificativaPrazo: foraPrazo ? justificativa.trim() || null : null,
  })
  const marcarSalvo = (id: string, quando: string, sig: string) => {
    if (!rascunhoId) { setRascunhoId(id); aoCriarRascunho(id) }
    setSalvoEm(quando); setAssinaturaSalva(sig); setRetirados([])
  }

  async function salvar(): Promise<boolean> {
    if (!user || !regras || !podeSalvar) return false
    setSalvando(true); setErro(null)
    const sig = assinatura
    try {
      const p = await salvarRascunho({ ...dadosPedido(), userId: user.id, id: rascunhoId })
      marcarSalvo(p.id, p.atualizado_em, sig); setAcabouDeSalvar(true)
      return true
    } catch (e) { setErro(e); return false } finally { setSalvando(false) }
  }

  async function enviar() {
    if (!user || !regras) return
    setEnviando(true); setErro(null)
    const sig = assinatura
    try {
      const pedido = await criarPedido({ ...dadosPedido(), userId: user.id, id: rascunhoId, aoSalvar: (id) => marcarSalvo(id, new Date().toISOString(), sig) })
      liberado.current = true
      nav(`/pedidos/${pedido.id}?novo=1`)
    } catch (e) { setErro(e); setEnviando(false) }
  }

  async function descartar() {
    if (!window.confirm(rascunhoId ? t('Descartar este rascunho? Os produtos escolhidos serão apagados e não dá para desfazer.') : t('Descartar este pedido? Os produtos escolhidos serão apagados.'))) return
    try {
      if (rascunhoId) await descartarRascunho(rascunhoId)
      liberado.current = true; protegidoRef.current = false
      nav('/')
    } catch (e) { setErro(e) }
  }

  function sair(destino: string) { liberado.current = true; protegidoRef.current = false; setSaida(null); nav(destino) }

  const janela = (c: Campanha) => c.embarque_de && c.embarque_ate ? t('embarques de {de} a {ate}', { de: fmtData(c.embarque_de), ate: fmtData(c.embarque_ate) })
    : c.embarque_ate ? t('embarques até {ate}', { ate: fmtData(c.embarque_ate) }) : c.embarque_de ? t('embarques a partir de {de}', { de: fmtData(c.embarque_de) }) : t('qualquer data de embarque')

  if (erro && !params) return <Erro erro={erro} />
  if (!params || !produtos || !regras) return <Carregando />

  return (
    <div className="space-y-5 pb-24 lg:pb-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="w-full min-w-0 sm:w-auto sm:flex-1"><Etapas passo={passo} irPara={(p) => { if (p === 'envio' || dataValida) setPasso(p) }} podeAvancar={dataValida} temItens={itens.length > 0} /></div>
        {temRascunho && (
          <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
            <EstadoRascunho salvando={salvando} sujo={sujo} rascunho={!!rascunhoId} salvoEm={salvoEm} />
            <button type="button" className="btn-secundario shrink-0 whitespace-nowrap !py-1.5 text-sm" disabled={!podeSalvar} onClick={salvar}><Save size={15} aria-hidden /> {t('Salvar rascunho')}</button>
            <button type="button" className="btn-fantasma !p-2 text-tinta-3 hover:!text-erro" onClick={descartar} title={rascunhoId ? t('Descartar rascunho') : t('Descartar pedido')} aria-label={rascunhoId ? t('Descartar rascunho') : t('Descartar pedido')}><Trash2 size={16} aria-hidden /></button>
          </div>
        )}
      </div>
      {retirados.length > 0 && <Aviso tom="atencao" titulo={tp(retirados.length, '{n} produto do rascunho não está mais disponível', '{n} produtos do rascunho não estão mais disponíveis')}>{t('Eles foram retirados do pedido: {skus}. Salve o rascunho para confirmar.', { skus: retirados.join(', ') })}</Aviso>}
      {erro && passo !== 'revisao' && !saida ? <Erro erro={erro} /> : null}

      {passo === 'envio' && (
        <section className="mx-auto max-w-3xl space-y-6 surgir">
          <header>
            <h1 className="text-2xl font-semibold">{t('Como e quando vamos enviar?')}</h1>
            <p className="mt-1 text-sm text-tinta-2">{t('Escolha o modal e a data de embarque na fábrica. Com isso calculamos a chegada na França e as validades.')}</p>
          </header>
          {revisarData && !dataValida && <Aviso tom="atencao" titulo={t('Revise a data de embarque deste rascunho')}>{dataEmbarque <= hojeL ? t('A data salva já passou. Escolha uma nova data para continuar.') : t('Com a data salva, o pedido agora fica fora do prazo recomendado. Escolha outra data ou informe o motivo.')}</Aviso>}
          {!rascunhoId && outrosRascunhos.length > 0 && (
            <Aviso tom="info" icone={FilePen} titulo={tp(outrosRascunhos.length, 'Você tem {n} rascunho salvo', 'Você tem {n} rascunhos salvos')}>
              <ul className="mt-1 space-y-1">
                {outrosRascunhos.slice(0, 3).map((r) => (
                  <li key={r.id}><Link to={`/pedidos/novo?rascunho=${r.id}`} className="font-medium underline underline-offset-2 hover:text-tinta">{t('Continuar o rascunho com embarque em {d}', { d: fmtData(r.data_embarque) })}</Link> <span className="text-tinta-3">· {t('salvo em {d}', { d: fmtDataHora(r.atualizado_em) })}</span></li>
                ))}
              </ul>
            </Aviso>
          )}

          <fieldset>
            <legend className="rotulo mb-2">{t('Modal de envio')}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {(['aereo', 'maritimo'] as Modal[]).map((m) => { const r = regrasDoModal(params, m); const ativo = modal === m; return (
                <button key={m} type="button" onClick={() => setModal(m)} aria-pressed={ativo}
                  className={`rounded-xl border-2 p-4 text-left transition ${ativo ? 'border-marca bg-marca/10 shadow-sm' : 'border-linha bg-cartao hover:border-marca/50'}`}>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-lg font-semibold">{m === 'aereo' ? <PlaneTakeoff size={20} aria-hidden /> : <Ship size={20} aria-hidden />}{m === 'aereo' ? t('Aéreo') : t('Marítimo')}</span>
                    <span className={`grid h-5 w-5 place-items-center rounded-full border-2 ${ativo ? 'border-tinta bg-tinta' : 'border-linha'}`}>{ativo && <span className="h-2 w-2 rounded-full bg-marca" />}</span>
                  </div>
                  <ul className="mt-2 space-y-0.5 text-sm text-tinta-2">
                    <li>{t('Chegada')} <b>{m === 'aereo' ? t('{n} dias', { n: r.transitDias }) : t('{n} semanas', { n: Math.round(r.transitDias / 7) })}</b> {t('após o embarque')}</li>
                    <li>{t('Pedir com')} <b>{t('{n} dias', { n: r.antecedenciaPedidoDias })}</b> {t('de antecedência')}</li>
                    <li>{t('Pallet')} {r.dimensoesPallet.toLowerCase()} m{r.taraMasterBoxKg === 0 ? ` · ${t('sem master box')}` : ''}</li>
                  </ul>
                </button>) })}
            </div>
          </fieldset>

          <div className="cartao space-y-4">
            <label className="block">
              <span className="rotulo">{t('Data de embarque na fábrica')}</span>
              <input type="date" className="mt-1 w-full sm:w-64" min={somarDias(hojeL, 1)} value={dataEmbarque} onChange={(e) => setDataEmbarque(e.target.value)} />
              <span className="mt-1 block text-xs text-tinta-3">{t('Recomendado a partir de')} <b>{fmtData(minimoRecomendado)}</b>{regras.embarqueSegunda ? `, ${t('sempre numa segunda-feira')}` : ''}.</span>
            </label>

            {dataEmbarque && dataEmbarque <= hojeL && <p className="text-sm text-erro">{t('Escolha uma data futura.')}</p>}
            {dataEmbarque && dataEmbarque > hojeL && (
              <div className="grid gap-3 sm:grid-cols-3">
                <Info rotulo={t('Embarque')} valor={fmtData(dataEmbarque)} />
                <Info rotulo={t('Chegada prevista na França')} valor={fmtData(chegada)} />
                <Info rotulo={t('Antecedência')} valor={t('{n} dias', { n: antecedencia ?? 0 })} alerta={foraPrazo} />
              </div>
            )}
            {regras.embarqueSegunda && dataEmbarque && dataEmbarque > hojeL && diaDaSemana(dataEmbarque) !== 1 && (
              <p className="rounded-md bg-alerta/10 p-3 text-sm text-alerta">{t('Essa data não é segunda-feira. O aéreo sai às segundas; o Supply pode ajustar a data.')}</p>
            )}
            {foraPrazo && dataEmbarque > hojeL && (
              <div className="space-y-2 rounded-lg border border-alerta/40 bg-alerta/10 p-3">
                <p className="text-sm"><b>{t('Pedido fora do prazo.')}</b> {t('O {modal} pede {min} dias de antecedência e este tem {n}. Você pode seguir: o pedido vai para aprovação do Supply e ficará sinalizado como colocado com atraso no acompanhamento.', { modal: t(regras.rotulo).toLowerCase(), min: regras.antecedenciaPedidoDias, n: antecedencia ?? 0 })}</p>
                <label className="block"><span className="rotulo">{t('Por que precisa dessa data? (obrigatório)')}</span>
                  <textarea className="mt-1 w-full" rows={2} value={justificativa} onChange={(e) => setJustificativa(e.target.value)} placeholder={t('Ex.: reposição urgente para o Natal')} /></label>
              </div>
            )}
            <label className="block"><span className="rotulo">{t('Nº do seu pedido (PO) · opcional')}</span><input className="mt-1 w-full sm:w-80" value={poFranca} onChange={(e) => setPoFranca(e.target.value)} placeholder="Ship.2026xx-PA00xxx" /></label>
          </div>

          {abertas.length > 0 && (
            <div className="cartao space-y-2 border-marca/60">
              <p className="rotulo">{t('Campanhas abertas')}</p>
              {abertas.map((c) => (
                <p key={c.id} className="flex flex-wrap items-center gap-2 text-sm">
                  <SeloSazonal s={c.sazonalidade} />
                  <span><b>{rotuloCampanha(c)}</b>: {t('pedidos até {ate}', { ate: fmtData(c.pedidos_ate) })} · {janela(c)}.</span>
                  {dataEmbarque && (liberacaoSazonal(c.sazonalidade, [c], hojeL, dataEmbarque)?.liberado
                    ? <span className="inline-flex items-center gap-1 text-ok"><Check size={14} aria-hidden /> {t('esta data inclui os itens de {s}', { s: nomeSazonalidade(c.sazonalidade) })}</span>
                    : <span className="text-alerta">{t('com esta data, os itens de {s} ficam bloqueados', { s: nomeSazonalidade(c.sazonalidade) })}</span>)}
                </p>
              ))}
            </div>
          )}

          <div className="flex justify-end">
            <button className="btn-primario px-6 py-3 text-base" disabled={!dataValida} onClick={() => setPasso('catalogo')}>{t('Escolher produtos')} <ArrowRight size={16} aria-hidden /></button>
          </div>
        </section>
      )}

      {passo === 'catalogo' && (
        <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
          <section className="min-w-0">
            {/* Cabeçalho fixo: busca, categorias, ordenação e títulos das colunas */}
            <div className="sticky z-10 -mx-4 border-b border-linha bg-fundo/95 px-4 pb-2 pt-3 backdrop-blur" style={{ top: 'var(--altura-cabecalho, 64px)' }}>
              <div className="flex flex-wrap items-center gap-2">
                <input className="min-w-48 grow" type="search" placeholder={t('Buscar produto ou SKU')} value={busca} onChange={(e) => setBusca(e.target.value)} aria-label={t('Buscar produto ou SKU')} />
                <select value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)} aria-label={t('Ordenar')}>
                  <option value="relevancia">{t('Mais pedidos')}</option>
                  <option value="preco_desc">{t('Preço: maior → menor')}</option>
                  <option value="preco_asc">{t('Preço: menor → maior')}</option>
                  <option value="total_desc">{t('Total da linha: maior → menor')}</option>
                  <option value="nome">{t('Nome A–Z')}</option>
                </select>
                <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={soCarrinho} onChange={(e) => setSoCarrinho(e.target.checked)} /> {t('Só no carrinho')}</label>
              </div>
              <div className="rolagem-fina mt-2 flex gap-1.5 overflow-x-auto pb-1">
                <Chip ativo={!familia} onClick={() => setFamilia('')}>{t('Todas')} ({catalogo.length})</Chip>
                {abertas.filter((c, i, a) => a.findIndex((x) => x.sazonalidade === c.sazonalidade) === i && sazonaisNoCatalogo(c.sazonalidade) > 0).map((c) => (
                  <Chip key={c.id} ativo={familia === `saz:${c.sazonalidade}`} onClick={() => setFamilia(familia === `saz:${c.sazonalidade}` ? '' : `saz:${c.sazonalidade}`)}>
                    <Sparkles size={12} className="mr-1 inline" aria-hidden />{nomeSazonalidade(c.sazonalidade)} ({sazonaisNoCatalogo(c.sazonalidade)})
                  </Chip>
                ))}
                {familias.map(([f, n]) => <Chip key={f} ativo={familia === f} onClick={() => setFamilia(familia === f ? '' : f)}>{f.toLowerCase()} ({n})</Chip>)}
              </div>
              <div className="mt-2 hidden grid-cols-[1fr_90px_200px_110px] gap-3 px-3 text-xs font-medium text-tinta-3 md:grid">
                <span>{t('Produto')}</span><span className="text-right">{t('Preço un.')}</span><span className="text-center">{t('Caixas fechadas')}</span><span className="text-right">{t('Total')}</span>
              </div>
            </div>

            {abertas.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 rounded-xl bg-tinta/[0.04] px-3 py-2 text-sm">
                {abertas.map((c) => <span key={c.id} className="flex items-center gap-1.5"><SeloSazonal s={c.sazonalidade} /> <b>{rotuloCampanha(c)}</b> · {t('pedidos até {ate}', { ate: fmtData(c.pedidos_ate) })} · {janela(c)}</span>)}
              </div>
            )}
            <ul className="mt-2 space-y-1.5">
              {visiveis.length === 0 && <li className="cartao text-center text-sm text-tinta-3">{t('Nenhum produto encontrado com esses filtros.')}</li>}
              {visiveis.map((p) => { const cx = carrinho[p.sku] ?? 0; const no = cx > 0; const l = liberacao(p); const bloq = (!!l && !l.liberado) || semMultiplo(p); return (
                <li key={p.sku} className={`grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2.5 transition md:grid-cols-[1fr_90px_250px_110px] ${bloq ? 'border-linha bg-fundo opacity-75' : no ? 'border-marca bg-marca-suave/70' : 'border-linha bg-cartao hover:border-linha-forte'}`}>
                  <div className="min-w-0">
                    <div className="font-medium leading-tight">{p.sazonalidade && <SeloSazonal s={p.sazonalidade} className="mr-1.5 align-middle" />}{nomeProduto(p)}</div>
                    {semMultiplo(p) && <div className="mt-0.5 text-xs text-alerta">{t('Sem múltiplo de caixa cadastrado: fale com o Supply para liberar este item.')}</div>}
                    {bloq && l && !l.liberado && l.motivo === 'fora_embarque' && <div className="mt-0.5 text-xs text-alerta">{t('Só para {janela}. Altere a data de embarque para pedir.', { janela: janela(l.campanhas[0]) })}</div>}
                    <div className="mt-0.5 text-xs text-tinta-3">
                      <span className="font-mono">{p.sku}</span> · {semMultiplo(p) ? t('sem múltiplo de caixa') : <>{t('caixa com')} {fmtNum(porCaixa(p))} {um(p)}</>}{p.shelf_life_dias ? ` · ${t('validade {n} dias', { n: p.shelf_life_dias })}` : ''}
                    </div>
                  </div>
                  <div className="text-right text-sm md:order-none">{fmtEur(p.preco_interco_eur)}<span className="text-xs text-tinta-3">/{um(p)}</span></div>
                  <Stepper caixas={cx} porCaixa={porCaixa(p)} um={um(p)} onChange={(v) => setCx(p.sku, v)} rotulo={nomeProduto(p)} bloqueado={bloq} />
                  <div className={`text-right font-semibold tabular-nums ${no ? '' : 'text-tinta-3'}`}>{no ? fmtEur(linhaTotal(p, cx)) : '—'}</div>
                </li>) })}
            </ul>
          </section>

          <aside className="hidden lg:block">
            <div className="sticky space-y-3" style={{ top: 'calc(var(--altura-cabecalho, 64px) + 12px)' }}>
              <ResumoEnvio regrasRotulo={regras.rotulo} embarque={dataEmbarque} chegada={chegada} foraPrazo={foraPrazo} onEditar={() => setPasso('envio')} />
              <div className="cartao space-y-3">
                <div className="flex items-baseline justify-between"><h2 className="font-semibold">{t('Seu carrinho')}</h2><span className="text-xs text-tinta-3">{tp(itens.length, '{n} item', '{n} itens')}</span></div>
                {itens.length === 0 ? <p className="text-sm text-tinta-3">{t('Use + nos produtos para adicionar caixas.')}</p> : (
                  <ul className="rolagem-fina max-h-72 space-y-1.5 overflow-y-auto pr-1 text-sm">
                    {itens.map((i) => <li key={i.sku} className="flex items-start justify-between gap-2"><span className="leading-tight">{nomeProduto(i.produto)}<span className="mt-0.5 block text-xs text-tinta-2"><b className="font-semibold text-tinta">{fmtNum(i.qtd, 3)} {um(i.produto)}</b> <span className="text-tinta-3">· {tp(i.caixas, '{n} caixa', '{n} caixas')}</span></span></span><span className="whitespace-nowrap tabular-nums">{fmtEur(i.total)}</span></li>)}
                  </ul>
                )}
                {itens.length > 0 && (
                  <dl className="space-y-1.5 rounded-xl bg-tinta/[0.04] p-3 text-sm">
                    <div className="flex items-baseline justify-between gap-3"><dt className="text-tinta-2">{t('Total em unidades')}</dt><dd className="whitespace-nowrap text-base font-semibold tabular-nums">{rotuloTotais}</dd></div>
                    <div className="flex items-baseline justify-between gap-3"><dt className="text-tinta-2">{t('Caixas')}</dt><dd className="font-semibold tabular-nums">{fmtNum(totalCaixas)}</dd></div>
                  </dl>
                )}
                <div className="flex items-baseline justify-between border-t border-linha pt-2"><span className="text-sm">{t('Total estimado')}</span><span className="text-xl font-semibold tabular-nums">{fmtEur(total)}</span></div>
                <button className="btn-primario w-full py-3" disabled={itens.length === 0} onClick={() => setPasso('revisao')}>{t('Revisar pedido')} <ArrowRight size={16} aria-hidden /></button>
                {temRascunho && <button className="btn-secundario w-full" disabled={!podeSalvar} onClick={salvar}><Save size={15} aria-hidden /> {sujo || !rascunhoId ? t('Salvar rascunho') : t('Rascunho salvo')}</button>}
              </div>
            </div>
          </aside>

          {/* Barra inferior no celular/tablet */}
          <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-linha bg-cartao px-4 py-3 shadow-lg lg:hidden">
            <div className="min-w-0"><div className="truncate text-xs text-tinta-2">{itens.length ? <><b className="font-semibold text-tinta">{rotuloTotais}</b> · {tp(totalCaixas, '{n} caixa', '{n} caixas')}</> : tp(0, '{n} item', '{n} itens')}</div><div className="text-lg font-semibold tabular-nums">{fmtEur(total)}</div></div>
            <div className="flex shrink-0 gap-2">
              {temRascunho && <button className="btn-secundario px-3 py-3" disabled={!podeSalvar} onClick={salvar} aria-label={t('Salvar rascunho')} title={t('Salvar rascunho')}><Save size={18} aria-hidden /></button>}
              <button className="btn-primario px-5 py-3" disabled={itens.length === 0} onClick={() => setPasso('revisao')}>{t('Revisar pedido')} <ArrowRight size={16} aria-hidden /></button>
            </div>
          </div>
        </div>
      )}

      {passo === 'revisao' && (
        <section className="mx-auto max-w-4xl space-y-4 surgir">
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div><h1 className="text-2xl font-semibold">{t('Revise o seu pedido')}</h1><p className="text-sm text-tinta-2">{t('Ajuste quantidades, remova itens ou volte ao catálogo para incluir mais produtos.')}</p></div>
            <button className="btn-secundario" onClick={() => setPasso('catalogo')}><Plus size={16} aria-hidden /> {t('Adicionar mais produtos')}</button>
          </header>
          <ResumoEnvio regrasRotulo={regras.rotulo} embarque={dataEmbarque} chegada={chegada} foraPrazo={foraPrazo} onEditar={() => setPasso('envio')} horizontal />
          <div className="cartao overflow-x-auto p-0">
            <table className="grade">
              <thead><tr><th>{t('Produto')}</th><th className="num">{t('Preço un.')}</th><th className="text-center">{t('Caixas')}</th><th className="num">{t('Total em unidades')}</th><th className="num">{t('Total')}</th><th /></tr></thead>
              <tbody>
                {itens.map((i) => (
                  <tr key={i.sku}>
                    <td><div className="font-medium">{i.produto.sazonalidade && <SeloSazonal s={i.produto.sazonalidade} className="mr-1.5 align-middle" />}{nomeProduto(i.produto)}</div>{i.bloqueado && <div className="text-xs font-semibold text-erro">{t('Fora da campanha para esta data de embarque: remova o item ou altere o envio.')}</div>}<div className="text-xs text-tinta-3"><span className="font-mono">{i.sku}</span> · {t('caixa com')} {fmtNum(porCaixa(i.produto))} {um(i.produto)}</div></td>
                    <td className="text-right">{fmtEur(i.preco_eur)}</td>
                    <td><div className="flex justify-center"><Stepper caixas={i.caixas} porCaixa={porCaixa(i.produto)} um={um(i.produto)} onChange={(v) => setCx(i.sku, v)} rotulo={nomeProduto(i.produto)} compacto /></div></td>
                    <td className="num"><div className="text-base font-semibold text-tinta">{fmtNum(i.qtd, 3)} {um(i.produto)}</div><div className="text-xs text-tinta-3">{i.caixas} × {fmtNum(porCaixa(i.produto), 3)}</div></td>
                    <td className="text-right font-semibold tabular-nums">{fmtEur(i.total)}</td>
                    <td><button className="text-sm text-erro underline" onClick={() => setCx(i.sku, 0)}>{t('Remover')}</button></td>
                  </tr>
                ))}
                {itens.length === 0 && <tr><td colSpan={6} className="text-center text-sm text-tinta-3">{t('O carrinho está vazio.')} <button className="underline" onClick={() => setPasso('catalogo')}>{t('Voltar ao catálogo')}</button></td></tr>}
              </tbody>
              <tfoot><tr>
                <td className="border-t border-linha px-3 py-3 text-sm text-tinta-2">{tp(itens.length, '{n} item', '{n} itens')}</td><td className="border-t border-linha" />
                <td className="border-t border-linha px-3 py-3 text-center text-sm font-semibold">{tp(totalCaixas, '{n} caixa', '{n} caixas')}</td>
                <td className="num border-t border-linha px-3 py-3 text-base font-semibold">{rotuloTotais || '—'}</td>
                <td className="num border-t border-linha px-3 py-3 text-lg font-semibold">{fmtEur(total)}</td><td className="border-t border-linha" />
              </tr></tfoot>
            </table>
          </div>
          <label className="block"><span className="rotulo">{t('Observações para a Dengo Brasil')}</span><textarea className="mt-1 w-full" rows={3} value={obs} onChange={(e) => setObs(e.target.value)} /></label>
          <p className="text-xs text-tinta-3">{t('Valores aproximados pelo preço intercompany EXW. O valor final é o da invoice comercial.')}</p>
          {quebrados.length > 0 && <p className="rounded-xl bg-erro-suave px-4 py-3 text-sm text-erro">{t('Há itens fora de caixa fechada. Ajuste ou remova antes de enviar.')}</p>}
          {itens.some((i) => i.bloqueado) && <p className="rounded-xl bg-erro-suave px-4 py-3 text-sm text-erro">{tp(itens.filter((i) => i.bloqueado).length, '{n} item sazonal está fora da janela da campanha para esta data de embarque.', '{n} itens sazonais estão fora da janela da campanha para esta data de embarque.')}</p>}
          {erro && !saida ? <Erro erro={erro} /> : null}
          {acabouDeSalvar && !sujo && rascunhoId && (
            <Aviso tom="ok" icone={Check} titulo={t('Rascunho salvo')} acao={<Link to="/" className="btn-secundario !py-1.5 text-sm">{t('Ir para o início')}</Link>}>
              {t('Ele fica na sua tela inicial até você enviar. Nada vai para a Dengo Brasil antes disso.')}
            </Aviso>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button className="btn-secundario" onClick={() => setPasso('catalogo')}><ArrowLeft size={16} aria-hidden /> {t('Voltar ao catálogo')}</button>
            <div className="flex flex-wrap gap-2">
              <button className="btn-secundario px-5 py-3 text-base" disabled={!podeSalvar} onClick={salvar}><Save size={16} aria-hidden /> {salvando ? t('Salvando…') : sujo || !rascunhoId ? t('Salvar e enviar depois') : t('Rascunho salvo')}</button>
              <button className="btn-primario px-6 py-3 text-base" disabled={enviando || salvando || itens.length === 0 || bloqueados.length > 0} onClick={enviar}>{enviando ? t('Enviando…') : foraPrazo ? t('Enviar para aprovação') : t('Enviar pedido')}</button>
            </div>
          </div>
        </section>
      )}

      {saida && createPortal(
        <div className="fixed inset-0 z-50 grid place-items-center bg-tinta/40 p-4" role="dialog" aria-modal="true" aria-labelledby="titulo-saida" onClick={(e) => { if (e.target === e.currentTarget) setSaida(null) }}>
          <div className="cartao surgir w-full max-w-md space-y-4 shadow-xl">
            <div>
              <h2 id="titulo-saida" className="text-lg font-semibold">{t('Salvar o pedido antes de sair?')}</h2>
              <p className="mt-1 text-sm text-tinta-2">{t('Há alterações que ainda não foram salvas. Salve como rascunho para continuar depois de onde parou.')}</p>
            </div>
            {erro ? <Erro erro={erro} /> : null}
            <div className="flex flex-col gap-2">
              <button className="btn-primario w-full py-2.5" disabled={!podeSalvar} onClick={async () => { if (await salvar()) sair(saida) }}><Save size={16} aria-hidden /> {salvando ? t('Salvando…') : t('Salvar rascunho e sair')}</button>
              <div className="grid grid-cols-2 gap-2">
                <button className="btn-secundario" disabled={salvando} onClick={() => setSaida(null)} autoFocus>{t('Continuar editando')}</button>
                <button className="btn-secundario text-erro hover:!border-erro/60" disabled={salvando} onClick={() => sair(saida)}>{t('Sair sem salvar')}</button>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}

function EstadoRascunho({ salvando, sujo, rascunho, salvoEm }: { salvando: boolean; sujo: boolean; rascunho: boolean; salvoEm: string | null }) {
  const texto = salvando ? t('Salvando…')
    : sujo ? (rascunho ? t('Alterações não salvas') : t('Ainda não salvo'))
    : salvoEm ? (new Date(salvoEm).toDateString() === new Date().toDateString()
      ? t('Rascunho salvo às {h}', { h: new Date(salvoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) })
      : t('Rascunho salvo em {d}', { d: fmtDataHora(salvoEm) })) : ''
  return <span className={`min-w-0 flex-1 text-xs sm:flex-none ${sujo && !salvando && rascunho ? 'text-alerta' : 'text-tinta-3'}`} aria-live="polite">{!sujo && !salvando && salvoEm && <Check size={13} className="mr-1 inline text-ok" aria-hidden />}{texto}</span>
}

function Etapas({ passo, irPara, podeAvancar, temItens }: { passo: Passo; irPara: (p: Passo) => void; podeAvancar: boolean; temItens: boolean }) {
  const lista: { p: Passo; r: string; ok: boolean }[] = [{ p: 'envio', r: t('Envio e data'), ok: true }, { p: 'catalogo', r: t('Produtos'), ok: podeAvancar }, { p: 'revisao', r: t('Revisão e envio'), ok: podeAvancar && temItens }]
  const idx = lista.findIndex((x) => x.p === passo)
  return (
    <nav aria-label={t('Etapas do pedido')}><ol className="flex items-center gap-2 text-sm">
      {lista.map((x, i) => (
        <li key={x.p} className={`flex min-w-fit items-center gap-2 ${i < lista.length - 1 ? 'flex-1' : ''}`}>
          <button disabled={!x.ok} onClick={() => irPara(x.p)} aria-current={passo === x.p ? 'step' : undefined}
            className={`flex shrink-0 items-center gap-2 rounded-full py-1 pl-1 pr-3 transition disabled:cursor-not-allowed ${passo === x.p ? 'bg-tinta text-white' : i < idx ? 'text-tinta hover:bg-tinta/5' : 'text-tinta-3'}`}>
            <span className={`grid h-6 w-6 place-items-center rounded-full text-xs font-semibold ${passo === x.p ? 'bg-marca text-tinta' : i < idx ? 'bg-tinta text-white' : 'border-2 border-linha-forte'}`}>{i < idx ? <Check size={13} strokeWidth={3} aria-hidden /> : i + 1}</span>
            <span className={passo === x.p ? 'font-semibold' : 'hidden sm:inline'}>{x.r}</span>
          </button>
          {i < lista.length - 1 && <span className={`h-0.5 min-w-4 flex-1 rounded ${i < idx ? 'bg-tinta' : 'bg-linha-forte'}`} aria-hidden />}
        </li>))}
    </ol></nav>
  )
}

function Stepper({ caixas, porCaixa: pc, um, onChange, rotulo, bloqueado, compacto }: { caixas: number; porCaixa: number; um: string; onChange: (v: number) => void; rotulo: string; bloqueado?: boolean; compacto?: boolean }) {
  const unidades = qtdDeCaixas(caixas, pc)
  const [aviso, setAviso] = useState(false)
  const travado = useRef(false)
  const avisar = () => { setAviso(true); window.setTimeout(() => setAviso(false), 2500) }
  // Só caixas inteiras: vírgula/ponto não entram e os dígitos depois deles são ignorados (2,5 fica 2).
  function tecla(e: React.KeyboardEvent<HTMLInputElement>) {
    if (['-', '+', 'e', 'E'].includes(e.key)) { e.preventDefault(); return }
    if (e.key === ',' || e.key === '.') { e.preventDefault(); travado.current = true; avisar(); return }
    if (e.key === 'Backspace' || e.key === 'Delete') { travado.current = false; return }
    if (travado.current && /^\d$/.test(e.key)) e.preventDefault()
  }
  function digitar(v: string) {
    const [inteiro, resto] = v.split(/[.,]/)
    if (resto !== undefined) avisar()   // colou "2,5"
    onChange(parseInt(inteiro.replace(/\D/g, ''), 10) || 0)
  }
  return (
    <div className="relative flex items-center justify-start gap-2 md:justify-center">
      <div className={`flex items-center rounded-lg border bg-cartao ${aviso ? 'border-alerta' : 'border-linha-forte'}`}>
        <button type="button" className="grid h-9 w-9 place-items-center rounded-l-lg text-tinta hover:bg-tinta/5 disabled:opacity-30" disabled={caixas <= 0} onClick={() => onChange(caixas - 1)} aria-label={`${t('Remover uma caixa de')} ${rotulo}`}><Minus size={16} aria-hidden /></button>
        <input type="text" inputMode="numeric" autoComplete="off" className="h-9 w-14 rounded-none border-0 border-x border-linha p-0 text-center tabular-nums focus:ring-0" value={caixas || ''} placeholder="0"
          onKeyDown={tecla} onBlur={() => { travado.current = false }}
          onChange={(e) => digitar(e.target.value)} aria-label={`${t('Caixas de')} ${rotulo}`} disabled={bloqueado && caixas === 0} />
        <button type="button" className="grid h-9 w-9 place-items-center rounded-r-lg text-tinta hover:bg-tinta/5 disabled:opacity-30" disabled={bloqueado} onClick={() => onChange(caixas + 1)} aria-label={`${t('Adicionar uma caixa de')} ${rotulo}`}><Plus size={16} aria-hidden /></button>
      </div>
      {!compacto && (caixas > 0
        ? <span className="w-28 leading-tight" aria-live="polite"><span className="block whitespace-nowrap text-base font-semibold tabular-nums text-tinta">= {fmtNum(unidades, 3)} {um}</span><span className="block text-[11px] text-tinta-3">{caixas} × {fmtNum(pc, 3)} {um}</span></span>
        : <span className="w-28 text-[11px] leading-tight text-tinta-3">{pc > 0 ? <>1 {t('cx')} = {fmtNum(pc, 3)} {um}</> : null}</span>)}
      {aviso && <span role="status" className="surgir absolute -bottom-6 left-0 whitespace-nowrap rounded-md bg-alerta-suave px-2 py-0.5 text-[11px] font-medium text-alerta md:left-1/2 md:-translate-x-1/2">{t('Só caixas inteiras')}</span>}
    </div>
  )
}

function Chip({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} aria-pressed={ativo} className={`whitespace-nowrap rounded-full border px-3 py-1 text-xs capitalize transition ${ativo ? 'border-tinta bg-tinta text-white' : 'border-linha bg-cartao hover:border-tinta/40'}`}>{children}</button>
}

function Info({ rotulo, valor, alerta }: { rotulo: string; valor: string; alerta?: boolean }) {
  return <div className={`rounded-lg p-3 ${alerta ? 'bg-alerta/10' : 'bg-fundo'}`}><div className="rotulo">{rotulo}</div><div className={`text-lg font-semibold ${alerta ? 'text-alerta' : ''}`}>{valor}</div></div>
}

function ResumoEnvio({ regrasRotulo, embarque, chegada, foraPrazo, onEditar, horizontal }: { regrasRotulo: string; embarque: string; chegada: string; foraPrazo: boolean; onEditar: () => void; horizontal?: boolean }) {
  return (
    <div className={`cartao flex gap-3 text-sm ${horizontal ? 'flex-wrap items-center justify-between' : 'flex-col'}`}>
      <div className={`flex gap-4 ${horizontal ? 'flex-wrap' : 'flex-col gap-1'}`}>
        <span><span className="text-tinta-3">{t('Modal')}</span> <b>{t(regrasRotulo)}</b></span>
        <span><span className="text-tinta-3">{t('Embarque')}</span> <b>{fmtData(embarque)}</b></span>
        <span><span className="text-tinta-3">{t('Chegada FR')}</span> <b>{fmtData(chegada)}</b></span>
        {foraPrazo && <span className="pill self-start bg-alerta/15 text-alerta">{t('fora do prazo · requer aprovação')}</span>}
      </div>
      <button className="self-start text-xs underline" onClick={onEditar}>{t('Alterar envio')}</button>
    </div>
  )
}
