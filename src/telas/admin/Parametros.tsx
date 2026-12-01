import { useEffect, useState } from 'react'
import { Check, Loader2, PlaneTakeoff, Ship } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { salvarParametro } from '../../dados/parametros'
import { Carregando, Erro } from '../../components/Carregando'
import { CabecalhoPagina, Secao } from '../../components/ui'

type P = { chave: string; valor: string; descricao: string | null }
type R = { versao: number; shelf_life_dias: number; minimo_dias_chegada: number }

/** Como cada parâmetro aparece na tela: grupo, nome legível, unidade e modal. */
const META: Record<string, { grupo: string; rotulo: string; unidade?: string; modal?: 'aereo' | 'maritimo' }> = {
  antecedencia_dias: { grupo: 'Prazos do pedido', rotulo: 'Antecedência mínima do pedido', unidade: 'dias', modal: 'aereo' },
  antecedencia_dias_maritimo: { grupo: 'Prazos do pedido', rotulo: 'Antecedência mínima do pedido', unidade: 'dias', modal: 'maritimo' },
  transit_dias: { grupo: 'Trânsito', rotulo: 'Embarque → chegada na França', unidade: 'dias', modal: 'aereo' },
  transit_dias_maritimo: { grupo: 'Trânsito', rotulo: 'Embarque → chegada na França', unidade: 'dias', modal: 'maritimo' },
  lead_time_estoque_dias: { grupo: 'Produção e estoque', rotulo: 'Produção → disponível no estoque', unidade: 'dias' },
  antecedencia_estoque_dias: { grupo: 'Produção e estoque', rotulo: 'No estoque antes do embarque', unidade: 'dias', modal: 'aereo' },
  antecedencia_estoque_dias_maritimo: { grupo: 'Produção e estoque', rotulo: 'No estoque antes do embarque', unidade: 'dias', modal: 'maritimo' },
  deposito_expedicao_franca: { grupo: 'Produção e estoque', rotulo: 'Depósito SAP da França' },
  dimensoes_pallet: { grupo: 'Pallet e taras', rotulo: 'Dimensões do pallet (m)', modal: 'aereo' },
  dimensoes_pallet_maritimo: { grupo: 'Pallet e taras', rotulo: 'Dimensões do pallet (m)', modal: 'maritimo' },
  tara_pallet_kg: { grupo: 'Pallet e taras', rotulo: 'Peso do pallet vazio', unidade: 'kg', modal: 'aereo' },
  tara_pallet_kg_maritimo: { grupo: 'Pallet e taras', rotulo: 'Peso do pallet vazio', unidade: 'kg', modal: 'maritimo' },
  tara_master_box_kg: { grupo: 'Pallet e taras', rotulo: 'Master box + wrapping por pallet', unidade: 'kg', modal: 'aereo' },
  tara_master_box_kg_maritimo: { grupo: 'Pallet e taras', rotulo: 'Master box + wrapping por pallet', unidade: 'kg', modal: 'maritimo' },
  incoterm: { grupo: 'Documentos', rotulo: 'Incoterm da invoice' },
  moeda_invoice: { grupo: 'Documentos', rotulo: 'Moeda da invoice' },
  janela_portfolio_meses: { grupo: 'Portfólio', rotulo: 'Histórico que define o portfólio ativo', unidade: 'meses' },
  meta_atendimento_volume: { grupo: 'Metas dos indicadores', rotulo: 'Atendimento em volume', unidade: '%' },
  meta_atendimento_sku: { grupo: 'Metas dos indicadores', rotulo: 'Produtos 100% atendidos', unidade: '%' },
  meta_atendimento_valor: { grupo: 'Metas dos indicadores', rotulo: 'Atendimento em valor', unidade: '%' },
  meta_shelf_life: { grupo: 'Metas dos indicadores', rotulo: 'Shelf life na chegada', unidade: '%' },
  meta_pontualidade: { grupo: 'Metas dos indicadores', rotulo: 'Pontualidade', unidade: '%' },
}
const NUMERICO = ['dias', 'kg', '%', 'meses']
const ORDEM = ['Prazos do pedido', 'Trânsito', 'Produção e estoque', 'Pallet e taras', 'Documentos', 'Portfólio', 'Metas dos indicadores', 'Outros']

