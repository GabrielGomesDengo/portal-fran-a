import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { listarProdutos, salvarProduto } from '../../dados/produtos'
import { Carregando, Erro } from '../../components/Carregando'
import { CabecalhoPagina, Selo } from '../../components/ui'
import { fmtNum } from '../../lib/formatos'
import type { Produto } from '../../tipos/dominio'
import { LISTA_SAZONALIDADES, SAZONALIDADES, type Sazonalidade } from '../../dominio/campanhas'

type Filtro = 'ativos' | 'todos' | 'divergentes' | 'sazonais' | 'pendentes'
const pendente = (p: Produto) => p.ativo && (!p.preco_interco_eur || !p.shelf_life_dias || !p.multiplo_caixa || !p.hs_code || !p.descricao_fr || !p.peso_bruto_caixa_kg || (p.unidade !== 'Kg' && !p.peso_liq_un_kg))
const diverge = (p: Produto) => !!p.shelf_life_dias_franca && !!p.shelf_life_dias && p.shelf_life_dias !== p.shelf_life_dias_franca

export function Produtos() {
  const [produtos, setProdutos] = useState<Produto[] | null>(null)
  const [erro, setErro] = useState<unknown>(null)
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('ativos')
  useEffect(() => { listarProdutos().then(setProdutos).catch(setErro) }, [])
  const aplica = (f: Filtro, p: Produto) => f === 'todos' || (f === 'ativos' ? p.ativo : f === 'divergentes' ? diverge(p) : f === 'sazonais' ? !!p.sazonalidade : pendente(p))
  const lista = useMemo(() => (produtos ?? []).filter((p) => {
    const b = busca.trim().toLowerCase()
    return aplica(filtro, p) && (!b || p.sku.includes(b) || p.descricao_br.toLowerCase().includes(b) || (p.descricao_fr ?? '').toLowerCase().includes(b) || (p.familia ?? '').toLowerCase().includes(b))
  }), [produtos, busca, filtro]) // eslint-disable-line react-hooks/exhaustive-deps

  async function editar(p: Produto, campos: Partial<Produto>) {
    setProdutos((ps) => ps!.map((x) => (x.sku === p.sku ? { ...x, ...campos } : x)))
    try { await salvarProduto(p.sku, campos) } catch (e) { setErro(e) }
  }
  /** Campo numérico que grava ao sair (evita uma gravação por tecla). */
  const Numero = ({ p, campo, passo, largura = 'w-20' }: { p: Produto; campo: 'multiplo_caixa' | 'shelf_life_dias' | 'preco_interco_eur'; passo?: string; largura?: string }) => (
    <input type="number" step={passo} key={`${p.sku}-${p[campo] ?? ''}`} defaultValue={p[campo] ?? ''} className={`${largura} !py-1 text-right`} aria-label={`${campo} ${p.sku}`}
      onBlur={(e) => { const v = e.target.value === '' ? null : Number(e.target.value); if (v !== p[campo]) editar(p, { [campo]: v } as Partial<Produto>) }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
  )
  if (!produtos) return erro ? <Erro erro={erro} /> : <Carregando />
  const FILTROS: [Filtro, string][] = [['ativos', 'Ativos'], ['todos', 'Todos'], ['pendentes', 'Com pendência'], ['divergentes', 'Shelf SAP ≠ França'], ['sazonais', 'Sazonais']]

  return (
    <div className="space-y-6">
      <CabecalhoPagina titulo="Portfólio" subtitulo={`${produtos.filter((p) => p.ativo).length} ativos de ${produtos.length} SKUs. Edições ficam na auditoria; para mudanças em massa use a tabela mestre.`} />
      {erro != null && <Erro erro={erro} />}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1 sm:max-w-xs">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-tinta-3" aria-hidden />
          <input className="w-full !pl-9" type="search" placeholder="SKU, descrição ou família" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar produto" />
        </div>
        <div className="rolagem-fina flex gap-1.5 overflow-x-auto">
          {FILTROS.map(([id, rotulo]) => { const n = produtos.filter((p) => aplica(id, p)).length; return (
            <button key={id} type="button" onClick={() => setFiltro(id)} aria-pressed={filtro === id}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition ${filtro === id ? 'border-tinta bg-tinta text-white' : 'border-linha-forte bg-cartao text-tinta-2 hover:border-tinta-3'}`}>
              {rotulo} <span className={`text-xs ${filtro === id ? 'text-white/70' : 'text-tinta-3'}`}>{n}</span>
            </button>) })}
        </div>
        <span className="ml-auto text-sm text-tinta-3">{lista.length} {lista.length === 1 ? 'produto' : 'produtos'}</span>
      </div>
      <section className="cartao overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="grade">
            <thead><tr><th className="w-14">Ativo</th><th>Produto</th><th>Família</th><th>Sazonal</th><th className="num">Múltiplo</th><th className="num">Shelf SAP</th><th className="num">Shelf FR</th><th className="num">Preço €</th><th>HS</th><th className="num">10 meses</th></tr></thead>
            <tbody>
              {lista.map((p) => (
                <tr key={p.sku} className={p.ativo ? '' : 'text-tinta-3'}>
                  <td>
                    <button type="button" role="switch" aria-checked={p.ativo} onClick={() => editar(p, { ativo: !p.ativo })} aria-label={`Ativo ${p.sku}`}
                      className={`relative h-5 w-9 rounded-full transition ${p.ativo ? 'bg-ok' : 'bg-tinta/20'}`}>
                      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${p.ativo ? 'left-[18px]' : 'left-0.5'}`} />
                    </button>
                  </td>
                  <td className="min-w-72">
                    <div className="font-medium text-tinta">{p.descricao_br}</div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-tinta-3"><span className="font-mono">{p.sku}</span><span>· {p.unidade === 'Kg' ? 'kg' : 'UNID'}</span>{pendente(p) && <Selo tom="atencao">pendência</Selo>}</div>
                  </td>
                  <td className="text-xs">{p.familia}</td>
                  <td><select className="!py-1 text-xs" value={p.sazonalidade ?? ''} onChange={(e) => editar(p, { sazonalidade: (e.target.value || null) as Sazonalidade | null })} aria-label={`Sazonal ${p.sku}`}>
                    <option value="">—</option>{LISTA_SAZONALIDADES.map((s) => <option key={s} value={s}>{SAZONALIDADES[s].nome}</option>)}
                  </select></td>
                  <td className="num"><Numero p={p} campo="multiplo_caixa" /></td>
                  <td className="num"><Numero p={p} campo="shelf_life_dias" /></td>
                  <td className={`num ${diverge(p) ? 'font-semibold text-alerta' : 'text-tinta-3'}`}>{p.shelf_life_dias_franca ?? '—'}</td>
                  <td className="num"><Numero p={p} campo="preco_interco_eur" passo="0.01" largura="w-24" /></td>
                  <td className="font-mono text-xs">{p.hs_code ?? <span className="text-alerta">—</span>}</td>
                  <td className="num text-tinta-3">{p.qtd_10_meses ? fmtNum(p.qtd_10_meses) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
