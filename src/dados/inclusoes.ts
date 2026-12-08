import { supabase } from '../lib/supabase'
import type { Inclusao } from '../dominio/inclusao'

export async function listarInclusoes(pedidoId: string): Promise<Inclusao[]> {
  const { data, error } = await supabase.from('pedido_inclusao').select('*').eq('pedido_id', pedidoId).order('solicitado_em')
  if (error) throw error
  return (data ?? []) as Inclusao[]
}

/** Todas as inclusões visíveis (para os selos nas listas). Tolera o banco ainda sem a tabela. */
export async function listarTodasInclusoes(): Promise<Inclusao[]> {
  const { data, error } = await supabase.from('pedido_inclusao').select('*')
  if (error) { if (error.code === '42P01' || error.code === 'PGRST205') return []; throw error }
  return (data ?? []) as Inclusao[]
}

/** SKUs já planejados por pedido (chave `pedido|sku`), só para os pedidos informados. */
export async function listarSkusPlanejados(pedidoIds: string[]): Promise<Set<string>> {
  if (pedidoIds.length === 0) return new Set()
  const { data, error } = await supabase.from('plano_producao').select('pedido_id, sku').in('pedido_id', pedidoIds)
  if (error) throw error
  return new Set((data ?? []).map((l: { pedido_id: string; sku: string }) => `${l.pedido_id}|${l.sku}`))
}

export async function solicitarInclusao(pedidoId: string, itens: { sku: string; caixas: number }[], motivo: string): Promise<number> {
  const { data, error } = await supabase.rpc('solicitar_inclusao', { p_pedido: pedidoId, p_itens: itens, p_motivo: motivo })
  if (error) throw error
  return data as number
}

export async function responderInclusao(id: number, aprovar: boolean, caixas: number | null, resposta: string | null): Promise<void> {
  const { error } = await supabase.rpc('responder_inclusao', { p_id: id, p_aprovar: aprovar, p_caixas: caixas, p_resposta: resposta })
  if (error) throw error
}

export async function cancelarInclusao(id: number): Promise<void> {
  const { error } = await supabase.rpc('cancelar_inclusao', { p_id: id })
  if (error) throw error
}
