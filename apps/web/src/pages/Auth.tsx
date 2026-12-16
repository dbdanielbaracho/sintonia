import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '../session';
import { api, GENDER_LABEL, type Gender } from '../api';

type Mode = 'welcome' | 'login' | 'register' | 'forgot' | 'social';
interface AuthConfig { google: { clientId: string } | null; apple: boolean; facebook: { appId: string } | null; passwordReset: boolean }

declare global { interface Window { google?: any; FB?: any; fbAsyncInit?: () => void } }

function loadFacebook(appId: string): Promise<void> {
  if (window.FB) return Promise.resolve();
  return new Promise((resolve, reject) => {
    window.fbAsyncInit = () => { window.FB.init({ appId, version: 'v26.0', cookie: false, xfbml: false }); resolve(); };
    const s = document.createElement('script');
    s.src = 'https://connect.facebook.net/pt_BR/sdk.js';
    s.async = true;
    s.onerror = reject;
    document.head.appendChild(s);
  });
}

function FacebookButton({ appId, onToken, light }: { appId: string; onToken: (t: string) => void; light?: boolean }) {
  useEffect(() => { loadFacebook(appId).catch(() => {}); }, [appId]);
  const click = async () => {
    await loadFacebook(appId);
    window.FB.login((r: any) => { if (r.authResponse?.accessToken) onToken(r.authResponse.accessToken); }, { scope: 'public_profile,email' });
  };
  return (
    <button type="button" className={light ? 'btn btn-facebook' : 'btn btn-facebook'} onClick={click}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.5h-1.3c-1.2 0-1.6.8-1.6 1.6V12h2.8l-.4 2.9h-2.4v7A10 10 0 0 0 22 12z"/></svg>
      Continuar com Facebook
    </button>
  );
}

function loadGoogle(): Promise<void> {
  if (window.google?.accounts) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = reject;
    document.head.appendChild(s);
  });
}

