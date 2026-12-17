// Matchmaker (como no Tinder): amigos e família recebem um link, veem perfis da sua descoberta e recomendam
// quem combina com você. Eles não curtem nem mandam mensagem por você — quem decide é você.
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, media, ApiError, API_URL, tokens, type Profile } from '../api';
import { useSession } from '../session';
import { useCatalog } from '../hooks/useCatalog';
import SwipeCard, { type SwipeAction, type SwipeCardHandle } from '../components/SwipeCard';
import ProfileSheet from '../components/ProfileSheet';
import { Icon } from '../components/Icon';
import { shareLink, whatsappLink } from '../share';

interface MmInfo {
  maxFriends: number; hours: number;
  session: { code: string; url: string; expiresAt: string; focusId: string | null } | null;
  friends: { id: string; name: string; likes: number; joinedAt: string }[];
  recommendations: { profile: Profile; by: string[] }[];
}

const inviteText = 'Me ajuda a escolher no Sintonia? Abre o link e recomenda quem você acha que combina comigo 💘';

export async function shareMatchmaker(focusId?: string) {
  const s = await api<{ url: string }>('/matchmaker/session', { body: focusId ? { focusId } : {} });
  return shareLink(s.url, focusId ? 'O que você acha desse perfil para mim? Me ajuda no Sintonia 💘' : inviteText, 'Matchmaker');
}

// ---------- Para quem pede ajuda (logado) ----------
export function MatchmakerPage() {
  const catalog = useCatalog();
  const [d, setD] = useState<MmInfo | null>(null);
  const [view, setView] = useState<Profile | null>(null);
  const [msg, setMsg] = useState('');
  const load = useCallback(() => api<MmInfo>('/matchmaker').then(setD).catch((e) => setMsg(e.message)), []);
  useEffect(() => {
    load();
    window.addEventListener('mm:recommendation', load);
    return () => window.removeEventListener('mm:recommendation', load);
  }, [load]);
  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 2500); };

  const start = async () => {
    try { await api('/matchmaker/session', { body: {} }); await load(); } catch (e: any) { flash(e.message); }
  };
  const share = async () => {
    if (!d?.session) return;
    if ((await shareLink(d.session.url, inviteText, 'Matchmaker')) === 'copied') flash('Link copiado');
  };
  const end = async () => {
    if (!confirm('Encerrar o Matchmaker? O link para de funcionar para seus amigos.')) return;
    await api('/matchmaker/session', { method: 'DELETE' });
    load();
  };

  if (!d) return <div className="page"><p className="muted">{msg || 'Carregando…'}</p></div>;
  const left = d.session ? Math.max(0, new Date(d.session.expiresAt).getTime() - Date.now()) : 0;
  return (
    <div className="page mm-page">
      <Link to="/profile?tab=settings" className="back-link"><Icon name="back" size={18} /> Voltar</Link>
      <h2>💘 Matchmaker</h2>
      <p className="muted">Chame até {d.maxFriends} amigos para ver perfis e recomendar quem combina com você. O link vale {d.hours} horas e funciona mesmo para quem não tem conta. Eles não curtem nem mandam mensagem por você: os recomendados aparecem primeiro na sua pilha, e você decide.</p>
      {!d.session ? (
        <button className="btn btn-primary" onClick={start}>Convidar amigos</button>
      ) : (
        <div className="mm-link">
          <code>{d.session.url}</code>
          <button className="btn btn-primary" onClick={share}>Compartilhar link</button>
          <a className="btn btn-outline" href={whatsappLink(inviteText, d.session.url)} target="_blank" rel="noreferrer">Mandar pelo WhatsApp</a>
          <small className="muted">Termina em {Math.floor(left / 3600_000)} h {Math.floor((left % 3600_000) / 60_000)} min · {d.friends.length}/{d.maxFriends} amigos</small>
          <button className="link danger" onClick={end}>Encerrar Matchmaker</button>
        </div>
      )}
      {!!d.friends.length && (
        <>
          <h4 className="sec">Quem está ajudando</h4>
          {d.friends.map((f) => <div key={f.id} className="row between mm-friend"><span>👤 {f.name}</span><small className="muted">{f.likes} recomendação(ões)</small></div>)}
        </>
      )}
      <h4 className="sec">Recomendados para você</h4>
      {!d.recommendations.length ? <p className="muted">Ainda nenhuma recomendação. Quando seus amigos recomendarem alguém, aparece aqui e no começo da sua pilha.</p> : (
        <div className="mm-grid">
          {d.recommendations.map((r) => (
            <button key={r.profile.id} className="mm-tile" onClick={() => setView(r.profile)} style={{ backgroundImage: `url(${media(r.profile.photos[0]?.url ?? '')})` }}>
              <span><b>{r.profile.name}, {r.profile.age}</b><small>💘 por {r.by.join(', ')}</small></span>
            </button>
          ))}
        </div>
      )}
      {d.recommendations.length > 0 && <Link className="btn btn-outline" to="/">Ver na minha pilha</Link>}
      {msg && <div className="toast">{msg}</div>}
      {view && <ProfileSheet profile={view} onClose={() => setView(null)} onBlocked={load} />}
      {catalog && !catalog.enabled.matchmaker && <p className="muted">O Matchmaker está desligado no momento.</p>}
    </div>
  );
}

// ---------- Para o amigo que recebeu o link (com ou sem conta) ----------
interface GuestInfo { owner: { name: string; age: number; photo: string | null }; active: boolean; expiresAt: string; full: boolean; joinedAs: string | null; own: boolean }

