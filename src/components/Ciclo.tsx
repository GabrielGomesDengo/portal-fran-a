import { Check, Clock3, CircleCheck } from 'lucide-react'
import { ETAPAS, calcularCiclo, type EventoCiclo } from '../dominio/ciclo'
import { fmtDataHora, fmtNum } from '../lib/formatos'
import type { Pedido } from '../tipos/dominio'
import { t } from '../i18n/idioma'
import { Selo } from './ui'

const fmtDias = (d: number | undefined) => (d === undefined ? '' : d < 1 ? `${Math.max(1, Math.round(d * 24))} h` : `${fmtNum(d, 1)} ${t('d')}`)

/** Selo de antecedência: verde no prazo, âmbar quando o pedido foi colocado com atraso. */
export function SeloPrazo({ pedido, minimo }: { pedido: Pedido; minimo?: number }) {
  if (pedido.antecedencia_dias === null) return null
  return pedido.fora_prazo
    ? <Selo tom="atencao" icone={Clock3} title={pedido.justificativa_prazo ?? ''}>{t('colocado com atraso')} · {pedido.antecedencia_dias} {t('d')}{minimo ? ` ${t('de')} ${minimo}` : ''}</Selo>
    : <Selo tom="ok" icone={CircleCheck}>{t('no prazo')} · {pedido.antecedencia_dias} {t('d')}</Selo>
}

/**
 * Jornada do pedido (uso interno): as 6 etapas numa linha, com o tempo em cada uma.
 * Substitui a faixa de status + o quadro de ciclo (um só indicador de progresso).
 */
export function IndicadorCiclo({ pedido, eventos }: { pedido: Pedido; eventos: EventoCiclo[]; minimo?: number }) {
  const c = calcularCiclo(eventos, pedido.criado_em, pedido.data_embarque)
  const atualIdx = c.etapaAtual === 'embarcado' ? ETAPAS.length : ETAPAS.findIndex((e) => e.chave === c.etapaAtual)
  return (
    <div>
      <ol className="grid grid-cols-3 gap-y-4 sm:grid-cols-6">
        {ETAPAS.map((e, i) => {
          const feito = i < atualIdx; const atual = i === atualIdx && !c.cancelado
          return (
            <li key={e.chave} className="relative flex flex-col items-center px-1 text-center">
              {i > 0 && <span className={`absolute right-1/2 top-[13px] hidden h-0.5 w-full sm:block ${i <= atualIdx ? 'bg-tinta' : 'bg-linha'}`} aria-hidden />}
              <span className={`relative z-10 grid h-7 w-7 place-items-center rounded-full text-xs font-semibold ${feito ? 'bg-tinta text-white' : atual ? 'bg-marca text-tinta ring-4 ring-marca/35' : 'border-2 border-linha-forte bg-cartao text-tinta-3'}`}>
                {feito ? <Check size={14} strokeWidth={3} aria-hidden /> : i + 1}
              </span>
              <span className={`mt-2 text-xs leading-tight ${atual ? 'font-semibold text-tinta' : feito ? 'text-tinta-2' : 'text-tinta-3'}`}>{t(e.rotulo)}</span>
              <span className="mt-0.5 text-[11px] text-tinta-3 num">
                {c.entrada[e.chave] ? <>{fmtDias(c.dias[e.chave])}{atual ? ` · ${t('agora')}` : ''}</> : '—'}
              </span>
            </li>
          )
        })}
      </ol>
      {c.cancelado && <p className="mt-3 text-center text-sm font-semibold text-erro">{t('Pedido cancelado')}</p>}
    </div>
  )
}

/** Indicadores rápidos do ciclo: dias no ciclo e dias até o embarque. */
export function resumoCiclo(pedido: Pedido, eventos: EventoCiclo[]) {
  return calcularCiclo(eventos, pedido.criado_em, pedido.data_embarque)
}

/** Rastreio para o cliente: linha do tempo vertical com datas e descrição da etapa atual. */
export function Rastreio({ pedido, eventos }: { pedido: Pedido; eventos: EventoCiclo[] }) {
  const c = calcularCiclo(eventos, pedido.criado_em, pedido.data_embarque)
  if (c.cancelado) return <div className="cartao border-erro/40 bg-erro-suave"><p className="font-semibold text-erro">{t('Pedido cancelado')}</p></div>
  const atualIdx = ETAPAS.findIndex((e) => e.chave === c.etapaAtual)
  return (
    <ol className="cartao relative space-y-0">
      {ETAPAS.map((e, i) => {
        const feito = i < atualIdx || c.etapaAtual === 'embarcado'; const atual = i === atualIdx && c.etapaAtual !== 'embarcado'
        return (
          <li key={e.chave} className="relative flex gap-4 pb-5 last:pb-0">
            {i < ETAPAS.length - 1 && <span className={`absolute left-[15px] top-8 h-[calc(100%-1.5rem)] w-0.5 ${feito ? 'bg-tinta' : 'bg-linha'}`} aria-hidden />}
            <span className={`relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-semibold ${feito ? 'bg-tinta text-white' : atual ? 'bg-marca text-tinta ring-4 ring-marca/30' : 'bg-linha/70 text-tinta-3'}`}>{feito ? <Check size={15} strokeWidth={3} aria-hidden /> : i + 1}</span>
            <div className="pt-1">
              <div className={`font-semibold ${!feito && !atual ? 'text-tinta-3' : ''}`}>{t(e.rotulo)}{atual && <Selo tom="marca" className="ml-2">{t('agora')}</Selo>}</div>
              {(feito || atual) && c.entrada[e.chave] && <div className="text-xs text-tinta-3">{fmtDataHora(c.entrada[e.chave]!, false)}</div>}
              {atual && <p className="mt-1 text-sm text-tinta-2">{t(e.descricao)}</p>}
            </div>
          </li>)
      })}
    </ol>
  )
}

/** Mini barra de progresso (6 pontos) para listas. */
export function ProgressoMini({ pedido, eventos }: { pedido: Pedido; eventos: EventoCiclo[] }) {
  const c = calcularCiclo(eventos, pedido.criado_em, pedido.data_embarque)
  const idx = c.etapaAtual === 'embarcado' ? ETAPAS.length : ETAPAS.findIndex((e) => e.chave === c.etapaAtual)
  return (
    <div className="flex items-center gap-1" aria-label={t('Etapa {n} de {total}', { n: Math.min(idx + 1, ETAPAS.length), total: ETAPAS.length })}>
      {ETAPAS.map((e, i) => <span key={e.chave} title={t(e.rotulo)} className={`h-1.5 flex-1 rounded-full ${c.cancelado ? 'bg-erro/30' : i < idx ? 'bg-tinta' : i === idx ? 'bg-marca' : 'bg-linha'}`} />)}
    </div>
  )
}

