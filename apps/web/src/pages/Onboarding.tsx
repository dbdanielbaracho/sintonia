// Passo a passo do cadastro, na ordem do Tinder: celular → e-mail → regras da casa → nome → aniversário → gênero →
// quem você quer ver → o que procura → distância → interesses → fotos → localização.
import { useState } from 'react';
import { useSession } from '../session';
import { api, GENDER_LABEL, GOALS, type Gender, type Goal, type Me } from '../api';
import PhotoManager from '../components/PhotoManager';
import { INTEREST_OPTIONS, detectLocation } from '../components/ProfileFields';
import { EmailVerify, PhoneVerify } from './Auth';
import CityFallback from '../components/CityFallback';
import { useCatalog } from '../hooks/useCatalog';

const ORDER = ['phone', 'email', 'rules', 'name', 'birthdate', 'gender', 'showMe', 'goal', 'distance', 'interests', 'photos', 'location'] as const;
type Step = (typeof ORDER)[number];
const OPTIONAL: Step[] = ['goal', 'distance', 'interests'];

const RULES = [
  ['Seja você mesmo.', 'Use fotos, idade e bio verdadeiras.'],
  ['Cuide da sua segurança.', 'Não compartilhe dados pessoais rápido demais e marque encontros em lugares públicos.'],
  ['Pegue leve.', 'Respeite todo mundo e trate os outros como você gostaria de ser tratado.'],
  ['Seja proativo.', 'Denuncie qualquer comportamento inadequado.'],
];

