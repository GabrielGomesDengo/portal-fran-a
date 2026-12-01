import { useState, type ReactNode } from 'react'
import { t } from '../i18n/idioma'

export const CRIADOR = 'Gabriel Gomes'

/**
 * Marca d'água com o nome do criador do portal: discreta, atrás do conteúdo,
 * sem interferir em clique nem em leitura de tela.
 */
export function MarcaDagua() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 select-none overflow-hidden print:hidden">
      <span className="absolute bottom-28 right-6 -rotate-[8deg] whitespace-nowrap text-[clamp(36px,6vw,92px)] font-bold tracking-tight text-tinta/[0.05] md:bottom-20 md:right-12">
        {CRIADOR}
      </span>
    </div>
  )
}

/** Crédito por extenso (rodapé, menu do usuário, login). */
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
