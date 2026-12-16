import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, media, type Profile } from '../api';
import { useSession } from '../session';
import ProfileSheet from '../components/ProfileSheet';
import { Icon } from '../components/Icon';

type Liker = Profile & { superlikedYou: boolean };

export default function Likes() {
  const { setMatchPopup } = useSession();
  const nav = useNavigate();
  const [data, setData] = useState<{ count: number; locked: boolean; users: Liker[] } | null>(null);
  const [info, setInfo] = useState<Profile | null>(null);

  useEffect(() => { api('/likes').then(setData).catch(() => setData({ count: 0, locked: true, users: [] })); }, []);

  const act = async (p: Liker, action: 'like' | 'pass') => {
    setData((d) => d && { ...d, count: d.count - 1, users: d.users.filter((u) => u.id !== p.id) });
    const r = await api('/swipes', { body: { targetId: p.id, action } }).catch(() => null);
    if (r?.matched) setMatchPopup({ matchId: r.matchId, user: r.user });
  };

  if (!data) return <div className="page"><p className="muted">Carregando…</p></div>;

  return (
    <div className="page">
      <h2>{data.count} {data.count === 1 ? 'pessoa curtiu' : 'pessoas curtiram'} você</h2>
      {data.locked ? (
        <div className="locked">
          <div className="blur-grid">{Array.from({ length: Math.min(Math.max(data.count, 2), 6) }).map((_, i) => <div key={i} className="blur-card" />)}</div>
          <p>Assine o Premium para ver quem já curtiu você e dar match na hora.</p>
          <button className="btn btn-gold" onClick={() => nav('/premium')}>Ver quem me curtiu</button>
        </div>
      ) : data.users.length === 0 ? (
        <p className="muted">Ainda não há novas curtidas. Capriche nas fotos e na bio!</p>
      ) : (
        <div className="likes-grid">
          {data.users.map((u) => (
            <div key={u.id} className="like-card" style={{ backgroundImage: `url(${media(u.photos[0]?.url ?? '')})` }} onClick={() => setInfo(u)}>
              {u.superlikedYou && <span className="tag gold">⭐ Super</span>}
              <div className="like-name">{u.name}, {u.age}</div>
              <div className="like-actions" onClick={(e) => e.stopPropagation()}>
                <button onClick={() => act(u, 'pass')} aria-label="Não"><Icon name="x" /></button>
                <button onClick={() => act(u, 'like')} aria-label="Curtir"><Icon name="heart" fill /></button>
              </div>
            </div>
          ))}
        </div>
      )}
      {info && <ProfileSheet profile={info} onClose={() => setInfo(null)} />}
    </div>
  );
}
