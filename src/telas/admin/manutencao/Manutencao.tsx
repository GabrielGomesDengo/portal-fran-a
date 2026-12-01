import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { VisaoGeral } from './VisaoGeral'
import { Importar } from './Importar'
import { Cargas } from './Cargas'
import { Auditoria } from './Auditoria'
import { Abas, CabecalhoPagina } from '../../../components/ui'

const ABAS = [
  { id: 'visao', rotulo: 'Visão geral' },
  { id: 'importar', rotulo: 'Importar bases' },
  { id: 'cargas', rotulo: 'Histórico de cargas' },
  { id: 'auditoria', rotulo: 'Auditoria' },
] as const
type Aba = (typeof ABAS)[number]['id']

/** Painel de manutenção das bases — somente admin (rota e banco). */
export function Manutencao() {
  const [params, setParams] = useSearchParams()
  const aba = (ABAS.find((a) => a.id === params.get('aba'))?.id ?? 'visao') as Aba
  const [baseImportar, setBaseImportar] = useState<string | undefined>(params.get('base') ?? undefined)
  const [cargaNova, setCargaNova] = useState<number[] | undefined>()
  const [chaveImportar, setChaveImportar] = useState(0)

  const ir = (a: Aba, extra: Record<string, string> = {}) => setParams({ aba: a, ...extra })

  return (
    <div className="space-y-6">
      <CabecalhoPagina titulo="Manutenção" subtitulo="Atualização das bases e cadastros. Só o admin vê; toda carga mostra a prévia antes de gravar e pode ser desfeita." />
      <Abas abas={ABAS.map((a) => ({ id: a.id, rotulo: a.rotulo }))} ativa={aba}
        onChange={(id) => { if (id === 'importar') { setBaseImportar(undefined); setChaveImportar((k) => k + 1) } if (id !== 'cargas') setCargaNova(undefined); ir(id) }} />
      {aba === 'visao' && <VisaoGeral onImportar={(b) => { setBaseImportar(b); setChaveImportar((k) => k + 1); ir('importar', { base: b }) }} />}
      {aba === 'importar' && <Importar key={chaveImportar} baseInicial={baseImportar} onConcluir={(ids) => { setCargaNova(ids); ir('cargas') }} />}
      {aba === 'cargas' && <Cargas key={cargaNova?.join() ?? 0} destaque={cargaNova} />}
      {aba === 'auditoria' && <Auditoria />}
    </div>
  )
}
