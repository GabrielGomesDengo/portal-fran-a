import { PackagePlus } from 'lucide-react'
import { faixaInclusao, faixaMaisUrgente, type FaixaInclusao, type Inclusao, type StatusInclusao } from '../dominio/inclusao'
import { t, tp } from '../i18n/idioma'

const COR: Record<FaixaInclusao, string> = {
  normal: 'bg-tinta/[0.07] text-tinta-2',
  amarela: 'bg-inc-amarelo text-inc-amarelo-tinta',
  laranja: 'bg-inc-laranja text-inc-laranja-tinta',
  vermelha: 'bg-inc-vermelho text-inc-vermelho-tinta',
}
/** Fundo da linha de tabela de um item incluído (mesma cor, mais clara). */
const FUNDO: Record<FaixaInclusao, string> = {
  normal: 'bg-tinta/[0.025]',
  amarela: 'bg-inc-amarelo/50',
  laranja: 'bg-inc-laranja/50',
  vermelha: 'bg-inc-vermelho/50',
}
export const fundoInclusao = (dias: number | null | undefined) => (dias === null || dias === undefined ? '' : FUNDO[faixaInclusao(dias)])

export const ROTULO_STATUS_INCLUSAO: Record<StatusInclusao, string> = {
  pendente: 'Aguardando Supply', aprovada: 'Aprovada', recusada: 'Recusada', cancelada: 'Cancelada', expirada: 'Expirada',
}

/** Selo "Inclusão · N d": N é a antecedência (dias até o embarque) no dia da solicitação. */
export function SeloInclusao({ dias, className = '' }: { dias: number; className?: string }) {
  return (
    <span className={`pill ${COR[faixaInclusao(dias)]} ${className}`} title={t('Inclusão solicitada com {n} dias de antecedência do embarque', { n: dias })}>
      <PackagePlus size={12} strokeWidth={2.4} aria-hidden />{t('Inclusão')} · {t('{n} d', { n: dias })}
    </span>
  )
}

/** Legenda das cores (uma linha discreta). */
export function LegendaInclusao({ className = '' }: { className?: string }) {
  const faixas: [FaixaInclusao, string][] = [['normal', t('mais de 30 dias')], ['amarela', t('20 a 30 dias')], ['laranja', t('15 a 19 dias')], ['vermelha', t('menos de 15 dias')]]
  return (
    <p className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-tinta-3 ${className}`}>
      <span>{t('Antecedência da solicitação')}:</span>
      {faixas.map(([f, r]) => <span key={f} className="inline-flex items-center gap-1.5"><span className={`h-3 w-3 rounded-full ${COR[f].split(' ')[0]} ring-1 ring-tinta/10`} aria-hidden />{r}</span>)}
    </p>
  )
}

/** Mapa sku → inclusão aprovada (para destacar as linhas do pedido em qualquer tela). */
export function inclusoesPorSku(itens: { sku: string; inclusao_id?: number | null }[], inclusoes: Inclusao[]): Map<string, Inclusao> {
  const porId = new Map(inclusoes.map((i) => [i.id, i]))
  const m = new Map<string, Inclusao>()
  for (const i of itens) { const inc = i.inclusao_id ? porId.get(i.inclusao_id) : undefined; if (inc) m.set(i.sku, inc) }
  return m
}

/**
 * Selo do pedido nas listas: inclusões pendentes (cor da mais urgente), itens incluídos que o PCP
 * ainda precisa planejar, ou só "Com inclusão" quando já foram todas respondidas e aprovadas.
 */
export function SeloInclusoesPedido({ inclusoes, semPlano = 0, className = '' }: { inclusoes: Inclusao[]; semPlano?: number; className?: string }) {
  const pend = inclusoes.filter((i) => i.status === 'pendente')
  const aprov = inclusoes.filter((i) => i.status === 'aprovada')
  const base = pend.length ? pend : aprov
  const f = faixaMaisUrgente(base.map((i) => i.antecedencia_dias))
  if (!f) return null
  const texto = pend.length ? tp(pend.length, '{n} inclusão pendente', '{n} inclusões pendentes')
    : semPlano ? tp(semPlano, '{n} inclusão a planejar', '{n} inclusões a planejar') : t('Com inclusão')
  return (
    <span className={`pill whitespace-nowrap ${COR[f]} ${className}`} title={t('Menor antecedência: {n} dias', { n: Math.min(...base.map((i) => i.antecedencia_dias)) })}>
      <PackagePlus size={12} strokeWidth={2.4} aria-hidden />{texto}
    </span>
  )
}
