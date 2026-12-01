import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Carregando, Erro } from '../../components/Carregando'
import { CabecalhoPagina, Selo } from '../../components/ui'
import { ROTULO_PERFIL, type Perfil, type PerfilUsuario } from '../../tipos/dominio'

const iniciais = (nome: string) => nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')

export function Usuarios() {
  const [lista, setLista] = useState<PerfilUsuario[] | null>(null)
  const [erro, setErro] = useState<unknown>(null)
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState<Perfil | 'todos' | 'pendentes'>('todos')
  useEffect(() => { supabase.from('perfil_usuario').select('*').order('nome').then(({ data, error }) => error ? setErro(error) : setLista(data as PerfilUsuario[])) }, [])
  async function editar(u: PerfilUsuario, campos: Partial<PerfilUsuario>) {
    setLista((l) => l!.map((x) => (x.user_id === u.user_id ? { ...x, ...campos } : x)))
    const { error } = await supabase.from('perfil_usuario').update(campos).eq('user_id', u.user_id)
    if (error) setErro(error)
  }
  const visiveis = useMemo(() => (lista ?? []).filter((u) => {
    const b = busca.trim().toLowerCase()
    return (!b || u.nome.toLowerCase().includes(b) || u.email.toLowerCase().includes(b)) && (filtro === 'todos' || (filtro === 'pendentes' ? !u.ativo : u.perfil === filtro))
  }), [lista, busca, filtro])
  if (!lista) return erro ? <Erro erro={erro} /> : <Carregando />
  const pendentes = lista.filter((u) => !u.ativo).length

  return (
    <div className="space-y-6">
      <CabecalhoPagina titulo="Usuários" subtitulo={<>Quem cria conta entra como <b>França</b> e inativo até o Admin liberar.</>} />
      {erro != null && <Erro erro={erro} />}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1 sm:max-w-xs">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-tinta-3" aria-hidden />
          <input className="w-full !pl-9" type="search" placeholder="Buscar nome ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar usuário" />
        </div>
        <div className="rolagem-fina flex gap-1.5 overflow-x-auto">
          {([['todos', 'Todos', lista.length], ['pendentes', 'Aguardando liberação', pendentes], ...(Object.keys(ROTULO_PERFIL) as Perfil[]).map((p) => [p, ROTULO_PERFIL[p], lista.filter((u) => u.perfil === p).length])] as [typeof filtro, string, number][]).map(([id, rotulo, n]) => (
            <button key={id} type="button" onClick={() => setFiltro(id)} aria-pressed={filtro === id}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition ${filtro === id ? 'border-tinta bg-tinta text-white' : 'border-linha-forte bg-cartao text-tinta-2 hover:border-tinta-3'}`}>
              {rotulo} <span className={`text-xs ${filtro === id ? 'text-white/70' : 'text-tinta-3'}`}>{n}</span>
            </button>
          ))}
        </div>
      </div>
      <section className="cartao overflow-hidden p-0">
        <ul className="divide-y divide-linha">
          {visiveis.map((u) => (
            <li key={u.user_id} className="flex flex-wrap items-center gap-4 px-5 py-3.5">
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-semibold ${u.ativo ? 'bg-tinta text-white' : 'bg-tinta/10 text-tinta-3'}`}>{iniciais(u.nome)}</span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium text-tinta">{u.nome} {!u.ativo && <Selo tom="atencao">aguardando liberação</Selo>}</p>
                <p className="truncate text-sm text-tinta-3">{u.email}</p>
              </div>
              <select value={u.perfil} onChange={(e) => editar(u, { perfil: e.target.value as Perfil })} aria-label={`Perfil de ${u.nome}`}>
                {(Object.keys(ROTULO_PERFIL) as Perfil[]).map((p) => <option key={p} value={p}>{ROTULO_PERFIL[p]}</option>)}
              </select>
              <label className="flex items-center gap-2 text-sm">
                <button type="button" role="switch" aria-checked={u.ativo} onClick={() => editar(u, { ativo: !u.ativo })} aria-label={`Ativo: ${u.nome}`}
                  className={`relative h-6 w-11 rounded-full transition ${u.ativo ? 'bg-ok' : 'bg-tinta/20'}`}>
                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${u.ativo ? 'left-[22px]' : 'left-0.5'}`} />
                </button>
                <span className="w-12 text-tinta-2">{u.ativo ? 'Ativo' : 'Inativo'}</span>
              </label>
            </li>
          ))}
          {visiveis.length === 0 && <li className="px-5 py-8 text-center text-sm text-tinta-3">Ninguém encontrado.</li>}
        </ul>
      </section>
    </div>
  )
}