export default function Onboarding() {
  const catalog = useCatalog();
  const { me, setMe, logout } = useSession();
  // Começa no primeiro passo obrigatório que falta; os opcionais aparecem uma vez no meio do caminho.
  const firstMissing = ORDER.findIndex((s) => me!.missingSteps.includes(s));
  const [idx, setIdx] = useState(firstMissing < 0 ? ORDER.length - 1 : firstMissing);
  const [name, setName] = useState(me?.name ?? '');
  const [birth, setBirth] = useState({ d: '', m: '', y: '' });
  const [gender, setGender] = useState<Gender | ''>((me?.gender as Gender) ?? '');
  const [showMe, setShowMe] = useState<'man' | 'woman' | 'everyone' | ''>('');
  const [goal, setGoal] = useState<Goal | null>(me?.relationshipGoal ?? null);
  const [distance, setDistance] = useState(me?.maxDistanceKm ?? 50);
  const [interests, setInterests] = useState<string[]>(me?.interests ?? []);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!me) return null;

  const step = ORDER[idx];
  const needed = (s: Step) => me.missingSteps.includes(s) || OPTIONAL.includes(s);
  const next = (updated?: Me) => {
    const m = updated ?? me;
    let i = idx + 1;
    while (i < ORDER.length && !(m.missingSteps.includes(ORDER[i]) || OPTIONAL.includes(ORDER[i]))) i++;
    setIdx(Math.min(i, ORDER.length - 1));
    setError('');
  };
  const save = async (body: object) => {
    setBusy(true); setError('');
    try { const m = await api<Me>('/me', { method: 'PATCH', body }); setMe(m); next(m); }
    catch (e: any) { setError(e.message); if (e.code === 'underage') setTimeout(logout, 4000); }
    finally { setBusy(false); }
  };
  const visible = ORDER.filter(needed);
  const progress = Math.max(visible.indexOf(step), 0) / Math.max(visible.length - 1, 1);

  const birthIso = birth.y.length === 4 && birth.m && birth.d ? `${birth.y}-${birth.m.padStart(2, '0')}-${birth.d.padStart(2, '0')}` : '';
  const ageNow = (() => {
    if (!birthIso) return null;
    const b = new Date(birthIso + 'T00:00:00'); if (Number.isNaN(b.getTime())) return null;
    const n = new Date(); let a = n.getFullYear() - b.getFullYear();
    if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
    return a;
  })();

  return (
    <div className="onboarding">
      <div className="progress"><span style={{ width: `${Math.round(progress * 100)}%` }} /></div>
      {idx > 0 && step !== 'phone' && step !== 'email' && step !== 'rules' && (
        <button className="link back" onClick={() => { let i = idx - 1; while (i > 0 && !needed(ORDER[i])) i--; setIdx(i); }}>←</button>
      )}

      {step === 'phone' && (
        <PhoneVerify title="Confirme seu celular" startPath="/me/phone/start" verifyPath="/me/phone/verify" onDone={(m: Me) => { setMe(m); next(m); }} />
      )}

      {step === 'email' && (
        <EmailVerify title="Qual é o seu e-mail?" startPath="/me/email/start" verifyPath="/me/email/verify" onDone={(m: Me) => { setMe(m); next(m); }}
          hint="Não perca o acesso à sua conta: confirme seu e-mail. Ele não aparece no perfil." />
      )}

      {step === 'rules' && (
        <>
          <div className="big-emoji">💞</div>
          <h2>Boas-vindas ao Sintonia.</h2>
          <p className="muted">Siga estas regras da casa.</p>
          <ul className="rules">{RULES.map(([t, d]) => <li key={t}><b>✔ {t}</b><span>{d}</span></li>)}</ul>
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary" disabled={busy} onClick={() => save({ acceptRules: true })}>Eu concordo</button>
        </>
      )}

      {step === 'name' && (
        <>
          <h2>Qual é o seu primeiro nome?</h2>
          <input className="big-input" autoFocus maxLength={40} placeholder="Digite seu primeiro nome" value={name} onChange={(e) => setName(e.target.value)} />
          <p className="muted small">É assim que ele vai aparecer no seu perfil. Não dá para mudar depois.</p>
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary" disabled={busy || !name.trim()} onClick={() => save({ name: name.trim() })}>Próximo</button>
        </>
      )}

      {step === 'birthdate' && (
        <>
          <h2>Quando é o seu aniversário?</h2>
          <div className="birth">
            <input inputMode="numeric" maxLength={2} placeholder="DD" value={birth.d} onChange={(e) => setBirth({ ...birth, d: e.target.value.replace(/\D/g, '') })} />
            <input inputMode="numeric" maxLength={2} placeholder="MM" value={birth.m} onChange={(e) => setBirth({ ...birth, m: e.target.value.replace(/\D/g, '') })} />
            <input inputMode="numeric" maxLength={4} placeholder="AAAA" value={birth.y} onChange={(e) => setBirth({ ...birth, y: e.target.value.replace(/\D/g, '') })} />
          </div>
          <p className="muted small">Seu perfil mostra sua idade, não sua data de nascimento. {ageNow != null && ageNow >= 0 && <b>Você tem {ageNow} anos.</b>}</p>
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary" disabled={busy || ageNow == null}
            onClick={() => { if (confirm(`Você tem ${ageNow} anos? Não será possível mudar depois.`)) save({ birthdate: birthIso }); }}>Próximo</button>
        </>
      )}

      {step === 'gender' && (
        <>
          <h2>Qual é o seu gênero?</h2>
          <div className="options">
            {(Object.keys(GENDER_LABEL) as Gender[]).map((g) => (
              <button key={g} className={gender === g ? 'option on' : 'option'} onClick={() => setGender(g)}>{GENDER_LABEL[g]}</button>
            ))}
          </div>
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary" disabled={busy || !gender} onClick={() => save({ gender })}>Próximo</button>
        </>
      )}

      {step === 'showMe' && (
        <>
          <h2>Quem você quer ver?</h2>
          <div className="options">
            {([['woman', 'Mulheres'], ['man', 'Homens'], ['everyone', 'Todo mundo']] as const).map(([k, l]) => (
              <button key={k} className={showMe === k ? 'option on' : 'option'} onClick={() => setShowMe(k)}>{l}</button>
            ))}
          </div>
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary" disabled={busy || !showMe}
            onClick={() => save({ showMe: showMe === 'everyone' ? ['man', 'woman', 'nonbinary'] : [showMe] })}>Próximo</button>
        </>
      )}

      {step === 'goal' && (
        <>
          <h2>O que você procura?</h2>
          <p className="muted">Tudo bem se mudar. Tem gente pra todo mundo.</p>
          <div className="goal-grid">
            {GOALS.map((g) => (
              <button key={g.id} className={goal === g.id ? 'goal on' : 'goal'} onClick={() => setGoal(g.id)}>
                <span>{g.emoji}</span>{g.label}
              </button>
            ))}
          </div>
          <button className="btn btn-primary" disabled={busy || !goal} onClick={() => save({ relationshipGoal: goal })}>Próximo</button>
          <button className="link" onClick={() => next()}>Pular</button>
        </>
      )}

      {step === 'distance' && (
        <>
          <h2>Qual a sua preferência de distância?</h2>
          <p className="muted">Use o controle para definir a distância máxima de quem você quer ver.</p>
          <label className="range-label">Distância <b>{distance} km</b>
            <input type="range" min={1} max={160} value={distance} onChange={(e) => setDistance(+e.target.value)} />
          </label>
          <button className="btn btn-primary" disabled={busy} onClick={() => save({ maxDistanceKm: distance })}>Próximo</button>
          <button className="link" onClick={() => next()}>Pular</button>
        </>
      )}

      {step === 'interests' && (
        <>
          <h2>Do que você gosta?</h2>
          <p className="muted">Escolha até 5 interesses para mostrar no seu perfil.</p>
          <div className="chips">
            {(catalog?.interests ?? INTEREST_OPTIONS).map((i) => (
              <button key={i} className={interests.includes(i) ? 'chip on' : 'chip'}
                onClick={() => setInterests(interests.includes(i) ? interests.filter((x) => x !== i) : interests.length < 5 ? [...interests, i] : interests)}>{i}</button>
            ))}
          </div>
          <button className="btn btn-primary" disabled={busy || !interests.length} onClick={() => save({ interests })}>Próximo ({interests.length}/5)</button>
          <button className="link" onClick={() => next()}>Pular</button>
        </>
      )}

      {step === 'photos' && (
        <>
          <h2>Adicione suas fotos recentes</h2>
          <p className="muted">Adicione pelo menos {me.minPhotos} fotos para continuar.</p>
          <PhotoManager />
          <button className="btn btn-primary" disabled={me.photos.length < me.minPhotos} onClick={() => next()}>Próximo</button>
        </>
      )}

      {step === 'location' && (
        <>
          <div className="big-emoji">📍</div>
          <h2>Permitir sua localização</h2>
          <p className="muted">Você vai precisar permitir sua localização para usar o Sintonia. Outras pessoas veem só a distância aproximada.</p>
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary" disabled={busy} onClick={async () => {
            setBusy(true); setError('');
            try { setMe(await api<Me>('/me/location', { method: 'PUT', body: await detectLocation() })); }
            catch (e: any) { setError(e.message); }
            finally { setBusy(false); }
          }}>Permitir</button>
          {error && <CityFallback onDone={setMe} />}
        </>
      )}

      <button className="link muted" onClick={logout}>Sair</button>
    </div>
  );
}
