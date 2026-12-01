import { useState, type ReactNode } from 'react'
import { t } from '../i18n/idioma'

export const CRIADOR = 'Gabriel Gomes'

/** Crédito do criador do portal: pequeno, no rodapé (à esquerda) e no login. */
export function Credito({ className = '' }: { className?: string }) {
  return <p className={`text-xs text-tinta-3 ${className}`}>{t('Portal criado por {nome}', { nome: CRIADOR })}</p>
}

/**
 * Imagem oficial da marca (pasta public/marca). Se o arquivo ainda não existir,
 * nada aparece e o espaço segue com o visual padrão (amarelo Dengo).
 */
export function ImagemMarca({ arquivo, alt = '', className = '', children }: { arquivo: string; alt?: string; className?: string; children?: ReactNode }) {
  const [ok, setOk] = useState(true)
  return (
    <>
      {ok && <img src={`/marca/${arquivo}`} alt={alt} onError={() => setOk(false)} className={className} loading="lazy" decoding="async" />}
      {ok && children}
    </>
  )
}
