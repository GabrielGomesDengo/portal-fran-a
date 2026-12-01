// Componentes visuais base do portal. Toda tela usa estes blocos para ficar com a mesma cara.
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, type LucideIcon } from 'lucide-react'

export type Tom = 'neutro' | 'ok' | 'atencao' | 'erro' | 'info' | 'marca' | 'escuro'
export const TOM: Record<Tom, string> = {
  neutro: 'bg-tinta/[0.06] text-tinta-2',
  ok: 'bg-ok-suave text-ok',
  atencao: 'bg-alerta-suave text-alerta',
  erro: 'bg-erro-suave text-erro',
  info: 'bg-info-suave text-info',
  marca: 'bg-marca-suave text-tinta',
  escuro: 'bg-tinta text-white',
}
export const TOM_TEXTO: Record<Tom, string> = {
  neutro: 'text-tinta', ok: 'text-ok', atencao: 'text-alerta', erro: 'text-erro', info: 'text-info', marca: 'text-tinta', escuro: 'text-tinta',
}

/** Selo de estado (pequeno, arredondado). */
export function Selo({ tom = 'neutro', icone: I, children, className = '', title }: { tom?: Tom; icone?: LucideIcon; children: ReactNode; className?: string; title?: string }) {
  return <span title={title} className={`pill ${TOM[tom]} ${className}`}>{I && <I size={12} strokeWidth={2.4} aria-hidden />}{children}</span>
}

/** Cabeçalho de página: título, contexto e ações à direita. */
export function CabecalhoPagina({ titulo, subtitulo, acoes, voltar, sobre }: { titulo: ReactNode; subtitulo?: ReactNode; acoes?: ReactNode; voltar?: { para: string; rotulo: string }; sobre?: ReactNode }) {
  return (
    <header className="space-y-2">
      {voltar && <Link to={voltar.para} className="inline-flex items-center gap-1 text-sm text-tinta-3 hover:text-tinta"><ArrowLeft size={15} aria-hidden /> {voltar.rotulo}</Link>}
      {sobre && <div className="text-xs font-medium text-tinta-3">{sobre}</div>}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-tinta sm:text-[28px]">{titulo}</h1>
          {subtitulo && <div className="mt-1 text-sm text-tinta-2">{subtitulo}</div>}
        </div>
        {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
      </div>
    </header>
  )
}

/** Número de destaque (KPI). Valor em cor neutra; o tom aparece só no detalhe/selo. */
export function Kpi({ rotulo, valor, detalhe, tom, icone: I, meta, para, onClick, ativo }: {
  rotulo: string; valor: ReactNode; detalhe?: ReactNode; tom?: Tom; icone?: LucideIcon; meta?: ReactNode; para?: string; onClick?: () => void; ativo?: boolean
}) {
  const corpo = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-tinta-2">{rotulo}</span>
        {I && <span className={`grid h-8 w-8 place-items-center rounded-lg ${tom ? TOM[tom] : TOM.neutro}`}><I size={16} aria-hidden /></span>}
      </div>
      <div className="mt-2 text-[28px] font-semibold leading-none tracking-tight text-tinta num">{valor}</div>
      {(detalhe || meta) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-tinta-3">
          {detalhe && <span className={tom ? TOM_TEXTO[tom] : ''}>{detalhe}</span>}
          {meta && <span>{meta}</span>}
        </div>
      )}
    </>
  )
  const cls = `cartao block text-left transition ${para || onClick ? 'hover:border-linha-forte hover:shadow-md' : ''} ${ativo ? 'ring-2 ring-tinta' : ''}`
  if (para) return <Link to={para} className={cls}>{corpo}</Link>
  if (onClick) return <button type="button" onClick={onClick} className={cls} aria-pressed={ativo}>{corpo}</button>
  return <div className={cls}>{corpo}</div>
}

export type Aba<T extends string> = { id: T; rotulo: string; contador?: ReactNode; tom?: Tom; icone?: LucideIcon; desabilitada?: boolean }
/** Abas sublinhadas. */
export function Abas<T extends string>({ abas, ativa, onChange, className = '' }: { abas: Aba<T>[]; ativa: T; onChange: (id: T) => void; className?: string }) {
  return (
    <div role="tablist" className={`rolagem-fina -mx-1 flex gap-1 overflow-x-auto border-b border-linha px-1 ${className}`}>
      {abas.map(({ id, rotulo, contador, tom, icone: I, desabilitada }) => (
        <button key={id} role="tab" type="button" aria-selected={ativa === id} disabled={desabilitada} onClick={() => onChange(id)}
          className={`-mb-px inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm transition disabled:cursor-not-allowed disabled:opacity-40 ${ativa === id ? 'border-tinta font-semibold text-tinta' : 'border-transparent text-tinta-2 hover:text-tinta'}`}>
          {I && <I size={15} aria-hidden />}{rotulo}
          {contador !== undefined && contador !== null && <span className={`rounded-full px-1.5 text-[11px] font-semibold ${tom ? TOM[tom] : TOM.neutro}`}>{contador}</span>}
        </button>
      ))}
    </div>
  )
}

/** Bloco com título. */
export function Secao({ titulo, descricao, acoes, children, className = '' }: { titulo?: ReactNode; descricao?: ReactNode; acoes?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`cartao ${className}`}>
      {(titulo || acoes) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {titulo && <h2 className="text-base font-semibold text-tinta">{titulo}</h2>}
            {descricao && <p className="mt-0.5 text-sm text-tinta-3">{descricao}</p>}
          </div>
          {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

/** Estado vazio amigável. */
export function Vazio({ icone: I, titulo, texto, acao }: { icone?: LucideIcon; titulo: string; texto?: ReactNode; acao?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-linha-forte px-6 py-10 text-center">
      {I && <span className="grid h-10 w-10 place-items-center rounded-full bg-tinta/[0.06] text-tinta-3"><I size={18} aria-hidden /></span>}
      <p className="font-medium text-tinta">{titulo}</p>
      {texto && <p className="max-w-md text-sm text-tinta-3">{texto}</p>}
      {acao && <div className="mt-2">{acao}</div>}
    </div>
  )
}

/** Aviso em faixa (info, atenção, erro, ok). */
export function Aviso({ tom = 'info', icone: I, titulo, children, acao }: { tom?: Exclude<Tom, 'escuro'>; icone?: LucideIcon; titulo?: ReactNode; children?: ReactNode; acao?: ReactNode }) {
  return (
    <div className={`flex flex-wrap items-start gap-3 rounded-xl px-4 py-3 text-sm ${TOM[tom]}`} role={tom === 'erro' ? 'alert' : undefined}>
      {I && <I size={18} className="mt-0.5 shrink-0" aria-hidden />}
      <div className="min-w-0 flex-1 text-tinta">{titulo && <p className="font-semibold">{titulo}</p>}{children && <div className="text-tinta-2">{children}</div>}</div>
      {acao}
    </div>
  )
}

/** Barra de progresso fina. */
export function Barra({ valor, tom = 'ok', className = '' }: { valor: number; tom?: 'ok' | 'atencao' | 'erro' | 'escuro' | 'marca'; className?: string }) {
  const cor = { ok: 'bg-ok', atencao: 'bg-alerta', erro: 'bg-erro', escuro: 'bg-tinta', marca: 'bg-marca' }[tom]
  return <div className={`h-1.5 overflow-hidden rounded-full bg-tinta/10 ${className}`}><div className={`h-full rounded-full ${cor} transition-all`} style={{ width: `${Math.max(0, Math.min(100, valor * 100))}%` }} /></div>
}
