// =============================================================
// Inclusão de itens em pedido já enviado.
// A cor mostra quão em cima da hora a França pediu: dias entre a
// solicitação e o embarque, congelados no momento da solicitação.
//   mais de 30 → só o selo "Inclusão"
//   20 a 30   → amarelo pastel
//   15 a 19   → laranja pastel
//   menos de 15 → vermelho pastel
// =============================================================
import type { StatusPedido } from '../tipos/dominio'
import type { Atualizacao } from './rastreio'
import { t, tp } from '../i18n/idioma'

export type FaixaInclusao = 'normal' | 'amarela' | 'laranja' | 'vermelha'
export type StatusInclusao = 'pendente' | 'aprovada' | 'recusada' | 'cancelada' | 'expirada'

export type Inclusao = {
  id: number
  pedido_id: string
  sku: string
  caixas: number
  qtd: number
  qtd_aprovada: number | null
  preco_eur: number | null
  motivo: string
  status: StatusInclusao
  antecedencia_dias: number
  embarque_na_solicitacao: string
  solicitado_por: string
  solicitado_em: string
  resposta: string | null
  respondido_por: string | null
  respondido_em: string | null
}

export function faixaInclusao(dias: number): FaixaInclusao {
  if (dias < 15) return 'vermelha'
  if (dias < 20) return 'laranja'
  if (dias <= 30) return 'amarela'
  return 'normal'
}

/** Etapas em que o pedido aceita inclusão: até o início do packing list (igual à função aceita_inclusao do banco). */
export const ETAPAS_COM_INCLUSAO: StatusPedido[] = ['enviado', 'em_validacao_supply', 'ajustado_supply', 'aguardando_fr', 'aprovado', 'em_planejamento_pcp', 'plano_concluido', 'em_recebimento']
export const aceitaInclusao = (s: StatusPedido) => ETAPAS_COM_INCLUSAO.includes(s)

/** Etapas em que o plano do PCP já existe: inclusão aprovada aqui precisa ser planejada à parte. */
const POS_PLANO: StatusPedido[] = ['plano_concluido', 'em_recebimento']
export const planoJaConcluido = (s: StatusPedido) => POS_PLANO.includes(s)

/**
 * Inclusões aprovadas que o PCP ainda não planejou (só conta depois de o plano estar concluído;
 * antes disso a linha entra no plano normalmente).
 */
export function inclusoesSemPlano(status: StatusPedido, itens: { sku: string; inclusao_id?: number | null }[], skusPlanejados: Set<string>): string[] {
  if (!planoJaConcluido(status)) return []
  return itens.filter((i) => i.inclusao_id && !skusPlanejados.has(i.sku)).map((i) => i.sku)
}

/** A faixa mais urgente de uma lista (para o selo do pedido nas listas). */
export function faixaMaisUrgente(dias: number[]): FaixaInclusao | null {
  if (dias.length === 0) return null
  return faixaInclusao(Math.min(...dias))
}

/** Mensagens que o banco grava quando a inclusão expira (traduzidas na visão da França). */
export const MOTIVOS_EXPIRACAO = [
  'O pedido foi cancelado antes da resposta do Supply.',
  'O pedido foi recusado pelo Supply.',
  'A montagem dos pallets começou antes da resposta do Supply.',
] as const
export const motivoExpiracao = (r: string | null) => (r && (MOTIVOS_EXPIRACAO as readonly string[]).includes(r) ? t(r) : r ?? '')

/** Entradas de inclusão para a linha do tempo da França (solicitação agrupada pelo envio; respostas uma a uma). */
export function atualizacoesInclusao(inclusoes: Inclusao[], nome: (sku: string) => string): Atualizacao[] {
  const at: Atualizacao[] = []
  const porEnvio = new Map<string, Inclusao[]>()
  for (const i of inclusoes) { const l = porEnvio.get(i.solicitado_em) ?? []; l.push(i); porEnvio.set(i.solicitado_em, l) }
  for (const [data, l] of porEnvio) {
    const nomes = l.map((i) => nome(i.sku))
    at.push({ data, tipo: 'inclusao', titulo: tp(l.length, 'Inclusão de {n} produto solicitada', 'Inclusão de {n} produtos solicitada'),
      detalhe: nomes.slice(0, 3).join(', ') + (nomes.length > 3 ? ` ${t('e mais {n}', { n: nomes.length - 3 })}` : '') })
  }
  for (const i of inclusoes) {
    if (!i.respondido_em) continue
    if (i.status === 'aprovada') at.push({ data: i.respondido_em, tipo: 'status', titulo: t('Inclusão aprovada pelo Supply'), detalhe: [nome(i.sku), i.resposta].filter(Boolean).join(' · ') })
    else if (i.status === 'recusada') at.push({ data: i.respondido_em, tipo: 'alerta', titulo: t('Inclusão recusada pelo Supply'), detalhe: [nome(i.sku), i.resposta].filter(Boolean).join(' · ') })
    else if (i.status === 'expirada') at.push({ data: i.respondido_em, tipo: 'alerta', titulo: t('Inclusão não analisada a tempo'), detalhe: [nome(i.sku), motivoExpiracao(i.resposta)].filter(Boolean).join(' · ') })
    else if (i.status === 'cancelada') at.push({ data: i.respondido_em, tipo: 'status', titulo: t('Você cancelou a solicitação de inclusão'), detalhe: nome(i.sku) })
  }
  return at
}
