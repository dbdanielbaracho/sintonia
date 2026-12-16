// Aba "Curtidas" do Tinder: "X curtidas" e "Destaques" (Top Picks). As duas são do Gold.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, media, isOn, planFor, PLAN_NAME, type Profile } from '../api';
import { useCatalog } from '../hooks/useCatalog';
import { useSession } from '../session';
import ProfileSheet from '../components/ProfileSheet';
import { upsell } from '../components/Paywall';
import { VerifiedBadge } from '../components/SwipeCard';
import { Icon } from '../components/Icon';

type Person = Profile & { superlikedYou?: boolean };
interface ListData { count: number; locked: boolean; users: Person[] }

export default function Likes() {
  const { setMatchPopup } = useSession();
  const nav = useNavigate();
  const [tab, setTab] = useState<'likes' | 'picks'>('likes');
  const catalog = useCatalog();
  const need = planFor(catalog, tab === 'likes' ? 'likesYou' : 'topPicks');
  const [likes, setLikes] = useState<ListData | null>(null);
  const [picks, setPicks] = useState<ListData | null>(null);
  const [info, setInfo] = useState<Profile | null>(null);

  useEffect(() => {
    api<ListData>('/likes').then(setLikes).catch(() => setLikes({ count: 0, locked: true, users: [] }));
    api<ListData>('/top-picks').then(setPicks).catch(() => setPicks({ count: 0, locked: true, users: [] }));
  }, []);

  const act = async (p: Person, action: 'like' | 'pass' | 'superlike') => {
    const drop = (d: ListData | null) => d && { ...d, count: d.count - 1, users: d.users.filter((u) => u.id !== p.id) };
    setLikes(drop); setPicks(drop);
    try {
      const r = await api('/swipes', { body: { targetId: p.id, action } });
      if (r.matched) setMatchPopup({ matchId: r.matchId, user: r.user });
    } catch (e: any) { upsell(e); }
  };

  const data = tab === 'likes' ? likes : picks;

  return (
    <div className="page">
      <div className="tabs-top">
        <button className={tab === 'likes' ? 'on' : ''} onClick={() => setTab('likes')}>{likes?.count ?? 0} curtidas</button>
        {isOn(catalog, 'topPicks') && <button className={tab === 'picks' ? 'on' : ''} onClick={() => setTab('picks')}>Destaques</button>}
      </div>
      {!data ? <p className="muted">Carregando…</p> : data.locked ? (
        <div className="locked">
          <p className="muted">{tab === 'likes'
            ? `Assine o ${PLAN_NAME[need]} para ver quem já curtiu você e dar match na hora.`
            : `Os Destaques são escolhidos todo dia para você. Assine o ${PLAN_NAME[need]} para ver e curtir.`}</p>
          <div className="blur-grid">{Array.from({ length: Math.min(Math.max(data.count, 2), 6) }).map((_, i) => <div key={i} className="blur-card" />)}</div>
          <button className="btn btn-gold" onClick={() => nav(`/premium?plan=${need}`)}>{tab === 'likes' ? 'Ver quem me curtiu' : 'Desbloquear Destaques'}</button>
        </div>
      ) : data.users.length === 0 ? (
        <p className="muted">{tab === 'likes' ? 'Ainda não há novas curtidas. Capriche nas fotos e na bio!' : 'Você já viu todos os Destaques de hoje. Volte amanhã!'}</p>
      ) : (
        <>
          {tab === 'picks' && <p className="muted">Escolhidos para você hoje · renovam a cada 24 horas</p>}
          <div className="likes-grid">
            {data.users.map((u) => (
              <div key={u.id} className="like-card" style={{ backgroundImage: `url(${media(u.photos[0]?.url ?? '')})` }} onClick={() => setInfo(u)}>
                {u.superlikedYou && <span className="tag gold">⭐ Super Like</span>}
                {u.note && <span className="tag note">💬 Mensagem</span>}
                <div className="like-name">{u.name}, {u.age} {u.verified && <VerifiedBadge size={16} />}{u.reason && <small>{u.reason}</small>}</div>
                <div className="like-actions" onClick={(e) => e.stopPropagation()}>
                  <button onClick={() => act(u, 'pass')} aria-label="Não"><Icon name="x" /></button>
                  {tab === 'picks' && isOn(catalog, 'superlike') && <button onClick={() => act(u, 'superlike')} aria-label="Super Like" className="super"><Icon name="star" fill /></button>}
                  <button onClick={() => act(u, 'like')} aria-label="Curtir"><Icon name="heart" fill /></button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      {info && <ProfileSheet profile={info} onClose={() => setInfo(null)} />}
    </div>
  );
}
