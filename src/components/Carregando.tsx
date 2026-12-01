import { t } from '../i18n/idioma'
export function Carregando({ texto }: { texto?: string }) {
  return <p className="flex items-center gap-2 p-6 text-sm text-tinta-3" role="status"><span className="h-4 w-4 animate-spin rounded-full border-2 border-tinta/15 border-t-tinta" aria-hidden />{texto ?? t('Carregando…')}</p>
}
export function Erro({ erro }: { erro: unknown }) {
  const msg = erro instanceof Error ? erro.message : String(erro)
  return <p className="rounded-xl bg-erro-suave px-4 py-3 text-sm text-erro" role="alert">{msg}</p>
}