export function Parametros() {
  const [params, setParams] = useState<P[] | null>(null)
  const [regras, setRegras] = useState<R[] | null>(null)
  const [erro, setErro] = useState<unknown>(null)
  const [estado, setEstado] = useState<Record<string, 'salvando' | 'salvo'>>({})
  useEffect(() => {
    Promise.all([supabase.from('parametro').select('*').order('chave'), supabase.from('contract_date_regra').select('*').eq('vigente', true).order('shelf_life_dias')])
      .then(([a, b]) => { if (a.error) throw a.error; if (b.error) throw b.error; setParams(a.data as P[]); setRegras(b.data as R[]) }).catch(setErro)
  }, [])
  const marcar = (k: string, v: 'salvando' | 'salvo' | null) => setEstado((e) => { const n = { ...e }; if (v) n[k] = v; else delete n[k]; return n })
  async function salvar(chave: string, valor: string, anterior: string) {
    if (valor === anterior) return
    marcar(chave, 'salvando')
    try { await salvarParametro(chave, valor); marcar(chave, 'salvo'); setTimeout(() => marcar(chave, null), 1800) } catch (e) { setErro(e); marcar(chave, null) }
  }
  async function salvarRegra(r: R, minimo: number) {
    if (minimo === r.minimo_dias_chegada) return
    const k = `cd-${r.shelf_life_dias}`
    marcar(k, 'salvando')
    setRegras((rs) => rs!.map((x) => (x.shelf_life_dias === r.shelf_life_dias ? { ...x, minimo_dias_chegada: minimo } : x)))
    const { error } = await supabase.from('contract_date_regra').update({ minimo_dias_chegada: minimo }).eq('versao', r.versao).eq('shelf_life_dias', r.shelf_life_dias)
    if (error) { setErro(error); marcar(k, null) } else { marcar(k, 'salvo'); setTimeout(() => marcar(k, null), 1800) }
  }
  if (!params || !regras) return erro ? <Erro erro={erro} /> : <Carregando />

  const grupos = ORDEM.map((g) => ({ g, itens: params.filter((p) => (META[p.chave]?.grupo ?? 'Outros') === g) })).filter((x) => x.itens.length)
  const Indicador = ({ k }: { k: string }) => estado[k] === 'salvando' ? <Loader2 size={15} className="animate-spin text-tinta-3" aria-label="Salvando" />
    : estado[k] === 'salvo' ? <Check size={15} className="text-ok" aria-label="Salvo" /> : null

  return (
    <div className="space-y-6">
      <CabecalhoPagina titulo="Parâmetros" subtitulo="Regras usadas nos cálculos do portal. Cada alteração é salva ao sair do campo e fica na auditoria." />
      {erro != null && <Erro erro={erro} />}
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_420px]">
        <div className="space-y-5">
          {grupos.map(({ g, itens }) => (
            <Secao key={g} titulo={g}>
              <ul className="divide-y divide-linha">
                {itens.map((p) => {
                  const m = META[p.chave]
                  return (
                    <li key={p.chave} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2 text-sm font-medium text-tinta">
                          {m?.rotulo ?? p.chave}
                          {m?.modal && <span className="inline-flex items-center gap-1 rounded-full bg-tinta/[0.06] px-2 py-0.5 text-[11px] font-medium text-tinta-2">{m.modal === 'aereo' ? <PlaneTakeoff size={11} aria-hidden /> : <Ship size={11} aria-hidden />}{m.modal === 'aereo' ? 'Aéreo' : 'Marítimo'}</span>}
                        </p>
                        {p.descricao && <p className="text-xs text-tinta-3">{p.descricao}</p>}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="relative">
                          <input key={p.valor} defaultValue={p.valor} aria-label={m?.rotulo ?? p.chave}
                            className={NUMERICO.includes(m?.unidade ?? '') ? `w-36 ${m?.unidade ? '!pr-14' : ''} text-right num` : 'w-56'}
                            onBlur={(e) => { const v = e.target.value.trim(); setParams((ps) => ps!.map((x) => (x.chave === p.chave ? { ...x, valor: v } : x))); salvar(p.chave, v, p.valor) }}
                            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
                          {m?.unidade && NUMERICO.includes(m.unidade) && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-tinta-3">{m.unidade}</span>}
                        </span>
                        <span className="w-4"><Indicador k={p.chave} /></span>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </Secao>
          ))}
        </div>

        <Secao titulo={`Contract date · versão ${regras[0]?.versao ?? 1}`} descricao="Dias mínimos de validade na chegada à França, por shelf life. Entre as faixas, o portal calcula proporcionalmente." className="lg:sticky lg:top-24">
          <table className="grade">
            <thead><tr><th>Shelf life</th><th className="num">Mínimo na chegada</th><th className="num">% do shelf</th><th className="w-5" /></tr></thead>
            <tbody>
              {regras.map((r) => (
                <tr key={r.shelf_life_dias}>
                  <td className="font-medium">{r.shelf_life_dias} dias</td>
                  <td className="num">
                    <span className="relative inline-block">
                      <input type="number" key={r.minimo_dias_chegada} defaultValue={r.minimo_dias_chegada} className="w-28 !py-1 !pr-11 text-right" aria-label={`Mínimo para shelf life ${r.shelf_life_dias}`}
                        onBlur={(e) => salvarRegra(r, Number(e.target.value))} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-tinta-3">dias</span>
                    </span>
                  </td>
                  <td className="num text-tinta-2">{Math.round((r.minimo_dias_chegada / r.shelf_life_dias) * 100)}%</td>
                  <td><Indicador k={`cd-${r.shelf_life_dias}`} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Secao>
      </div>
    </div>
  )
}
