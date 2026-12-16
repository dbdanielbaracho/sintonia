import { useState, type FormEvent } from 'react';
import { useSession } from '../session';
import { GENDER_LABEL, type Gender } from '../api';

export default function Auth() {
  const { login, register } = useSession();
  const [mode, setMode] = useState<'welcome' | 'login' | 'register'>('welcome');
  const [form, setForm] = useState({ email: '', password: '', name: '', birthdate: '', gender: '' as Gender | '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') await login(form.email, form.password);
      else {
        if (!form.gender) throw new Error('Escolha seu gênero');
        await register(form);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'welcome')
    return (
      <div className="welcome">
        <div className="welcome-inner">
          <div className="welcome-logo">💞</div>
          <h1>sintonia</h1>
          <p>Deslize, dê match e converse com pessoas perto de você.</p>
          <button className="btn btn-primary" onClick={() => setMode('register')}>Criar conta</button>
          <button className="btn btn-ghost-light" onClick={() => setMode('login')}>Já tenho conta</button>
          <small>Somente maiores de 18 anos. Ao continuar você aceita os Termos e a Política de Privacidade.</small>
        </div>
      </div>
    );

  return (
    <div className="auth">
      <button className="link back" onClick={() => setMode('welcome')}>← Voltar</button>
      <h2>{mode === 'login' ? 'Entrar' : 'Criar conta'}</h2>
      <form onSubmit={submit} className="form">
        {mode === 'register' && (
          <>
            <label>Primeiro nome<input required maxLength={40} value={form.name} onChange={set('name')} /></label>
            <label>Data de nascimento<input required type="date" value={form.birthdate} onChange={set('birthdate')} /></label>
            <div className="field">
              <span>Eu sou</span>
              <div className="chips">
                {(Object.keys(GENDER_LABEL) as Gender[]).map((g) => (
                  <button type="button" key={g} className={form.gender === g ? 'chip on' : 'chip'} onClick={() => setForm({ ...form, gender: g })}>
                    {GENDER_LABEL[g]}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
        <label>E-mail<input required type="email" autoComplete="email" value={form.email} onChange={set('email')} /></label>
        <label>Senha<input required type="password" minLength={mode === 'register' ? 8 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={form.password} onChange={set('password')} /></label>
        {error && <p className="error">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Aguarde…' : mode === 'login' ? 'Entrar' : 'Continuar'}</button>
      </form>
      <button className="link" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
        {mode === 'login' ? 'Não tem conta? Cadastre-se' : 'Já tem conta? Entrar'}
      </button>
    </div>
  );
}
