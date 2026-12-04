import { supabase } from '../lib/supabase'
import type { Pedido, PedidoItem, StatusPedido } from '../tipos/dominio'
import { t } from '../i18n/idioma'

export type ItemCarrinho = { sku: string; qtd: number; caixas: number; preco_eur: number | null }

export async function listarPedidos(): Promise<Pedido[]> {
  const { data, error } = await supabase.from('pedido').select('*').order('criado_em', { ascending: false })
  if (error) throw error
  return (data ?? []) as Pedido[]
}

export async function carregarPedido(id: string): Promise<{ pedido: Pedido; itens: PedidoItem[] }> {
  const [{ data: pedido, error: e1 }, { data: itens, error: e2 }] = await Promise.all([
    supabase.from('pedido').select('*').eq('id', id).single(),
    supabase.from('pedido_item').select('*').eq('pedido_id', id).order('sku'),
  ])
  if (e1) throw e1
  if (e2) throw e2
  return { pedido: pedido as Pedido, itens: (itens ?? []) as PedidoItem[] }
}

export type DadosPedido = {
  dataEmbarque: string; transitDias: number; contractVersao: number
  poFranca: string | null; observacao: string | null; itens: ItemCarrinho[]
  modal: 'aereo' | 'maritimo'; antecedenciaDias: number; foraPrazo: boolean; justificativaPrazo: string | null
}

const camposPedido = (a: DadosPedido) => ({
  data_embarque: a.dataEmbarque, transit_dias: a.transitDias, contract_versao: a.contractVersao,
  po_franca: a.poFranca, observacao: a.observacao, modal: a.modal,
  antecedencia_dias: a.antecedenciaDias, fora_prazo: a.foraPrazo, justificativa_prazo: a.justificativaPrazo,
})

/** Rascunhos visíveis para quem está logado (a França vê os da equipe; os demais, só os próprios). */
export async function listarRascunhos(): Promise<Pedido[]> {
  const { data, error } = await supabase.from('pedido').select('*').eq('status', 'rascunho').order('atualizado_em', { ascending: false })
  if (error) throw error
  return (data ?? []) as Pedido[]
}

/**
 * Salva o pedido como rascunho (cria na primeira vez; depois atualiza cabeçalho e itens).
 * O número definitivo FR-AAMM-NNNN só é gerado no envio.
 */
export async function salvarRascunho(args: DadosPedido & { userId: string; id?: string | null }): Promise<Pedido> {
  let p: Pedido
  if (!args.id) {
    const { data, error } = await supabase.from('pedido').insert({ ...camposPedido(args), criado_por: args.userId, status: 'rascunho' }).select('*').single()
    if (error) throw error
    p = data as Pedido
  } else {
    const { data, error } = await supabase.from('pedido').update(camposPedido(args)).eq('id', args.id).eq('status', 'rascunho').select('*')
    if (error) throw error
    if (!data?.length) throw new Error(t('Este rascunho não está mais disponível: ele pode ter sido enviado ou descartado por outra pessoa da equipe. Recarregue a página.'))
    p = data[0] as Pedido
  }
  const skus = args.itens.map((i) => i.sku)
  let del = supabase.from('pedido_item').delete().eq('pedido_id', p.id)
  if (skus.length) del = del.not('sku', 'in', `(${skus.map((s) => `"${s}"`).join(',')})`)
  const { error: e1 } = await del
  if (e1) throw e1
  if (args.itens.length) {
    const { error: e2 } = await supabase.from('pedido_item').upsert(args.itens.map((i) => ({
      pedido_id: p.id, sku: i.sku, qtd_solicitada: i.qtd, caixas_solicitadas: i.caixas, preco_eur: i.preco_eur,
    })), { onConflict: 'pedido_id,sku' })
    if (e2) throw e2
  }
  return p
}

/** Envia um rascunho já salvo: o banco confere os itens, gera o número e registra o evento. */
export async function enviarRascunho(id: string, userId: string, foraPrazo: boolean, antecedenciaDias: number): Promise<void> {
  const { data, error } = await supabase.from('pedido').update({ status: 'enviado' }).eq('id', id).eq('status', 'rascunho').select('id')
  if (error) throw error
  if (!data?.length) throw new Error(t('Este rascunho não está mais disponível: ele pode ter sido enviado ou descartado por outra pessoa da equipe. Recarregue a página.'))
  await registrarEvento(id, 'rascunho', 'enviado', userId, foraPrazo ? `Pedido fora do prazo (${antecedenciaDias} dias de antecedência)` : null)
}

/** Salva e envia de uma vez (o pedido nasce como rascunho e muda para enviado). */
export async function criarPedido(args: DadosPedido & { userId: string; id?: string | null; aoSalvar?: (id: string) => void }): Promise<Pedido> {
  const p = await salvarRascunho(args)
  args.aoSalvar?.(p.id)
  await enviarRascunho(p.id, args.userId, args.foraPrazo, args.antecedenciaDias)
  return p
}

export async function descartarRascunho(id: string): Promise<void> {
  const { data, error } = await supabase.from('pedido').delete().eq('id', id).eq('status', 'rascunho').select('id')
  if (error) throw error
  if (!data?.length) throw new Error(t('Não foi possível descartar: o rascunho pode já ter sido enviado ou descartado. Recarregue a página.'))
}

