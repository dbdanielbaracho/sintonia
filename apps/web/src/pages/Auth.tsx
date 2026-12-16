// Entrada igual ao Tinder: Google, Facebook, Apple ou número de celular — sem senha.
// "Problemas para entrar?" manda um código para o e-mail da conta. O perfil é preenchido depois (Onboarding).
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '../session';
import { api } from '../api';

type Mode = 'welcome' | 'phone' | 'code' | 'email' | 'forgot' | 'trouble';
export interface AuthConfig {
  phone: boolean; google: { clientId: string } | null; apple: boolean; facebook: { appId: string } | null; email: boolean; emailCode: boolean; passwordReset: boolean;
}

declare global { interface Window { google?: any; FB?: any; fbAsyncInit?: () => void } }

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.async = true; s.onload = () => resolve(); s.onerror = reject;
    document.head.appendChild(s);
  });
}

function GoogleButton({ clientId, onToken }: { clientId: string; onToken: (t: string) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const cb = useRef(onToken);
  cb.current = onToken;
  useEffect(() => {
    (window.google?.accounts ? Promise.resolve() : loadScript('https://accounts.google.com/gsi/client?hl=pt-BR')).then(() => {
      window.google.accounts.id.initialize({ client_id: clientId, callback: (r: any) => cb.current(r.credential) });
      if (el.current) window.google.accounts.id.renderButton(el.current, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', locale: 'pt-BR', width: 320 });
    }).catch(() => {});
  }, [clientId]);
  return <div ref={el} className="google-btn" />;
}

let fbReady: Promise<void> | null = null;
function loadFacebook(appId: string) {
  fbReady ??= new Promise<void>((resolve, reject) => {
    window.fbAsyncInit = () => { window.FB.init({ appId, version: 'v26.0', cookie: false, xfbml: false }); resolve(); };
    loadScript('https://connect.facebook.net/pt_BR/sdk.js').catch(reject);
  });
  return fbReady;
}

const FbIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.5h-1.3c-1.2 0-1.6.8-1.6 1.6V12h2.8l-.4 2.9h-2.4v7A10 10 0 0 0 22 12z" /></svg>
);

// Formata para E.164; o padrão é Brasil (+55)
export function toE164(raw: string, ddi: string) {
  const digits = raw.replace(/\D/g, '');
  return raw.trim().startsWith('+') ? `+${digits}` : `${ddi}${digits}`;
}

export const DDIS: [string, string][] = [['+55', '🇧🇷 +55'], ['+351', '🇵🇹 +351'], ['+1', '🇺🇸 +1'], ['+54', '🇦🇷 +54'], ['+34', '🇪🇸 +34']];

// Telas de número + código, usadas na entrada e no passo "confirme seu celular"
export function PhoneVerify({ startPath, verifyPath, onDone, title }: { startPath: string; verifyPath: string; onDone: (d: any) => void; title?: string }) {
  const [step, setStep] = useState<'number' | 'code'>('number');
  const [ddi, setDdi] = useState('+55');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  useEffect(() => { if (wait > 0) { const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); } }, [wait]);
  const full = toE164(phone, ddi);
  const run = async (fn: () => Promise<void>) => { setError(''); setBusy(true); try { await fn(); } catch (e: any) { setError(e.message); } finally { setBusy(false); } };
  const send = () => run(async () => { await api(startPath, { body: { phone: full } }); setCode(''); setWait(30); setStep('code'); });

  if (step === 'number')
    return (
      <>
        <h2>{title ?? 'Qual é o seu número?'}</h2>
        <p className="muted">Vamos enviar um código por SMS para confirmar que é você. Seu número não aparece no perfil.</p>
        <form className="form" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <div className="row">
            <select className="ddi" value={ddi} onChange={(e) => setDdi(e.target.value)} aria-label="Código do país">
              {DDIS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <input required inputMode="tel" autoComplete="tel-national" placeholder="11 99999-8888" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary" disabled={busy || phone.replace(/\D/g, '').length < 8}>{busy ? 'Enviando…' : 'Continuar'}</button>
        </form>
      </>
    );
  return (
    <>
      <h2>Digite o código</h2>
      <p className="muted">Enviamos um código para {full}. <button className="link inline" onClick={() => setStep('number')}>Trocar número</button></p>
      <form className="form" onSubmit={(e) => { e.preventDefault(); run(async () => onDone(await api(verifyPath, { body: { phone: full, code } }))); }}>
        <input className="otp" required inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
        {error && <p className="error">{error}</p>}
        <button className="btn btn-primary" disabled={busy || code.length < 4}>{busy ? 'Confirmando…' : 'Continuar'}</button>
      </form>
      <button className="link" disabled={wait > 0 || busy} onClick={send}>{wait > 0 ? `Reenviar código em ${wait}s` : 'Reenviar código'}</button>
    </>
  );
}

// E-mail + código de 6 dígitos: "Problemas para entrar?" e o passo "Qual é o seu e-mail?" do cadastro
export function EmailVerify({ startPath, verifyPath, onDone, title, hint, login }: { startPath: string; verifyPath: string; onDone: (d: any) => void; title: string; hint: string; login?: boolean }) {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  useEffect(() => { if (wait > 0) { const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); } }, [wait]);
  const run = async (fn: () => Promise<void>) => { setError(''); setBusy(true); try { await fn(); } catch (e: any) { setError(e.message); } finally { setBusy(false); } };
  const send = () => run(async () => { await api(startPath, { body: { email: email.trim() } }); setCode(''); setWait(30); setStep('code'); });

  if (step === 'email')
    return (
      <>
        <h2>{title}</h2>
        <p className="muted">{hint}</p>
        <form className="form" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <input required type="email" autoComplete="email" placeholder="seu@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary" disabled={busy || !email.includes('@')}>{busy ? 'Enviando…' : 'Enviar código'}</button>
        </form>
      </>
    );
  return (
    <>
      <h2>Digite o código</h2>
      <p className="muted">{login ? `Se houver uma conta com ${email.trim()}, enviamos` : `Enviamos para ${email.trim()}`} um código de 6 dígitos. Confira também o spam. <button className="link inline" onClick={() => setStep('email')}>Trocar e-mail</button></p>
      <form className="form" onSubmit={(e) => { e.preventDefault(); run(async () => onDone(await api(verifyPath, { body: { email: email.trim(), code } }))); }}>
        <input className="otp" required inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
        {error && <p className="error">{error}</p>}
        <button className="btn btn-primary" disabled={busy || code.length < 6}>{busy ? 'Confirmando…' : 'Continuar'}</button>
      </form>
      <button className="link" disabled={wait > 0 || busy} onClick={send}>{wait > 0 ? `Reenviar código em ${wait}s` : 'Reenviar código'}</button>
    </>
  );
}

