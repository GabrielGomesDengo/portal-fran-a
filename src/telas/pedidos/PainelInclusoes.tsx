import { useState } from 'react'
import { Check, PackagePlus, X } from 'lucide-react'
import { responderInclusao } from '../../dados/inclusoes'
import { diasEntre } from '../../dominio/calendario'
import { aceitaInclusao, type Inclusao } from '../../dominio/inclusao'
import { fmtDataHora, fmtEur, fmtNum, hoje } from '../../lib/formatos'
import { Erro } from '../../components/Carregando'
import { LegendaInclusao, ROTULO_STATUS_INCLUSAO, SeloInclusao, fundoInclusao } from '../../components/Inclusao'
import { Selo, type Tom } from '../../components/ui'
import type { Pedido, Produto } from '../../tipos/dominio'

const TOM_STATUS: Record<Inclusao['status'], Tom> = { pendente: 'marca', aprovada: 'ok', recusada: 'erro', cancelada: 'neutro', expirada: 'neutro' }

/** Inclusões pedidas pela França depois do envio: o Supply aprova ou recusa linha a linha. */
export function PainelInclusoes({ pedido, inclusoes, produtos, podeResponder, aoConcluir }: {
  pedido: Pedido; inclusoes: Inclusao[]; produtos: Produto[]; podeResponder: boolean; aoConcluir: () => void
}) {
  const [caixas, setCaixas] = useState<Record<number, number>>({})
  const [recusando, setRecusando] = useState<number | null>(null)
  const [motivo, setMotivo] = useState('')
  const [ocupado, setOcupado] = useState<number | null>(null)
  const [erro, setErro] = useState<unknown>(null)
  if (inclusoes.length === 0) return null
  const prod = (sku: string) => produtos.find((p) => p.sku === sku)
  const pendentes = inclusoes.filter((i) => i.status === 'pendente')
  const respondidas = inclusoes.filter((i) => i.status !== 'pendente').sort((a, b) => (b.respondido_em ?? '').localeCompare(a.respondido_em ?? ''))
  const faltam = diasEntre(hoje(), pedido.data_embarque)
  const aceita = aceitaInclusao(pedido.status)

  async function responder(inc: Inclusao, aprovar: boolean) {
    setErro(null); setOcupado(inc.id)
    try {
      await responderInclusao(inc.id, aprovar, aprovar ? (caixas[inc.id] ?? inc.caixas) : null, aprovar ? null : motivo.trim())
      setRecusando(null); setMotivo(''); aoConcluir()
    } catch (e) { setErro(e) } finally { setOcupado(null) }
  }

  return (
    <section className={`cartao space-y-4 ${pendentes.length && podeResponder ? 'border-marca' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold"><PackagePlus size={18} className="text-tinta-3" aria-hidden /> Inclusões solicitadas pela França
            {pendentes.length > 0 && <Selo tom="marca">{pendentes.length} aguardando</Selo>}</h2>
          <p className="mt-0.5 text-sm text-tinta-3">
            {podeResponder ? 'Aprovada, a linha entra no pedido sem mudar a etapa: o PCP planeja e Operações recebe normalmente.' : 'O Supply aprova ou recusa cada inclusão; aprovada, ela entra no pedido destacada.'}
            {' '}Embarque em {faltam} dias.
          </p>
        </div>
        <LegendaInclusao />
      </div>

      {pendentes.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-linha">
          <table className="grade">
            <thead><tr><th>Produto</th><th className="num">Solicitado</th><th>Motivo da França</th><th>Solicitado em</th>{podeResponder && <th className="text-right">Resposta</th>}</tr></thead>
            <tbody>
              {pendentes.map((inc) => {
                const p = prod(inc.sku); const mult = p?.multiplo_caixa ?? 0; const cx = caixas[inc.id] ?? inc.caixas
                return (
                  <tr key={inc.id} className={fundoInclusao(inc.antecedencia_dias)}>
                    <td className="min-w-64">
                      <div className="font-medium text-tinta">{p?.descricao_br ?? inc.sku}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-tinta-3"><span className="font-mono">{inc.sku}</span><SeloInclusao dias={inc.antecedencia_dias} /></div>
                    </td>
                    <td className="num"><div className="font-semibold text-tinta">{fmtNum(inc.qtd)} {p?.unidade === 'Kg' ? 'kg' : 'UNID'}</div><div className="text-xs text-tinta-3">{inc.caixas} cx × {fmtNum(mult)} · {fmtEur((p?.preco_interco_eur ?? 0) * inc.qtd)}</div></td>
                    <td className="max-w-72 text-sm text-tinta-2">{inc.motivo}</td>
                    <td className="whitespace-nowrap text-xs text-tinta-3">{fmtDataHora(inc.solicitado_em)}</td>
                    {podeResponder && (
                      <td className="min-w-[23rem] text-right">
                        {recusando === inc.id ? (
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <input className="w-52 !py-1.5" autoFocus placeholder="Motivo da recusa (obrigatório)" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                            <button className="btn-secundario !py-1.5 text-erro hover:!border-erro/60" disabled={ocupado === inc.id || motivo.trim().length < 3} onClick={() => responder(inc, false)}>Recusar</button>
                            <button className="btn-fantasma !py-1.5" onClick={() => { setRecusando(null); setMotivo('') }}>Voltar</button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                            <label className="flex items-center gap-1.5 text-xs text-tinta-3">
                              <input type="number" min={1} step={1} className="w-16 !py-1.5 text-right" aria-label={`Caixas aprovadas de ${inc.sku}`} value={cx}
                                onChange={(e) => setCaixas((c) => ({ ...c, [inc.id]: Math.max(1, Math.trunc(Number(e.target.value) || 1)) }))} />
                              cx = <b className="text-tinta">{fmtNum(cx * mult)}</b>
                            </label>
                            <button className="btn-secundario !py-1.5 text-erro hover:!border-erro/60" disabled={ocupado === inc.id} onClick={() => setRecusando(inc.id)}><X size={15} aria-hidden /> Recusar</button>
                            <button className="btn-primario !py-1.5" disabled={ocupado === inc.id || !aceita} title={!aceita ? 'O pedido já passou da etapa que aceita inclusões' : ''} onClick={() => responder(inc, true)}><Check size={15} aria-hidden /> Aprovar</button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {erro ? <Erro erro={erro} /> : null}

      {respondidas.length > 0 && (
        <details className="text-sm" open={pendentes.length === 0}>
          <summary className="cursor-pointer font-medium text-tinta-2">Respondidas ({respondidas.length})</summary>
          <ul className="mt-2 divide-y divide-linha rounded-xl border border-linha">
            {respondidas.map((inc) => { const p = prod(inc.sku); return (
              <li key={inc.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
                <Selo tom={TOM_STATUS[inc.status]}>{ROTULO_STATUS_INCLUSAO[inc.status]}</Selo>
                <span className="min-w-0 flex-1"><span className="font-medium text-tinta">{p?.descricao_br ?? inc.sku}</span> <span className="font-mono text-xs text-tinta-3">{inc.sku}</span>
                  <span className="block text-xs text-tinta-3">{fmtNum(inc.qtd)} solicitado{inc.status === 'aprovada' && inc.qtd_aprovada !== null ? ` · ${fmtNum(inc.qtd_aprovada)} aprovado` : ''}{inc.resposta ? ` · ${inc.resposta}` : ''}</span></span>
                <SeloInclusao dias={inc.antecedencia_dias} />
                <span className="text-xs text-tinta-3">{inc.respondido_em ? fmtDataHora(inc.respondido_em) : ''}</span>
              </li>) })}
          </ul>
        </details>
      )}
    </section>
  )
}
