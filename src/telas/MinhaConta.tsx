import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { Erro } from '../components/Carregando'
import { ROTULO_PERFIL } from '../tipos/dominio'
import { t } from '../i18n/idioma'
import { KeyRound } from 'lucide-react'
import { CabecalhoPagina, Selo } from '../components/ui'

export function MinhaConta() {
  const { perfil, user } = useAuth()
  const [senha, setSenha] = useState(''); const [confirma, setConfirma] = useState('')
  const [erro, setErro] = useState<unknown>(null); const [ok, setOk] = useState(false); const [ocupado, setOcupado] = useState(false)
  async function trocar(e: FormEvent) {
    e.preventDefault(); setErro(null); setOk(false)
    if (senha !== confirma) { setErro(new Error(t('As senhas não conferem.'))); return }
    setOcupado(true)
    try { const { error } = await supabase.auth.updateUser({ password: senha }); if (error) throw error; setOk(true); setSenha(''); setConfirma('') }
    catch (err) { setErro(err) } finally { setOcupado(false) }
  }
  const nome = perfil?.nome ?? ''
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <CabecalhoPagina titulo={t('Minha conta')} />
      <section className="cartao flex items-center gap-4">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-tinta text-lg font-semibold text-white">{nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')}</span>
        <div className="min-w-0">
          <p className="text-lg font-semibold text-tinta">{nome}</p>
          <p className="truncate text-sm text-tinta-2">{user?.email}</p>
          {perfil && <Selo className="mt-1">{t(ROTULO_PERFIL[perfil.perfil])}</Selo>}
        </div>
      </section>
      <form onSubmit={trocar} className="cartao space-y-4">
        <h2 className="flex items-center gap-2 text-base font-semibold"><KeyRound size={17} className="text-tinta-3" aria-hidden /> {t('Trocar senha')}</h2>
        <label className="block"><span className="mb-1.5 block text-sm font-medium">{t('Nova senha')}</span><input type="password" className="w-full" minLength={8} value={senha} onChange={(e) => setSenha(e.target.value)} required autoComplete="new-password" /></label>
        <label className="block"><span className="mb-1.5 block text-sm font-medium">{t('Confirmar')}</span><input type="password" className="w-full" minLength={8} value={confirma} onChange={(e) => setConfirma(e.target.value)} required autoComplete="new-password" /></label>
        {erro ? <Erro erro={erro} /> : null}
        {ok && <p className="rounded-xl bg-ok-suave px-4 py-3 text-sm text-ok">{t('Senha alterada.')}</p>}
        <button className="btn-primario" disabled={ocupado}>{t('Salvar nova senha')}</button>
      </form>
    </div>
  )
}