export default function Auth() {
  const { login, register, acceptSession } = useSession();
  const [mode, setMode] = useState<Mode>('welcome');
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [cfg, setCfg] = useState<AuthConfig | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { api<AuthConfig>('/auth/config').then(setCfg).catch(() => {}); }, []);
  useEffect(() => { if (cfg?.facebook) loadFacebook(cfg.facebook.appId).catch(() => {}); }, [cfg?.facebook]);

  const run = async (fn: () => Promise<void>) => {
    setError(''); setInfo(''); setBusy(true);
    try { await fn(); } catch (err: any) { setError(err.message); } finally { setBusy(false); }
  };
  const go = (m: Mode) => { setMode(m); setError(''); setInfo(''); };

  const onGoogle = (idToken: string) => run(async () => acceptSession(await api('/auth/google', { body: { idToken } })));
  const onFacebook = () => run(async () => {
    await loadFacebook(cfg!.facebook!.appId);
    const token = await new Promise<string | null>((res) =>
      window.FB.login((r: any) => res(r.authResponse?.accessToken ?? null), { scope: 'public_profile,email' }));
    if (token) acceptSession(await api('/auth/facebook', { body: { accessToken: token } }));
  });

  const submitEmail = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (mode === 'forgot') {
        await api('/auth/forgot-password', { body: { email } });
        setInfo('Se existir uma conta com esse e-mail, enviamos um link para criar uma nova senha. Confira também o spam.');
        return;
      }
      if (tab === 'login') await login(email, password);
      else {
        if (password.length < 8) throw new Error('A senha precisa ter pelo menos 8 caracteres');
        if (password !== password2) throw new Error('As senhas não são iguais. Digite a mesma senha nos dois campos.');
        await register({ email, password });
      }
    });
  };

  const legal = (
    <small className="legal-note">
      Ao continuar, você concorda com nossos <Link to="/termos">Termos</Link>. Saiba como tratamos seus dados na nossa <Link to="/privacidade">Política de Privacidade</Link>.
    </small>
  );

  if (mode === 'welcome')
    return (
      <div className="welcome">
        <div className="welcome-inner">
          <div className="welcome-logo">💞</div>
          <h1>sintonia</h1>
          <p>Deslize, dê match e converse com pessoas perto de você.</p>
          {legal}
          {cfg?.google && <GoogleButton clientId={cfg.google.clientId} onToken={onGoogle} />}
          {cfg?.facebook && <button className="btn btn-facebook" disabled={busy} onClick={onFacebook}><FbIcon /> Continuar com Facebook</button>}
          {cfg?.phone && <button className="btn btn-white" onClick={() => go('phone')}>📱 Continuar com número de celular</button>}
          {cfg?.email && <button className="btn btn-ghost-light" onClick={() => go('email')}>✉️ E-mail e senha (ambiente de testes)</button>}
          {error && <p className="error light">{error}</p>}
          {cfg?.emailCode && <button className="link light" onClick={() => go('trouble')}>Problemas para entrar?</button>}
        </div>
      </div>
    );

  return (
    <div className="auth">
      <button className="link back" onClick={() => go(mode === 'forgot' ? 'email' : 'welcome')}>← Voltar</button>
      {mode === 'phone' && <PhoneVerify startPath="/auth/phone/start" verifyPath="/auth/phone/verify" onDone={acceptSession} />}
      {mode === 'trouble' && (
        <EmailVerify login startPath="/auth/email/start" verifyPath="/auth/email/verify" onDone={acceptSession}
          title="Entrar com e-mail" hint="Digite o e-mail da sua conta. Vamos mandar um código para você entrar — sem senha." />
      )}
      {(mode === 'email' || mode === 'forgot') && (
        <>
          {mode === 'email' ? (
            <div className="segmented">
              <button className={tab === 'login' ? 'on' : ''} onClick={() => setTab('login')}>Entrar</button>
              <button className={tab === 'register' ? 'on' : ''} onClick={() => setTab('register')}>Criar conta</button>
            </div>
          ) : <><h2>Esqueci minha senha</h2><p className="muted">Enviaremos um link para criar uma nova senha.</p></>}
          <form className="form" onSubmit={submitEmail}>
            <label>E-mail<input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            {mode === 'email' && (
              <>
                <label>Senha<input required type={showPwd ? 'text' : 'password'} minLength={tab === 'register' ? 8 : 1} autoComplete={tab === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
                {tab === 'register' && (
                  <label>Repita a senha<input required type={showPwd ? 'text' : 'password'} minLength={8} autoComplete="new-password" value={password2} onChange={(e) => setPassword2(e.target.value)} /></label>
                )}
                {tab === 'register' && password2 && password !== password2 && <small className="error">As senhas não são iguais</small>}
                <label className="switch"><input type="checkbox" checked={showPwd} onChange={(e) => setShowPwd(e.target.checked)} /> Mostrar senha</label>
              </>
            )}
            {error && <p className="error">{error}</p>}
            {info && <p className="ok">{info}</p>}
            <button className="btn btn-primary" disabled={busy}>{busy ? 'Aguarde…' : mode === 'forgot' ? 'Enviar link' : tab === 'login' ? 'Entrar' : 'Criar conta'}</button>
          </form>
          {mode === 'email' && tab === 'login' && cfg?.passwordReset && <button className="link" onClick={() => go('forgot')}>Esqueci minha senha</button>}
          {mode === 'email' && tab === 'register' && legal}
        </>
      )}
    </div>
  );
}

export function ResetPassword() {
  const { acceptSession } = useSession();
  const token = new URLSearchParams(window.location.search).get('token') ?? '';
  const [pwd, setPwd] = useState('');
  const [pwd2, setPwd2] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pwd !== pwd2) return setError('As senhas não são iguais');
    setBusy(true); setError('');
    try {
      acceptSession(await api('/auth/reset-password', { body: { token, password: pwd } }));
      window.history.replaceState(null, '', '/');
    } catch (err: any) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <div className="auth">
      <Link className="link back" to="/">← Início</Link>
      <h2>Criar nova senha</h2>
      {!token ? <p className="error">Link inválido. Peça um novo em "Esqueci minha senha".</p> : (
        <form className="form" onSubmit={submit}>
          <label>Nova senha<input type="password" required minLength={8} autoComplete="new-password" value={pwd} onChange={(e) => setPwd(e.target.value)} /></label>
          <label>Repita a nova senha<input type="password" required minLength={8} autoComplete="new-password" value={pwd2} onChange={(e) => setPwd2(e.target.value)} /></label>
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar e entrar'}</button>
        </form>
      )}
    </div>
  );
}
