import { useState, type FormEvent } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { Erro } from '../components/Carregando'
import { Logo } from '../components/Logo'
import { Credito, FOTOS_LOGIN, useFotoDaVez } from '../components/Marca'
import { t } from '../i18n/idioma'
import { SeletorIdioma } from '../i18n/contexto'

export function Entrar() {
  const { entrar, cadastrar } = useAuth()
  const [modo, setModo] = useState<'entrar' | 'cadastrar'>('entrar')
  const [nome, setNome] = useState(''); const [email, setEmail] = useState(''); const [senha, setSenha] = useState('')
  const [erro, setErro] = useState<unknown>(null); const [aviso, setAviso] = useState(''); const [ocupado, setOcupado] = useState(false)
  const [verSenha, setVerSenha] = useState(false)
  const [foto, setFoto] = useState(true)
  const fotoLogin = useFotoDaVez(FOTOS_LOGIN)

  async function enviar(e: FormEvent) {
    e.preventDefault(); setErro(null); setAviso(''); setOcupado(true)
    try {
      if (modo === 'entrar') await entrar(email, senha)
      else {
        const r = await cadastrar(nome, email, senha)
        if (r.precisaConfirmar) setAviso(t('Cadastro feito. Confirme o e-mail e peça ao administrador para liberar seu perfil.'))
      }
    } catch (err) { setErro(err) } finally { setOcupado(false) }
  }

  return (
    <div className="relative grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      {/* Marca */}
      <aside className={`relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-12 ${foto ? 'bg-tinta' : 'bg-marca'}`}>
        {/* Foto oficial da Dengo (public/marca/login.jpg). Sem ela, o painel fica amarelo. */}
        {foto && <>
          <img src={`/marca/${fotoLogin.arquivo}`} alt="" onError={() => setFoto(false)} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: fotoLogin.posicao }} decoding="async" />
          <span className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-black/10" aria-hidden />
        </>}
        {!foto && <>
          <span className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-white/25" aria-hidden />
          <span className="pointer-events-none absolute -right-10 top-24 h-40 w-40 rounded-full bg-white/15" aria-hidden />
        </>}
        <span className="relative"><Logo tamanho={64} className="shadow-lg" /></span>
        <div className="relative max-w-md">
          <span className={`mb-5 block h-1 w-14 rounded-full ${foto ? 'bg-marca' : 'bg-tinta'}`} aria-hidden />
          <p className={`text-4xl font-semibold leading-tight tracking-tight ${foto ? 'text-white' : 'text-tinta'}`}>{t('Pedidos da França, do pedido ao embarque, num só lugar.')}</p>
          <p className={`mt-4 text-base ${foto ? 'text-white/80' : 'text-tinta/75'}`}>{t('Acompanhe cada etapa: análise, produção, documentos e chegada.')}</p>
          <div className="mt-10 space-y-1">
            <p className={`text-sm ${foto ? 'text-white/75' : 'text-tinta/70'}`}>Dengo Chocolates · Dengo Europe</p>
            <Credito className={foto ? '!text-white/60' : '!text-tinta/60'} />
          </div>
        </div>
      </aside>

      {/* Formulário */}
      <main className="relative z-[1] flex flex-col px-6 py-8 sm:px-10">
        <div className="flex items-center justify-between">
          <span className="lg:hidden"><Logo tamanho={40} /></span>
          <span className="ml-auto"><SeletorIdioma /></span>
        </div>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <h1 className="text-2xl font-semibold tracking-tight text-tinta">{modo === 'entrar' ? t('Entrar no portal') : t('Criar conta')}</h1>
          <p className="mt-1 text-sm text-tinta-2">{t('Portal de Pedidos França')}</p>
          <form onSubmit={enviar} className="mt-8 space-y-4">
            {modo === 'cadastrar' && <label className="block"><span className="mb-1.5 block text-sm font-medium text-tinta">{t('Nome')}</span><input className="w-full !py-2.5" value={nome} onChange={(e) => setNome(e.target.value)} required autoComplete="name" /></label>}
            <label className="block"><span className="mb-1.5 block text-sm font-medium text-tinta">E-mail</span><input className="w-full !py-2.5" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="nome@dengo.com" /></label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-tinta">{t('Senha')}</span>
              <span className="relative block">
                <input className="w-full !py-2.5 !pr-11" type={verSenha ? 'text' : 'password'} value={senha} onChange={(e) => setSenha(e.target.value)} required minLength={8} autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'} />
                <button type="button" onClick={() => setVerSenha(!verSenha)} className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-tinta-3 hover:text-tinta" aria-label={verSenha ? t('Ocultar senha') : t('Mostrar senha')}>
                  {verSenha ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />}
                </button>
              </span>
              {modo === 'cadastrar' && <span className="mt-1 block text-xs text-tinta-3">{t('Mínimo de 8 caracteres.')}</span>}
            </label>
            {erro ? <Erro erro={erro} /> : null}
            {aviso && <p className="rounded-xl bg-ok-suave px-4 py-3 text-sm text-ok">{aviso}</p>}
            <button className="btn-primario w-full !py-2.5 text-base" disabled={ocupado}>{ocupado ? t('Aguarde…') : modo === 'entrar' ? t('Entrar') : t('Criar conta')}</button>
          </form>
          <p className="mt-6 text-center text-sm text-tinta-2">
            {modo === 'entrar' ? t('Primeiro acesso?') : t('Já tem conta?')}{' '}
            <button type="button" className="font-semibold text-tinta underline-offset-2 hover:underline" onClick={() => setModo(modo === 'entrar' ? 'cadastrar' : 'entrar')}>{modo === 'entrar' ? t('Criar conta') : t('Entrar')}</button>
          </p>
          <Credito className="mt-10 text-center lg:hidden" />
        </div>
      </main>
    </div>
  )
}
