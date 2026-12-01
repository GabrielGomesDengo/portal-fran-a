import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Search } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { Carregando, Erro } from '../../components/Carregando'
import { CabecalhoPagina } from '../../components/ui'
import { TabelaPedidos, carregarBaseInicio, montarLinhas, type Base } from '../Inicio'
import type { StatusPedido } from '../../tipos/dominio'

type Fase = 'todos' | 'supply' | 'franca' | 'pcp' | 'operacoes' | 'concluidos'
const FASES: { id: Fase; rotulo: string; status: StatusPedido[] }[] = [
  { id: 'todos', rotulo: 'Todos', status: [] },
  { id: 'supply', rotulo: 'Supply', status: ['enviado', 'em_validacao_supply'] },
  { id: 'franca', rotulo: 'Com a França', status: ['rascunho', 'aguardando_fr', 'ajustado_supply', 'recusado_supply'] },
  { id: 'pcp', rotulo: 'PCP', status: ['aprovado', 'em_planejamento_pcp'] },
  { id: 'operacoes', rotulo: 'Operações', status: ['plano_concluido', 'em_recebimento', 'packing_list', 'invoice_gerada'] },
  { id: 'concluidos', rotulo: 'Concluídos', status: ['concluido', 'cancelado'] },
]

export function Pedidos() {
  const { perfil } = useAuth()
  const [base, setBase] = useState<Base | null>(null)
  const [erro, setErro] = useState<unknown>(null)
  const [busca, setBusca] = useState('')
  const [fase, setFase] = useState<Fase>('todos')
  const [modal, setModal] = useState<'todos' | 'aereo' | 'maritimo'>('todos')
  useEffect(() => { carregarBaseInicio().then(setBase).catch(setErro) }, [])
  const linhas = useMemo(() => (base && perfil ? montarLinhas(base, perfil.perfil) : []), [base, perfil])
  if (erro) return <Erro erro={erro} />
  if (!base || !perfil) return <Carregando />

  const b = busca.trim().toLowerCase()
  const daFase = (f: Fase) => linhas.filter((l) => f === 'todos' || FASES.find((x) => x.id === f)!.status.includes(l.p.status))
  const lista = daFase(fase).filter((l) => (modal === 'todos' || l.p.modal === modal) && (!b || l.p.numero.toLowerCase().includes(b) || (l.p.po_franca ?? '').toLowerCase().includes(b)))

  return (
    <div className="space-y-6">
      <CabecalhoPagina titulo="Pedidos" subtitulo={`${linhas.filter((l) => l.aberto).length} em andamento · ${linhas.length} no total`}
        acoes={perfil.perfil === 'admin' && <Link to="/pedidos/novo" className="btn-primario"><Plus size={16} aria-hidden /> Novo pedido</Link>} />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1 sm:max-w-xs">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-tinta-3" aria-hidden />
          <input className="w-full !pl-9" type="search" placeholder="Buscar nº do pedido ou PO" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar pedido" />
        </div>
        <div className="rolagem-fina flex gap-1.5 overflow-x-auto" role="group" aria-label="Fase">
          {FASES.map((f) => { const n = daFase(f.id).length; return (
            <button key={f.id} type="button" onClick={() => setFase(f.id)} aria-pressed={fase === f.id}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition ${fase === f.id ? 'border-tinta bg-tinta text-white' : 'border-linha-forte bg-cartao text-tinta-2 hover:border-tinta-3'}`}>
              {f.rotulo} <span className={`text-xs ${fase === f.id ? 'text-white/70' : 'text-tinta-3'}`}>{n}</span>
            </button>) })}
        </div>
        <select className="ml-auto" value={modal} onChange={(e) => setModal(e.target.value as typeof modal)} aria-label="Modal">
          <option value="todos">Aéreo e marítimo</option><option value="aereo">Aéreo</option><option value="maritimo">Marítimo</option>
        </select>
      </div>

      <section className="cartao overflow-hidden p-0"><TabelaPedidos linhas={lista} vazio={b ? 'Nenhum pedido com essa busca.' : 'Nenhum pedido nesta fase.'} /></section>
    </div>
  )
}