export function MatchmakerGuest() {
  const { me } = useSession();
  const loc = useLocation();
  const code = loc.pathname.split('/cupido/')[1]?.split(/[/?#]/)[0] ?? '';
  const key = `mm:${code}`;
  const [token, setToken] = useState(() => localStorage.getItem(key) ?? '');
  const [info, setInfo] = useState<GuestInfo | null>(null);
  const [err, setErr] = useState('');
  const [name, setName] = useState(me?.name ?? '');
  const [deck, setDeck] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [sheet, setSheet] = useState<Profile | null>(null);
  const [count, setCount] = useState(0);
  const topRef = useRef<SwipeCardHandle>(null);

  const mm = useCallback(async <T,>(path: string, body?: unknown): Promise<T> => {
    const res = await fetch(`${API_URL}/api/mm/${encodeURIComponent(code)}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { ...(token ? { 'x-mm-token': token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...(tokens.access ? { Authorization: `Bearer ${tokens.access}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, data.error ?? 'Erro', data.code);
    return data as T;
  }, [code, token]);

  useEffect(() => { mm<GuestInfo>('').then(setInfo).catch((e) => setErr(e.message)); }, [mm]);

  const loadDeck = useCallback(async () => {
    setLoading(true);
    try { const l = await mm<Profile[]>('/deck'); setDeck(l); setDone(l.length === 0); }
    catch (e: any) {
      if (e.code === 'mm_join') { localStorage.removeItem(key); setToken(''); }
      else setErr(e.message);
    } finally { setLoading(false); }
  }, [mm, key]);
  useEffect(() => { if (token && info?.joinedAs && info.active) loadDeck(); }, [token, info?.joinedAs, info?.active, loadDeck]);

  const join = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const r = await mm<{ token: string; name: string }>('/join', { name: name.trim() });
      localStorage.setItem(key, r.token);
      setToken(r.token);
      setInfo((i) => (i ? { ...i, joinedAs: r.name } : i));
    } catch (e: any) { setErr(e.message); }
  };

  const vote = async (p: Profile, a: SwipeAction) => {
    const action = a === 'pass' ? 'pass' : 'like';
    setDeck((d) => d.filter((x) => x.id !== p.id));
    if (action === 'like') setCount((c) => c + 1);
    await mm('/vote', { profileId: p.id, action }).catch(() => {});
    if (deck.length <= 2) loadDeck();
  };

  const page = (body: React.ReactNode) => (
    <div className="public-page"><header><span className="brand">sintonia</span></header>{body}</div>
  );
  if (err) return page(<div className="public-card"><h2>😕</h2><p>{err}</p><Link className="btn btn-outline" to="/">Ir para o Sintonia</Link></div>);
  if (!info) return page(<div className="center-screen"><div className="logo-pulse">💞</div></div>);
  const who = info.owner.name;
  if (info.own) return page(
    <div className="public-card"><h2>💘 Seu link do Matchmaker</h2><p>Mande este link para amigos ou família. Eles vão recomendar perfis para você.</p><Link className="btn btn-primary" to="/matchmaker">Ver meu Matchmaker</Link></div>,
  );
  if (!info.active) return page(
    <div className="public-card"><h2>⏰ Este Matchmaker terminou</h2><p>A sessão de {who} acabou. Peça um link novo para continuar ajudando.</p><Link className="btn btn-outline" to="/">Conhecer o Sintonia</Link></div>,
  );
  if (!token || !info.joinedAs) return page(
    <div className="public-card mm-join">
      {info.owner.photo && <img className="mm-owner" src={media(info.owner.photo)} alt="" />}
      <h2>{who} quer sua ajuda para encontrar alguém 💘</h2>
      <p className="muted">Veja perfis do Sintonia e recomende quem você acha que combina com {who}. Você não curte nem manda mensagem por {who} — só indica, e {who} decide.</p>
      {info.full ? <p className="error">Esta sessão já está cheia.</p> : (
        <form className="form" onSubmit={join}>
          <label className="field"><span>Seu nome (aparece para {who})</span><input required minLength={2} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Lia" /></label>
          <button className="btn btn-primary">Começar</button>
        </form>
      )}
      {!me && <p className="muted small">Tem conta no Sintonia? <Link to="/">Entre</Link> e volte por este link.</p>}
    </div>,
  );
  const top = deck[0];
  return (
    <div className="public-page mm-guest">
      <header><span className="brand">sintonia</span><small>Matchmaker de {who}{count ? ` · ${count} recomendado(s)` : ''}</small></header>
      <div className="deck">
        {loading && !deck.length && <div className="empty"><div className="radar" /><p>Procurando perfis para {who}…</p></div>}
        {done && !deck.length && !loading && (
          <div className="empty"><h3>Você viu todo mundo por enquanto</h3><p className="muted">Volte mais tarde pelo mesmo link: aparecem perfis novos.</p><button className="link" onClick={loadDeck}>Procurar de novo</button></div>
        )}
        {deck.slice(0, 2).reverse().map((p) => {
          const isTop = p.id === top?.id;
          return (
            <SwipeCard key={p.id} ref={isTop ? topRef : undefined} profile={p} top={isTop} onSwipe={(a) => vote(p, a)} onInfo={() => setSheet(p)} />
          );
        })}
        {top?.askedAbout && <div className="banner mm-asked">💬 {who} quer sua opinião sobre este perfil</div>}
      </div>
      <div className="actions">
        <button className="act act-pass" disabled={!top} onClick={() => topRef.current?.fling('pass')} aria-label="Não combina"><Icon name="x" size={30} /></button>
        <button className="act act-like" disabled={!top} onClick={() => topRef.current?.fling('like')} aria-label={`Recomendar para ${who}`}><Icon name="heart" size={30} fill /></button>
      </div>
      <p className="muted center small">❤️ recomenda para {who} · ✕ não combina</p>
      {sheet && <ProfileSheet profile={sheet} onClose={() => setSheet(null)} readOnly />}
    </div>
  );
}
