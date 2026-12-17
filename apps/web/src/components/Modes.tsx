// Modos do Descobrir (como no Tinder): Para você, Double Date, Música, Astrologia e Universitário.
import { useEffect, useState } from 'react';
import { api, type Me, type Mode, type ModeInfo, type Profile, type Song } from '../api';
import { useCatalog } from '../hooks/useCatalog';
import { useSession } from '../session';
import { EmailVerify } from '../pages/Auth';

const ICON: Record<Mode, string> = { for_you: '🔥', double_date: '👯', music: '🎵', astrology: '✨', college: '🎓' };

export function ModeBar({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const [modes, setModes] = useState<ModeInfo[]>([]);
  const { me } = useSession();
  useEffect(() => { api<ModeInfo[]>('/modes').then(setModes).catch(() => {}); }, [me]);
  if (modes.length <= 1) return null;
  return (
    <div className="mode-bar" role="tablist">
      {modes.map((m) => (
        <button key={m.id} role="tab" aria-selected={mode === m.id} className={mode === m.id ? 'mode-chip on' : 'mode-chip'} onClick={() => onChange(m.id)}>
          <span>{ICON[m.id]}</span> {m.label}
        </button>
      ))}
    </div>
  );
}

// O que os dois têm em comum, mostrado no cartão quando o modo está ativo.
export function ModeHighlight({ p }: { p: Profile }) {
  if (p.sharedSongs?.length || p.sharedArtists?.length) {
    const items = [...(p.sharedSongs ?? []).map((s) => s.title), ...(p.sharedArtists ?? [])];
    return <div className="mode-highlight">🎵 Em comum: {[...new Set(items)].slice(0, 3).join(', ')}</div>;
  }
  if (p.sharedSongs && p.songs.length) return <div className="mode-highlight">🎵 Ouve {p.songs[0].artist}{p.songs[1] ? ` e ${p.songs[1].artist}` : ''}</div>;
  if (p.compatibility != null && p.zodiac) return <div className="mode-highlight">{p.zodiac.emoji} {p.zodiac.label} · {p.compatibility}% compatível</div>;
  return null;
}

// ---------- Modo Música: escolher até 20 músicas ----------
export function SongsEditor({ value, onChange, max }: { value: Song[]; onChange: (s: Song[]) => void; max: number }) {
  const catalog = useCatalog();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Song[]>([]);
  useEffect(() => {
    if (!catalog?.features.songs || q.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(() => api<Song[]>(`/music?q=${encodeURIComponent(q)}`).then(setResults).catch(() => {}), 350);
    return () => clearTimeout(t);
  }, [q, catalog?.features.songs]);
  const key = (s: Song) => s.appleId ?? `${s.title}|${s.artist}`;
  const add = (s: Song) => { if (value.length < max && !value.some((v) => key(v) === key(s))) onChange([...value, { title: s.title, artist: s.artist, appleId: s.appleId, image: s.image }]); setQ(''); };
  return (
    <div className="field">
      <span>Minhas músicas <small className="muted">({value.length}/{max})</small></span>
      {value.map((s) => (
        <div key={key(s)} className="anthem">
          {s.image ? <img src={s.image} alt="" /> : <span>🎵</span>}
          <div><b>{s.title}</b><small>{s.artist}</small></div>
          <button type="button" className="link danger" onClick={() => onChange(value.filter((v) => key(v) !== key(s)))}>Remover</button>
        </div>
      ))}
      {value.length < max && <input placeholder="Buscar música ou artista" value={q} onChange={(e) => setQ(e.target.value)} />}
      {results.map((r) => (
        <button type="button" key={key(r)} className="anthem pick" onClick={() => add(r)}>
          {r.image ? <img src={r.image} alt="" /> : <span>🎵</span>}<div><b>{r.title}</b><small>{r.artist}</small></div>
        </button>
      ))}
    </div>
  );
}

function SetupCard({ emoji, title, text, children }: { emoji: string; title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="empty mode-setup">
      <div className="big-emoji">{emoji}</div>
      <h3>{title}</h3>
      <p className="muted">{text}</p>
      {children}
    </div>
  );
}

export function ModeSetup({ mode, onReady }: { mode: Mode; onReady: () => void }) {
  const { me, setMe } = useSession();
  const catalog = useCatalog();
  const [songs, setSongs] = useState<Song[]>(me?.songs ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (body: object) => {
    setBusy(true); setError('');
    try { setMe(await api<Me>('/me', { method: 'PATCH', body })); onReady(); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  if (mode === 'music') return (
    <SetupCard emoji="🎵" title="Modo Música" text="Escolha as músicas que você mais ouve. Aqui você conhece pessoas com o mesmo gosto musical — quem tem mais músicas e artistas em comum aparece primeiro.">
      <SongsEditor value={songs} onChange={setSongs} max={catalog?.limits.musicSongsMax ?? 20} />
      {error && <p className="error">{error}</p>}
      <button className="btn btn-primary" disabled={!songs.length || busy} onClick={() => save({ songs })}>Entrar no Modo Música</button>
    </SetupCard>
  );
  if (mode === 'astrology') return (
    <SetupCard emoji="✨" title="Modo Astrologia" text={`Seu signo é ${me?.mySign ? `${me.mySign.emoji} ${me.mySign.label}` : '—'} (pela sua data de nascimento). Ative para ver a compatibilidade dos signos e mostrar o seu no perfil.`}>
      {error && <p className="error">{error}</p>}
      <button className="btn btn-primary" disabled={busy} onClick={() => save({ astroOn: true })}>Ativar Modo Astrologia</button>
    </SetupCard>
  );
  if (mode === 'college') return (
    <div className="mode-setup college-setup">
      <div className="big-emoji">🎓</div>
      <EmailVerify startPath="/me/college/start" verifyPath="/me/college/verify" onDone={(d: Me) => { setMe(d); onReady(); }}
        title="Modo Universitário" hint="Conheça pessoas da sua faculdade. Confirme o e-mail da faculdade (ex.: voce@usp.br ou voce@aluno.faculdade.edu.br). Ele não aparece no seu perfil — só o nome da faculdade." />
    </div>
  );
  return null;
}
