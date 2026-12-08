import { useRef, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { qtdDeCaixas } from '../dominio/caixas'
import { fmtNum } from '../lib/formatos'
import { t } from '../i18n/idioma'

/** Quantidade em caixas fechadas: − / campo / +, mostrando o total em unidades (ou kg). */
export function Stepper({ caixas, porCaixa: pc, um, onChange, rotulo, bloqueado, compacto }: { caixas: number; porCaixa: number; um: string; onChange: (v: number) => void; rotulo: string; bloqueado?: boolean; compacto?: boolean }) {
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
