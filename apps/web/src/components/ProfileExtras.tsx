// Partes do perfil que o Tinder tem: perguntas, "Mais sobre mim"/"Estilo de vida", altura, hino e verificação.
import { useEffect, useRef, useState } from 'react';
import { api, type Anthem, type Me } from '../api';
import { useCatalog } from '../hooks/useCatalog';
import { useSession } from '../session';

export interface Extras { prompts: { q: string; a: string }[]; lifestyle: Record<string, string>; heightCm: number | null; anthem: Anthem | null }
export const extrasFrom = (me: Me): Extras => ({ prompts: me.prompts ?? [], lifestyle: me.lifestyle ?? {}, heightCm: me.heightCm, anthem: me.anthem });

export function PromptsEditor({ value, onChange }: { value: Extras['prompts']; onChange: (v: Extras['prompts']) => void }) {
  const catalog = useCatalog();
  const [picking, setPicking] = useState<number | null>(null);
  if (!catalog) return null;
  const slots = [0, 1, 2];
  return (
    <div className="field">
      <span>Perguntas <small className="muted">(até 3 — aparecem no seu cartão)</small></span>
      {slots.map((i) => {
        const p = value[i];
        if (!p) return i === value.length ? (
          <button key={i} type="button" className="prompt-add" onClick={() => setPicking(i)}>+ Escolher uma pergunta</button>
        ) : null;
        return (
          <div key={i} className="prompt-edit">
            <button type="button" className="link inline" onClick={() => setPicking(i)}>{p.q} ▾</button>
            <textarea rows={2} maxLength={150} placeholder="Sua resposta" value={p.a}
              onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))} />
            <button type="button" className="link danger inline" onClick={() => onChange(value.filter((_, j) => j !== i))}>Remover</button>
          </div>
        );
      })}
      {picking != null && (
        <div className="sheet-backdrop" onClick={() => setPicking(null)}>
          <div className="dialog" onClick={(e) => e.stopPropagation()}>
            <h3>Escolha uma pergunta</h3>
            <div className="radio-list scroll">
              {catalog.prompts.filter((q) => !value.some((v, j) => v.q === q && j !== picking)).map((q) => (
                <label key={q} onClick={() => {
                  const next = [...value];
                  next[picking] = { q, a: value[picking]?.a ?? '' };
                  onChange(next); setPicking(null);
                }}>{q}</label>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function LifestyleEditor({ value, height, onChange, onHeight }: {
  value: Record<string, string>; height: number | null; onChange: (v: Record<string, string>) => void; onHeight: (h: number | null) => void;
}) {
  const catalog = useCatalog();
  if (!catalog) return null;
  return (
    <div className="field">
      <span>Mais sobre mim</span>
      <div className="life-grid">
        <label>Altura
          <select value={height ?? ''} onChange={(e) => onHeight(e.target.value ? Number(e.target.value) : null)}>
            <option value="">—</option>
            {Array.from({ length: 81 }, (_, i) => 140 + i).map((h) => <option key={h} value={h}>{h} cm</option>)}
          </select>
        </label>
        {Object.entries(catalog.lifestyle).map(([k, def]) => (
          <label key={k}>{def.label}
            <select value={value[k] ?? ''} onChange={(e) => {
              const next = { ...value };
              if (e.target.value) next[k] = e.target.value; else delete next[k];
              onChange(next);
            }}>
              <option value="">—</option>
              {def.options.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </label>
        ))}
      </div>
    </div>
  );
}

export function AnthemEditor({ value, onChange }: { value: Anthem | null; onChange: (a: Anthem | null) => void }) {
  const catalog = useCatalog();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Anthem[]>([]);
  const [manual, setManual] = useState({ title: '', artist: '' });
  useEffect(() => {
    if (!catalog?.features.songs || q.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(() => api<Anthem[]>(`/music?q=${encodeURIComponent(q)}`).then(setResults).catch(() => {}), 350);
    return () => clearTimeout(t);
  }, [q, catalog?.features.songs]);
  return (
    <div className="field">
      <span>Meu hino</span>
      {value ? (
        <div className="anthem">
          {value.image ? <img src={value.image} alt="" /> : <span>🎵</span>}
          <div><b>{value.title}</b><small>{value.artist}</small></div>
          <button type="button" className="link danger" onClick={() => onChange(null)}>Remover</button>
        </div>
      ) : catalog?.features.songs ? (
        <>
          <input placeholder="Buscar música" value={q} onChange={(e) => setQ(e.target.value)} />
          {results.map((r) => (
            <button type="button" key={r.spotifyId ?? r.appleId ?? r.title} className="anthem pick" onClick={() => { onChange(r); setQ(''); }}>
              {r.image ? <img src={r.image} alt="" /> : <span>🎵</span>}<div><b>{r.title}</b><small>{r.artist}</small></div>
            </button>
          ))}
        </>
      ) : (
        <div className="row">
          <input placeholder="Música" value={manual.title} onChange={(e) => setManual({ ...manual, title: e.target.value })} />
          <input placeholder="Artista" value={manual.artist} onChange={(e) => setManual({ ...manual, artist: e.target.value })} />
          <button type="button" className="btn btn-small" disabled={!manual.title.trim()} onClick={() => onChange({ title: manual.title.trim(), artist: manual.artist.trim() })}>OK</button>
        </div>
      )}
    </div>
  );
}

// Selo azul: tira uma selfie imitando a pose pedida; a análise é automática (se configurada) ou feita pela moderação.
export function VerifyFlow({ onClose }: { onClose: () => void }) {
  const { setMe } = useSession();
  const [v, setV] = useState<{ id: string; pose: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { api('/me/verification/start', { body: {} }).then(setV).catch((e) => setError(e.message)); }, []);
  const send = async (f: File | undefined) => {
    if (!f || !v) return;
    setBusy(true); setError('');
    try {
      const form = new FormData(); form.append('selfie', f);
      const me = await api<Me>(`/me/verification/${v.id}/selfie`, { form });
      setMe(me); onClose();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="dialog verify" onClick={(e) => e.stopPropagation()}>
        <div className="big-emoji">🛡️</div>
        <h3>Verifique seu perfil</h3>
        <p className="muted">Tire uma selfie fazendo a pose abaixo. Vamos comparar com suas fotos e, se for você, seu perfil ganha o selo azul. A selfie não aparece no seu perfil.</p>
        {v && <p className="pose">{v.pose}</p>}
        <input ref={input} type="file" accept="image/*" capture="user" hidden onChange={(e) => send(e.target.files?.[0])} />
        {error && <p className="error">{error}</p>}
        <button className="btn btn-primary" disabled={!v || busy} onClick={() => input.current?.click()}>{busy ? 'Enviando…' : 'Tirar selfie'}</button>
        <button className="link" onClick={onClose}>Agora não</button>
      </div>
    </div>
  );
}
