import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type Profile } from '../api';
import { useSession } from '../session';
import SwipeCard, { type SwipeAction, type SwipeCardHandle } from '../components/SwipeCard';
import ProfileSheet from '../components/ProfileSheet';
import { Icon } from '../components/Icon';

export default function Discover() {
  const { me, setMatchPopup } = useSession();
  const nav = useNavigate();
  const [deck, setDeck] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');
  const [info, setInfo] = useState<Profile | null>(null);
  const [usage, setUsage] = useState<{ likesLeft: number | null; superlikesLeft: number }>({ likesLeft: null, superlikesLeft: 0 });
  const topRef = useRef<SwipeCardHandle>(null);

  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(''), 2600); };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, u] = await Promise.all([api<Profile[]>('/discover?limit=20'), api('/swipes/usage')]);
      setDeck(list);
      setUsage(u);
    } catch (e: any) { flash(e.message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const onSwipe = async (p: Profile, action: SwipeAction) => {
    setDeck((d) => d.filter((x) => x.id !== p.id));
    try {
      const r = await api('/swipes', { body: { targetId: p.id, action } });
      if (r.matched) setMatchPopup({ matchId: r.matchId, user: r.user });
      api('/swipes/usage').then(setUsage).catch(() => {});
    } catch (e: any) {
      setDeck((d) => [p, ...d]); // devolve a carta
      flash(e.message);
      if (e.code === 'out_of_likes') nav('/premium');
    }
    if (deck.length <= 3) api<Profile[]>('/discover?limit=20').then((more) =>
      setDeck((d) => [...d, ...more.filter((m) => !d.some((x) => x.id === m.id) && m.id !== p.id)])).catch(() => {});
  };

  const rewind = async () => {
    try { const p = await api<Profile>('/swipes/rewind', { body: {} }); setDeck((d) => [p, ...d]); }
    catch (e: any) { flash(e.message); if (e.code === 'premium_required') nav('/premium'); }
  };
  const boost = async () => {
    try { await api('/boost', { body: {} }); flash('Boost ativado por 30 minutos ⚡'); }
    catch (e: any) { flash(e.message); if (e.code === 'premium_required') nav('/premium'); }
  };

  const visible = deck.slice(0, 2).reverse();

  return (
    <div className="discover">
      <div className="deck">
        {loading && !deck.length && <div className="empty"><div className="radar" /><p>Procurando pessoas perto de você…</p></div>}
        {!loading && !deck.length && (
          <div className="empty">
            <div className="radar" />
            <h3>Acabaram os perfis por aqui</h3>
            <p className="muted">Aumente a distância ou a faixa de idade nas configurações para ver mais pessoas.</p>
            <button className="btn btn-outline" onClick={() => nav('/profile')}>Ajustar preferências</button>
            <button className="link" onClick={load}>Tentar de novo</button>
          </div>
        )}
        {visible.map((p) => {
          const top = p.id === deck[0].id;
          return <SwipeCard key={p.id} ref={top ? topRef : undefined} profile={p} top={top} onSwipe={(a) => onSwipe(p, a)} onInfo={() => setInfo(p)} />;
        })}
      </div>
      <div className="actions">
        <button className="act act-sm act-rewind" onClick={rewind} aria-label="Voltar"><Icon name="undo" /></button>
        <button className="act act-pass" disabled={!deck.length} onClick={() => topRef.current?.fling('pass')} aria-label="Não"><Icon name="x" size={30} /></button>
        <button className="act act-sm act-super" disabled={!deck.length} onClick={() => topRef.current?.fling('superlike')} aria-label="Super Like">
          <Icon name="star" fill />{usage.superlikesLeft > 0 && <b className="mini-badge">{usage.superlikesLeft}</b>}
        </button>
        <button className="act act-like" disabled={!deck.length} onClick={() => topRef.current?.fling('like')} aria-label="Curtir"><Icon name="heart" size={30} fill /></button>
        <button className="act act-sm act-boost" onClick={boost} aria-label="Boost"><Icon name="bolt" fill /></button>
      </div>
      {usage.likesLeft != null && usage.likesLeft <= 10 && <p className="muted center">{usage.likesLeft} curtidas restantes hoje</p>}
      {toast && <div className="toast">{toast}</div>}
      {info && <ProfileSheet profile={info} onClose={() => setInfo(null)} onBlocked={() => setDeck((d) => d.filter((x) => x.id !== info.id))} />}
      {!me?.discoverable && <div className="banner">Seu perfil está oculto. Ative em Perfil → "Aparecer na descoberta".</div>}
    </div>
  );
}
