import { useEffect, useState } from 'react';
import { api } from '../api';

interface Gif { id: string; url: string; preview: string; width: number; height: number }

export default function GifPicker({ onPick, onClose }: { onPick: (url: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [gifs, setGifs] = useState<Gif[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    const t = setTimeout(() => api<Gif[]>(`/gifs?q=${encodeURIComponent(q)}`).then(setGifs).catch((e) => setError(e.message)), 300);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="gif-picker">
      <div className="row">
        <input autoFocus placeholder="Buscar GIFs" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="link" onClick={onClose}>Fechar</button>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="gif-grid">
        {gifs.map((g) => <button key={g.id} onClick={() => onPick(g.url)}><img src={g.preview} alt="" loading="lazy" /></button>)}
      </div>
    </div>
  );
}
