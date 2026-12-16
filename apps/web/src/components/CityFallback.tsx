import { useEffect, useState } from 'react';
import { api, type Me } from '../api';

// Quando o navegador não consegue a localização (comum em computador sem GPS), a pessoa escolhe a cidade.
export default function CityFallback({ onDone }: { onDone: (m: Me) => void }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<{ city: string; lat: number; lng: number }[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(() => api(`/places?q=${encodeURIComponent(q)}`).then(setResults).catch(() => {}), 350);
    return () => clearTimeout(t);
  }, [q]);
  const choose = async (c: { city: string; lat: number; lng: number }) => {
    try { onDone(await api<Me>('/me/location', { method: 'PUT', body: c })); } catch (e: any) { setError(e.message); }
  };
  return (
    <div className="field">
      <span>Ou digite sua cidade</span>
      <input placeholder="Ex.: São Paulo" value={q} onChange={(e) => setQ(e.target.value)} />
      {results.map((c) => <button type="button" key={`${c.lat},${c.lng}`} className="loc-option" onClick={() => choose(c)}>📍 {c.city}</button>)}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
