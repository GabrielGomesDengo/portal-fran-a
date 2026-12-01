/** Arredonda a quantidade para múltiplos de caixa (sempre para cima; mínimo 1 caixa se > 0). */
export function arredondarParaCaixas(qtd: number, multiploCaixa: number): { qtd: number; caixas: number } {
  if (!multiploCaixa || multiploCaixa <= 0) return { qtd, caixas: qtd }
  if (qtd <= 0) return { qtd: 0, caixas: 0 }
  const caixas = Math.ceil(qtd / multiploCaixa)
  return { qtd: caixas * multiploCaixa, caixas }
}

/** Quantidade em caixas fechadas? (tolerância para múltiplos decimais, ex.: 2,5 kg). */
export function emCaixasFechadas(qtd: number, multiploCaixa: number | null | undefined): boolean {
  if (!multiploCaixa || multiploCaixa <= 0 || !(qtd > 0)) return false
  const caixas = qtd / multiploCaixa
  return Math.abs(caixas - Math.round(caixas)) < 1e-6
}

/** Quantidade de N caixas, sem erro de ponto flutuante (ex.: 3 × 0,1). */
export const qtdDeCaixas = (caixas: number, multiploCaixa: number) => Math.round(caixas * multiploCaixa * 1e6) / 1e6
