import { useState, type ReactNode } from 'react'
import { t } from '../i18n/idioma'

export const CRIADOR = 'Gabriel Gomes'

/** Crédito do criador do portal: pequeno, no rodapé (à esquerda) e no login. */
export function Credito({ className = '' }: { className?: string }) {
  return <p className={`text-xs text-tinta-3 ${className}`}>{t('Portal criado por {nome}', { nome: CRIADOR })}</p>
}

/** Fotos oficiais que revezam a cada visita (com o enquadramento de cada uma). */
export const FOTOS_LOGIN = [
  { arquivo: 'login-1.jpg', posicao: 'center' },      // quebra-quebras vistos de cima
  { arquivo: 'login-2.jpg', posicao: 'center top' },  // caixa sortida
  { arquivo: 'login-3.jpg', posicao: 'center 35%' },  // caixa amarela
]
export const FOTOS_FAIXA = [
  { arquivo: 'banner-1.jpg', posicao: 'center' },
  { arquivo: 'banner-2.jpg', posicao: 'left center' },
  { arquivo: 'banner-3.jpg', posicao: 'center' },
]
/** Sorteia uma foto por visita (fixa enquanto a tela estiver aberta). */
export function useFotoDaVez<T>(lista: T[]): T {
  const [i] = useState(() => Math.floor(Math.random() * lista.length))
  return lista[i]
}

/**
 * Imagem oficial da marca (pasta public/marca). Se o arquivo ainda não existir,
 * nada aparece e o espaço segue com o visual padrão (amarelo Dengo).
 */
export function ImagemMarca({ arquivo, alt = '', className = '', posicao, children }: { arquivo: string; alt?: string; className?: string; posicao?: string; children?: ReactNode }) {
  const [ok, setOk] = useState(true)
  return (
    <>
      {ok && <img src={`/marca/${arquivo}`} alt={alt} onError={() => setOk(false)} className={className} style={posicao ? { objectPosition: posicao } : undefined} loading="lazy" decoding="async" />}
      {ok && children}
    </>
  )
}
