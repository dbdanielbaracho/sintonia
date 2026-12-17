import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, canUse, isOn, planFor, PLAN_NAME, type Mode, type Profile } from '../api';
import { ModeBar, ModeSetup } from '../components/Modes';
import { useCatalog } from '../hooks/useCatalog';
import { useSession } from '../session';
import SwipeCard, { type SwipeAction, type SwipeCardHandle } from '../components/SwipeCard';
import ProfileSheet from '../components/ProfileSheet';
import { upsell } from '../components/Paywall';
import { Icon } from '../components/Icon';
import { shareMatchmaker } from './Matchmaker';

interface Usage {
  plan: string; likesLeft: number | null; likesResetAt: string | null; superlikesLeft: number;
  boostsMonthlyLeft: number; boostCredits: number; boostUntil: string | null;
  superBoostCredits: number; superBoostUntil: string | null; superBoostPeak: boolean; superBoostHours: { start: number; end: number };
}
const SETUP_CODES = ['music_setup', 'astro_setup', 'college_setup'];

function Countdown({ until }: { until: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((new Date(until).getTime() - now) / 1000));
  return <>{String(Math.floor(s / 3600)).padStart(2, '0')}:{String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:{String(s % 60).padStart(2, '0')}</>;
}

export default function Discover() {
  const { me, setMatchPopup } = useSession();
  const catalog = useCatalog();
  const nav = useNavigate();
  const [deck, setDeck] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');
  const [info, setInfo] = useState<Profile | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [noteFor, setNoteFor] = useState<Profile | null>(null);
  const [note, setNote] = useState('');
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem('mode') as Mode) || 'for_you');
  const [setup, setSetup] = useState(false);
  const [boostSheet, setBoostSheet] = useState(false);
  const topRef = useRef<SwipeCardHandle>(null);
  const pendingNote = useRef<string | undefined>(undefined);

  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(''), 2800); };
  // Matchmaker: avisa na hora quando um amigo recomenda alguém (o perfil entra no topo da pilha).
  useEffect(() => {
    const on = () => flash('💘 Um amigo recomendou alguém para você');
    window.addEventListener('mm:recommendation', on);
    return () => window.removeEventListener('mm:recommendation', on);
  }, []);
  const refreshUsage = () => api<Usage>('/swipes/usage').then(setUsage).catch(() => {});

  const stackUrl = `/discover?limit=20&mode=${mode}`;
  const load = useCallback(async () => {
    setLoading(true); setSetup(false); setDeck([]);
    try {
      const [list, u] = await Promise.all([api<Profile[]>(stackUrl), api<Usage>('/swipes/usage')]);
      setDeck(list);
      setUsage(u);
    } catch (e: any) {
      if (SETUP_CODES.includes(e.code)) setSetup(true);
      else flash(e.message);
    }
    finally { setLoading(false); }
  }, [stackUrl]);
  useEffect(() => { load(); }, [load]);
  const changeMode = (m: Mode) => {
    if (m === 'double_date') return nav('/double-date');
    localStorage.setItem('mode', m);
    setMode(m);
  };

  const onSwipe = async (p: Profile, action: SwipeAction) => {
    setDeck((d) => d.filter((x) => x.id !== p.id));
    const n = pendingNote.current;
    pendingNote.current = undefined;
    try {
      const r = await api('/swipes', { body: { targetId: p.id, action, ...(n ? { note: n } : {}) } });
      if (r.matched) setMatchPopup({ matchId: r.matchId, user: r.user });
      else if (r.missedMatch) flash(`Você perdeu um match com ${p.name} 💔`);
      refreshUsage();
    } catch (e: any) {
      setDeck((d) => [p, ...d]); // devolve a carta
      if (!upsell(e)) flash(e.message);
    }
    if (deck.length <= 3) api<Profile[]>(stackUrl).then((more) =>
      setDeck((d) => [...d, ...more.filter((m) => !d.some((x) => x.id === m.id) && m.id !== p.id)])).catch(() => {});
  };

  const guard = (action: SwipeAction) => {
    if (action === 'like' && usage?.likesLeft === 0) return upsell({ code: 'out_of_likes', message: `Você usou todas as curtidas. Assine o ${PLAN_NAME[planFor(catalog, 'unlimitedLikes')]} para curtir sem limite.` });
    if (action === 'superlike' && usage?.superlikesLeft === 0) return upsell({ code: 'out_of_superlikes', message: 'Seus Super Likes acabaram.' });
    topRef.current?.fling(action);
  };

  const rewind = async () => {
    try { const p = await api<Profile>('/swipes/rewind', { body: {} }); setDeck((d) => [p, ...d]); }
    catch (e: any) { if (!upsell(e)) flash(e.message); }
  };
  const boost = async () => {
    setBoostSheet(false);
    try { await api('/boost', { body: {} }); flash(`Boost ativado: você aparece primeiro por ${catalog?.limits.boostMinutes ?? 30} minutos ⚡`); refreshUsage(); }
    catch (e: any) { if (!upsell(e)) flash(e.message); }
  };
  const superBoost = async () => {
    setBoostSheet(false);
    if (!usage?.superBoostCredits) return nav('/premium?pack=superboost');
    try { await api('/superboost', { body: {} }); flash(`Super Boost ativado: muito mais gente vai te ver nas próximas ${catalog?.limits.superBoostHours ?? 3} horas 🚀`); refreshUsage(); }
    catch (e: any) { if (!upsell(e)) flash(e.message); }
  };
  const openNote = () => {
    if (!deck.length) return;
    const p = planFor(catalog, 'messageBeforeMatch');
    if (!canUse(me, catalog, 'messageBeforeMatch')) return upsell({ code: `upgrade_${p}`, message: `Mande uma mensagem antes do match com o ${PLAN_NAME[p]}.` });
    setNote(''); setNoteFor(deck[0]);
  };

  const visible = deck.slice(0, 2).reverse();
  const likesPlan = planFor(catalog, 'unlimitedLikes');
  const noteMax = catalog?.limits.noteMaxChars ?? 140;
  const superActive = !!usage?.superBoostUntil && new Date(usage.superBoostUntil) > new Date();
  const boostActive = superActive || (usage?.boostUntil && new Date(usage.boostUntil) > new Date());

  return (
    <div className="discover">
      <ModeBar mode={mode} onChange={changeMode} />
      {me?.passport && canUse(me, catalog, 'passport') && <div className="passport-bar">✈️ Passaporte: {me.passport.city} <button onClick={() => nav('/profile?tab=settings')}>Alterar</button></div>}
      <div className="deck">
        {setup && <ModeSetup mode={mode} onReady={load} />}
        {loading && !deck.length && <div className="empty"><div className="radar" /><p>Procurando pessoas perto de você…</p></div>}
        {!loading && !setup && !deck.length && mode !== 'for_you' && (
          <div className="empty">
            <div className="radar" />
            <h3>Ninguém por aqui ainda</h3>
            <p className="muted">{mode === 'college' ? 'Ainda não tem mais gente da sua faculdade no Sintonia. Volte mais tarde!' : 'Volte mais tarde ou experimente o modo Para você.'}</p>
            <button className="btn btn-outline" onClick={() => changeMode('for_you')}>Ir para Para você</button>
          </div>
        )}
        {!loading && !setup && !deck.length && mode === 'for_you' && (
          <div className="empty">
            <div className="radar" />
            <h3>Acabaram os perfis por aqui</h3>
            <p className="muted">Aumente a distância ou a faixa de idade{isOn(catalog, 'passport') ? ', ou use o Passaporte para procurar em outra cidade' : ''}.</p>
            <button className="btn btn-outline" onClick={() => nav('/profile?tab=settings')}>Ajustar preferências</button>
            <button className="link" onClick={load}>Tentar de novo</button>
          </div>
        )}
        {usage?.likesLeft === 0 && usage.likesResetAt && !!deck.length && (
          <div className="out-of-likes">
            <h3>Suas curtidas acabaram</h3>
            <p>Novas curtidas em <b><Countdown until={usage.likesResetAt} /></b></p>
            <button className="btn btn-primary" onClick={() => nav(`/premium?plan=${likesPlan}`)}>Curtidas ilimitadas com o {PLAN_NAME[likesPlan]}</button>
          </div>
        )}
        {visible.map((p) => {
          const top = p.id === deck[0].id;
          return <SwipeCard key={p.id} ref={top ? topRef : undefined} profile={p} top={top} onSwipe={(a) => onSwipe(p, a)} onInfo={() => setInfo(p)} />;
        })}
      </div>
      <div className="actions">
        {isOn(catalog, 'rewind') && <button className="act act-sm act-rewind" onClick={rewind} aria-label="Voltar"><Icon name="undo" /></button>}
        <button className="act act-pass" disabled={!deck.length} onClick={() => topRef.current?.fling('pass')} aria-label="Não"><Icon name="x" size={30} /></button>
        {isOn(catalog, 'superlike') && <button className="act act-sm act-super" disabled={!deck.length} onClick={() => guard('superlike')} aria-label="Super Like">
          <Icon name="star" fill />{!!usage?.superlikesLeft && <b className="mini-badge">{usage.superlikesLeft}</b>}
        </button>}
        <button className="act act-like" disabled={!deck.length} onClick={() => guard('like')} aria-label="Curtir"><Icon name="heart" size={30} fill /></button>
        {isOn(catalog, 'boost') && <button className={boostActive ? 'act act-sm act-boost on' : 'act act-sm act-boost'} onClick={() => (isOn(catalog, 'superBoost') ? setBoostSheet(true) : boost())} aria-label="Boost">
          <Icon name="bolt" fill />{!!((usage?.boostsMonthlyLeft ?? 0) + (usage?.boostCredits ?? 0)) && <b className="mini-badge boost">{(usage?.boostsMonthlyLeft ?? 0) + (usage?.boostCredits ?? 0)}</b>}
        </button>}
        {isOn(catalog, 'messageBeforeMatch') && <button className="act act-sm act-note" disabled={!deck.length} onClick={openNote} aria-label="Mensagem antes do match"><Icon name="chat" /></button>}
      </div>
      {usage?.likesLeft != null && usage.likesLeft > 0 && usage.likesLeft <= 10 && <p className="muted center">{usage.likesLeft} curtidas restantes</p>}
      {toast && <div className="toast">{toast}</div>}
      {info && <ProfileSheet profile={info} onClose={() => setInfo(null)} onBlocked={() => setDeck((d) => d.filter((x) => x.id !== info.id))}
        onAskFriends={isOn(catalog, 'matchmaker') ? async () => {
          try { const r = await shareMatchmaker(info.id); if (r === 'copied') flash('Link do Matchmaker copiado. Mande para seus amigos!'); }
          catch (e: any) { flash(e.message); }
        } : undefined} />}
      {noteFor && (
        <div className="sheet-backdrop" onClick={() => setNoteFor(null)}>
          <div className="dialog" onClick={(e) => e.stopPropagation()}>
            <h3>Mensagem para {noteFor.name}</h3>
            <p className="muted">Vai junto com sua curtida. Se der match, ela abre a conversa.</p>
            <textarea rows={3} maxLength={noteMax} autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="Escreva algo que puxe assunto…" />
            <small className="muted">{note.length}/{noteMax}</small>
            <button className="btn btn-primary" disabled={!note.trim()} onClick={() => { pendingNote.current = note.trim(); setNoteFor(null); topRef.current?.fling('like'); }}>Curtir com mensagem</button>
            <button className="btn btn-outline" disabled={!note.trim() || usage?.superlikesLeft === 0} onClick={() => { pendingNote.current = note.trim(); setNoteFor(null); topRef.current?.fling('superlike'); }}>⭐ Super Like com mensagem</button>
          </div>
        </div>
      )}
      {boostSheet && (
        <div className="sheet-backdrop" onClick={() => setBoostSheet(false)}>
          <div className="dialog boost-sheet" onClick={(e) => e.stopPropagation()}>
            <h3>Seja visto por mais gente</h3>
            <button className="boost-option" disabled={!!boostActive} onClick={boost}>
              <span className="boost-icon">⚡</span>
              <div><b>Boost</b><small>Fique entre os primeiros perfis da sua região por {catalog?.limits.boostMinutes ?? 30} minutos.</small>
                <small className="muted">{(usage?.boostsMonthlyLeft ?? 0) + (usage?.boostCredits ?? 0)} disponível(is)</small></div>
            </button>
            <button className="boost-option super" disabled={superActive || (!usage?.superBoostPeak && !!usage?.superBoostCredits)} onClick={superBoost}>
              <span className="boost-icon">🚀</span>
              <div><b>Super Boost</b><small>Muito mais visibilidade por {catalog?.limits.superBoostHours ?? 3} horas, no horário de pico, quando tem mais gente no app.</small>
                <small className="muted">
                  {superActive ? 'Ativo agora' : !usage?.superBoostCredits ? 'Comprar Super Boost' : usage.superBoostPeak ? `${usage.superBoostCredits} disponível(is) — ative agora` : `Disponível das ${usage.superBoostHours.start}h às ${usage.superBoostHours.end}h`}
                </small></div>
            </button>
            <button className="link" onClick={() => setBoostSheet(false)}>Agora não</button>
          </div>
        </div>
      )}
      {superActive && <div className="banner">🚀 Super Boost ativo: seu perfil está em destaque.</div>}
      {!me?.discoverable && <div className="banner">Seu perfil está oculto. Ative em Perfil → "Aparecer na descoberta".</div>}
      {me?.incognito && <div className="banner">🕶️ Modo Incógnito: só quem você curtir vai te ver.</div>}
    </div>
  );
}
