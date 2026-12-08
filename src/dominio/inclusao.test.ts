import { describe, expect, it } from 'vitest'
import { aceitaInclusao, faixaInclusao, faixaMaisUrgente, inclusoesSemPlano } from './inclusao'

describe('faixa da inclusão', () => {
  it('segue as cores combinadas', () => {
    expect(faixaInclusao(45)).toBe('normal')
    expect(faixaInclusao(31)).toBe('normal')
    expect(faixaInclusao(30)).toBe('amarela')
    expect(faixaInclusao(20)).toBe('amarela')
    expect(faixaInclusao(19)).toBe('laranja')
    expect(faixaInclusao(15)).toBe('laranja')
    expect(faixaInclusao(14)).toBe('vermelha')
    expect(faixaInclusao(0)).toBe('vermelha')
  })
  it('lista usa a mais urgente', () => {
    expect(faixaMaisUrgente([]),).toBeNull()
    expect(faixaMaisUrgente([40, 22, 18])).toBe('laranja')
  })
})

describe('etapas', () => {
  it('aceita até o recebimento e para no packing list', () => {
    expect(aceitaInclusao('enviado')).toBe(true)
    expect(aceitaInclusao('em_recebimento')).toBe(true)
    expect(aceitaInclusao('packing_list')).toBe(false)
    expect(aceitaInclusao('rascunho')).toBe(false)
    expect(aceitaInclusao('cancelado')).toBe(false)
  })
  it('inclusão aprovada depois do plano fica para o PCP planejar', () => {
    const itens = [{ sku: 'A', inclusao_id: null }, { sku: 'B', inclusao_id: 7 }, { sku: 'C', inclusao_id: 8 }]
    expect(inclusoesSemPlano('plano_concluido', itens, new Set(['A', 'C']))).toEqual(['B'])
    expect(inclusoesSemPlano('em_planejamento_pcp', itens, new Set(['A']))).toEqual([])
  })
})
