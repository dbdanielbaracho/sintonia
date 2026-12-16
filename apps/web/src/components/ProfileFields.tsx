import { useState } from 'react';
import { GENDER_LABEL, GOALS, type Gender, type Me } from '../api';
import { useCatalog } from '../hooks/useCatalog';

export const INTEREST_OPTIONS = ['Música ao vivo', 'Viagens', 'Café', 'Trilhas', 'Cinema', 'Cozinhar', 'Yoga', 'Futebol', 'Games', 'Vinho', 'Praia', 'Pets', 'Livros', 'Dança', 'Fotografia', 'Arte', 'Academia', 'Séries', 'Balada', 'Karaokê'];

export type Draft = Pick<Me, 'name' | 'bio' | 'job' | 'school' | 'city' | 'interests' | 'showMe' | 'gender' | 'relationshipGoal'>;
export const draftFrom = (me: Me): Draft => ({
  name: me.name, bio: me.bio, job: me.job, school: me.school, city: me.city, interests: me.interests, showMe: me.showMe, gender: me.gender, relationshipGoal: me.relationshipGoal,
});

export function ProfileFields({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  const catalog = useCatalog();
  const [custom, setCustom] = useState('');
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const set = (k: keyof Draft) => (e: { target: { value: string } }) => onChange({ ...draft, [k]: e.target.value });

  return (
    <div className="form">
      <label>Sobre mim <small>{draft.bio.length}/{catalog?.limits.bioMaxChars ?? 500}</small>
        <textarea maxLength={catalog?.limits.bioMaxChars ?? 500} rows={4} placeholder="Conte algo que puxe assunto…" value={draft.bio} onChange={set('bio')} />
      </label>
      <label>Profissão<input maxLength={80} value={draft.job} onChange={set('job')} /></label>
      <label>Escola / faculdade<input maxLength={80} value={draft.school} onChange={set('school')} /></label>
      <label>Cidade<input maxLength={80} value={draft.city} onChange={set('city')} /></label>
      <div className="field">
        <span>Eu sou</span>
        <div className="chips">
          {(Object.keys(GENDER_LABEL) as Gender[]).map((g) => (
            <button type="button" key={g} className={draft.gender === g ? 'chip on' : 'chip'} onClick={() => onChange({ ...draft, gender: g })}>{GENDER_LABEL[g]}</button>
          ))}
        </div>
      </div>
      <div className="field">
        <span>O que você procura</span>
        <div className="chips">
          {GOALS.map((g) => (
            <button type="button" key={g.id} className={draft.relationshipGoal === g.id ? 'chip on' : 'chip'} onClick={() => onChange({ ...draft, relationshipGoal: g.id })}>{g.emoji} {g.label}</button>
          ))}
        </div>
      </div>
      <div className="field">
        <span>Quero conhecer</span>
        <div className="chips">
          {(Object.keys(GENDER_LABEL) as Gender[]).map((g) => (
            <button type="button" key={g} className={draft.showMe.includes(g) ? 'chip on' : 'chip'}
              onClick={() => { const n = toggle(draft.showMe, g); if (n.length) onChange({ ...draft, showMe: n }); }}>
              {GENDER_LABEL[g]}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span>Interesses <small>({draft.interests.length}/10)</small></span>
        <div className="chips">
          {[...new Set([...(catalog?.interests ?? INTEREST_OPTIONS), ...draft.interests])].map((i) => (
            <button type="button" key={i} className={draft.interests.includes(i) ? 'chip on' : 'chip'}
              onClick={() => { const n = toggle(draft.interests, i); if (n.length <= 10) onChange({ ...draft, interests: n }); }}>
              {i}
            </button>
          ))}
        </div>
        <div className="row">
          <input placeholder="Outro interesse" maxLength={30} value={custom} onChange={(e) => setCustom(e.target.value)} />
          <button type="button" className="btn btn-small" onClick={() => {
            const v = custom.trim();
            if (v && !draft.interests.includes(v) && draft.interests.length < 10) onChange({ ...draft, interests: [...draft.interests, v] });
            setCustom('');
          }}>Adicionar</button>
        </div>
      </div>
    </div>
  );
}

export async function detectLocation(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Seu navegador não informa localização'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => reject(new Error('Não foi possível obter sua localização. Libere o acesso no navegador.')),
      { enableHighAccuracy: false, timeout: 15000 },
    );
  });
}