function GoogleButton({ clientId, onToken }: { clientId: string; onToken: (t: string) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const cb = useRef(onToken);
  cb.current = onToken;
  useEffect(() => {
    loadGoogle().then(() => {
      window.google.accounts.id.initialize({ client_id: clientId, callback: (r: any) => cb.current(r.credential) });
      if (el.current) window.google.accounts.id.renderButton(el.current, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', locale: 'pt-BR', width: 300 });
    }).catch(() => {});
  }, [clientId]);
  return <div ref={el} className="google-btn" />;
}

function GenderPicker({ value, onChange }: { value: Gender | ''; onChange: (g: Gender) => void }) {
  return (
    <div className="field">
      <span>Eu sou</span>
      <div className="chips">
        {(Object.keys(GENDER_LABEL) as Gender[]).map((g) => (
          <button type="button" key={g} className={value === g ? 'chip on' : 'chip'} onClick={() => onChange(g)}>{GENDER_LABEL[g]}</button>
        ))}
      </div>
    </div>
  );
}

function TermsCheck({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="switch terms">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>Tenho 18 anos ou mais e aceito os <Link to="/termos" target="_blank">Termos de Uso</Link> e a <Link to="/privacidade" target="_blank">Política de Privacidade</Link>.</span>
    </label>
  );
}

export default function Auth() {
  const { login, register, social, completeSocial } = useSession();
  const [mode, setMode] = useState<Mode>('welcome');
  const [cfg, setCfg] = useState<AuthConfig | null>(null);
  const [form, setForm] = useState({ email: '', password: '', name: '', birthdate: '', gender: '' as Gender | '', terms: false });
  const [signupToken, setSignupToken] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: 'email' | 'password' | 'name' | 'birthdate') => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  useEffect(() => { api<AuthConfig>('/auth/config').then(setCfg).catch(() => {}); }, []);

  const run = async (fn: () => Promise<void>) => {
    setError(''); setInfo(''); setBusy(true);
    try { await fn(); } catch (err: any) { setError(err.message); } finally { setBusy(false); }
  };

  const onFacebook = (token: string) => run(async () => {
    const r = await social('facebook', token);
    if (r) { setSignupToken(r.signupToken); setForm((f) => ({ ...f, name: r.suggestedName ?? f.name })); setMode('social'); }
  });

  const onGoogle = (token: string) => run(async () => {
    const r = await social('google', token);
    if (r) { setSignupToken(r.signupToken); setForm((f) => ({ ...f, name: r.suggestedName ?? f.name })); setMode('social'); }
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (mode === 'login') return login(form.email, form.password);
      if (mode === 'forgot') {
        await api('/auth/forgot-password', { body: { email: form.email } });
        setInfo('Se existir uma conta com esse e-mail, enviamos um link para criar uma nova senha. Confira também o spam.');
        return;
      }
      if (!form.gender) throw new Error('Escolha seu gênero');
      if (!form.terms) throw new Error('Aceite os Termos de Uso e a Política de Privacidade para continuar');
      const base = { name: form.name, birthdate: form.birthdate, gender: form.gender, acceptTerms: true };
      if (mode === 'social') return completeSocial({ ...base, signupToken });
      return register({ ...base, email: form.email, password: form.password });
    });
  };

  if (mode === 'welcome')
    return (
      <div className="welcome">
        <div className="welcome-inner">
          <div className="welcome-logo">💞</div>
          <h1>sintonia</h1>
          <p>Deslize, dê match e converse com pessoas perto de você.</p>
          {cfg?.google && <GoogleButton clientId={cfg.google.clientId} onToken={onGoogle} />}
          {cfg?.facebook && <FacebookButton appId={cfg.facebook.appId} onToken={onFacebook} light />}
          <button className="btn btn-primary" onClick={() => setMode('register')}>Criar conta com e-mail</button>
          <button className="btn btn-ghost-light" onClick={() => setMode('login')}>Já tenho conta</button>
          {error && <p className="error light">{error}</p>}
          <small>Somente maiores de 18 anos. <Link to="/termos">Termos de Uso</Link> · <Link to="/privacidade">Privacidade</Link></small>
        </div>
      </div>
    );

  const title = { login: 'Entrar', register: 'Criar conta', forgot: 'Esqueci minha senha', social: 'Complete seu cadastro' }[mode];

  return (
    <div className="auth">
      <button className="link back" onClick={() => { setMode('welcome'); setError(''); setInfo(''); }}>← Voltar</button>
      <h2>{title}</h2>
      {mode === 'forgot' && <p className="muted">Digite o e-mail da sua conta e enviaremos um link para criar uma nova senha.</p>}
      {mode === 'social' && <p className="muted">Falta pouco! Só precisamos de mais alguns dados.</p>}
      <form onSubmit={submit} className="form">
        {(mode === 'register' || mode === 'social') && (
          <>
            <label>Primeiro nome<input required maxLength={40} value={form.name} onChange={set('name')} /></label>
            <label>Data de nascimento<input required type="date" value={form.birthdate} onChange={set('birthdate')} /></label>
            <GenderPicker value={form.gender} onChange={(gender) => setForm({ ...form, gender })} />
          </>
        )}
        {mode !== 'social' && <label>E-mail<input required type="email" autoComplete="email" value={form.email} onChange={set('email')} /></label>}
        {(mode === 'login' || mode === 'register') && (
          <label>Senha<input required type="password" minLength={mode === 'register' ? 8 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={form.password} onChange={set('password')} /></label>
        )}
        {(mode === 'register' || mode === 'social') && <TermsCheck checked={form.terms} onChange={(terms) => setForm({ ...form, terms })} />}
        {error && <p className="error">{error}</p>}
        {info && <p className="ok">{info}</p>}
        <button className="btn btn-primary" disabled={busy}>
          {busy ? 'Aguarde…' : mode === 'login' ? 'Entrar' : mode === 'forgot' ? 'Enviar link' : 'Continuar'}
        </button>
      </form>
      {mode === 'login' && cfg?.passwordReset && <button className="link" onClick={() => setMode('forgot')}>Esqueci minha senha</button>}
      {(mode === 'login' || mode === 'register') && (
        <button className="link" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
          {mode === 'login' ? 'Não tem conta? Cadastre-se' : 'Já tem conta? Entrar'}
        </button>
      )}
      {(mode === 'login' || mode === 'register') && cfg?.google && (
        <><p className="muted center">ou</p><div className="center-box"><GoogleButton clientId={cfg.google.clientId} onToken={onGoogle} /></div></>
      )}
      {(mode === 'login' || mode === 'register') && cfg?.facebook && <FacebookButton appId={cfg.facebook.appId} onToken={onFacebook} />}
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
