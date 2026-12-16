import { useRef, useState } from 'react';
import { api, media, type Me } from '../api';
import { useSession } from '../session';
import { Icon } from './Icon';

export default function PhotoManager() {
  const { me, setMe } = useSession();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!me) return null;

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setError('');
    try {
      for (const f of Array.from(files).slice(0, (me.maxPhotos ?? 9) - me.photos.length)) {
        const form = new FormData();
        form.append('photo', f);
        setMe(await api<Me>('/me/photos', { form }));
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };
  const remove = async (id: string) => setMe(await api<Me>(`/me/photos/${id}`, { method: 'DELETE' }));
  const makeMain = async (id: string) =>
    setMe(await api<Me>('/me/photos/order', { method: 'PUT', body: { ids: [id, ...me.photos.filter((p) => p.id !== id).map((p) => p.id)] } }));

  return (
    <div>
      <div className="photo-grid">
        {Array.from({ length: me.maxPhotos ?? 9 }).map((_, i) => {
          const p = me.photos[i];
          return p ? (
            <div key={p.id} className="photo-slot filled" style={{ backgroundImage: `url(${media(p.url)})` }}>
              {i === 0 ? <span className="tag">Principal</span> : <button className="tag tag-btn" onClick={() => makeMain(p.id)}>Tornar principal</button>}
              <button className="photo-del" aria-label="Remover foto" onClick={() => remove(p.id)}><Icon name="x" size={16} /></button>
            </div>
          ) : (
            <button key={i} className="photo-slot" disabled={busy} onClick={() => input.current?.click()} aria-label="Adicionar foto">
              <Icon name="plus" />
            </button>
          );
        })}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => upload(e.target.files)} />
      {busy && <p className="muted">Enviando…</p>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