export async function registrarEvento(pedidoId: string, de: StatusPedido | null, para: StatusPedido, usuario: string, motivo: string | null) {
  const { error } = await supabase.from('pedido_evento').insert({ pedido_id: pedidoId, de_status: de, para_status: para, usuario, motivo })
  if (error) throw error
}

export async function mudarStatus(pedido: Pedido, para: StatusPedido, usuario: string, motivo: string | null = null) {
  const { data, error } = await supabase.from('pedido').update({ status: para }).eq('id', pedido.id).select('id')
  if (error) throw error
  if (!data?.length) throw new Error('Seu perfil não pode mudar o status deste pedido nesta etapa. Recarregue a página; outra pessoa pode já ter avançado o pedido.')
  await registrarEvento(pedido.id, pedido.status, para, usuario, motivo)
}

export async function listarEventos(pedidoId: string) {
  const { data, error } = await supabase.from('pedido_evento').select('*').eq('pedido_id', pedidoId).order('criado_em')
  if (error) throw error
  return data ?? []
}

// ---------------- Supply: edição com trilha de alterações ----------------

export type Alteracao = { id: number; sku: string | null; campo: string; valor_antigo: string | null; valor_novo: string | null; usuario: string | null; criado_em: string }

export async function listarAlteracoes(pedidoId: string): Promise<Alteracao[]> {
  const { data, error } = await supabase.from('pedido_alteracao').select('*').eq('pedido_id', pedidoId).order('criado_em')
  if (error) throw error
  return (data ?? []) as Alteracao[]
}

async function logar(pedidoId: string, usuario: string, sku: string | null, campo: string, de: unknown, para: unknown) {
  const s = (v: unknown) => (v === null || v === undefined ? null : String(v))
  if (s(de) === s(para)) return
  const { error } = await supabase.from('pedido_alteracao').insert({ pedido_id: pedidoId, usuario, sku, campo, valor_antigo: s(de), valor_novo: s(para) })
  if (error) throw error
}

export type EdicaoSupply = {
  dataEmbarque: string
  observacao: string | null
  itens: { sku: string; qtd_aprovada: number; observacao: string | null }[]   // lista final (inclui novos)
}

/** Aplica as edições do Supply e grava cada diferença em pedido_alteracao. Devolve se houve mudança. */
export async function aplicarEdicaoSupply(pedido: Pedido, itensAtuais: PedidoItem[], ed: EdicaoSupply, usuario: string): Promise<boolean> {
  let mudou = false
  if (ed.dataEmbarque !== pedido.data_embarque || (ed.observacao ?? '') !== (pedido.observacao ?? '')) {
    const { error } = await supabase.from('pedido').update({ data_embarque: ed.dataEmbarque, observacao: ed.observacao }).eq('id', pedido.id)
    if (error) throw error
    await logar(pedido.id, usuario, null, 'data_embarque', pedido.data_embarque, ed.dataEmbarque)
    await logar(pedido.id, usuario, null, 'observacao', pedido.observacao, ed.observacao)
    mudou = mudou || ed.dataEmbarque !== pedido.data_embarque
  }
  const atuais = new Map(itensAtuais.map((i) => [i.sku, i]))
  for (const it of ed.itens) {
    const a = atuais.get(it.sku)
    if (!a) {
      const { error } = await supabase.from('pedido_item').insert({ pedido_id: pedido.id, sku: it.sku, qtd_solicitada: 0, qtd_aprovada: it.qtd_aprovada, observacao: it.observacao })
      if (error) throw error
      await logar(pedido.id, usuario, it.sku, 'item_incluido', null, it.qtd_aprovada); mudou = true
    } else {
      const antes = a.qtd_aprovada ?? a.qtd_solicitada
      if (antes !== it.qtd_aprovada || (a.observacao ?? '') !== (it.observacao ?? '')) {
        const { error } = await supabase.from('pedido_item').update({ qtd_aprovada: it.qtd_aprovada, observacao: it.observacao }).eq('id', a.id)
        if (error) throw error
        await logar(pedido.id, usuario, it.sku, 'quantidade', antes, it.qtd_aprovada)
        if (antes !== it.qtd_aprovada) mudou = true
      }
      atuais.delete(it.sku)
    }
  }
  for (const [sku, a] of atuais) {
    const { error } = await supabase.from('pedido_item').delete().eq('id', a.id)
    if (error) throw error
    await logar(pedido.id, usuario, sku, 'item_removido', a.qtd_aprovada ?? a.qtd_solicitada, null); mudou = true
  }
  return mudou
}

export async function listarTodosEventos(): Promise<{ pedido_id: string; para_status: StatusPedido; criado_em: string }[]> {
  const { data, error } = await supabase.from('pedido_evento').select('pedido_id, para_status, criado_em').order('criado_em')
  if (error) throw error
  return (data ?? []) as { pedido_id: string; para_status: StatusPedido; criado_em: string }[]
}
export async function listarTodosItens(): Promise<PedidoItem[]> {
  const { data, error } = await supabase.from('pedido_item').select('*')
  if (error) throw error
  return (data ?? []) as PedidoItem[]
}
