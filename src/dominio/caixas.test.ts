import { expect, it } from 'vitest'
import { arredondarParaCaixas } from './caixas'
it('arredonda para cima em múltiplos de caixa', () => {
  expect(arredondarParaCaixas(100, 18)).toEqual({ qtd: 108, caixas: 6 })
  expect(arredondarParaCaixas(108, 18)).toEqual({ qtd: 108, caixas: 6 })
  expect(arredondarParaCaixas(0, 18)).toEqual({ qtd: 0, caixas: 0 })
  expect(arredondarParaCaixas(7, 0)).toEqual({ qtd: 7, caixas: 7 })
})

import { emCaixasFechadas, qtdDeCaixas } from './caixas'
it('só aceita caixas fechadas', () => {
  expect(emCaixasFechadas(108, 18)).toBe(true)
  expect(emCaixasFechadas(100, 18)).toBe(false)
  expect(emCaixasFechadas(7.5, 2.5)).toBe(true)
  expect(emCaixasFechadas(qtdDeCaixas(3, 0.1), 0.1)).toBe(true)
  expect(emCaixasFechadas(10, null)).toBe(false)
  expect(emCaixasFechadas(0, 18)).toBe(false)
  expect(qtdDeCaixas(3, 0.1)).toBe(0.3)
})
