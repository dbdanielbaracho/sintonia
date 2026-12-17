// Double Date: forme dupla com um amigo, deslize outras duplas e converse em grupo quando der match.
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, media, type DdCard, type DdMatch, type DdPair, type Profile } from '../api';
import { useSession } from '../session';
import { useCatalog } from '../hooks/useCatalog';
import { Icon } from '../components/Icon';
import ProfileSheet from '../components/ProfileSheet';
import { timeAgo } from './Matches';

interface Pairs { maxFriends: number; pairs: DdPair[]; invite: { code: string; url: string } | null }

function InviteBox({ invite, onCreate, onCancel, disabled }: { invite: Pairs['invite']; onCreate: () => void; onCancel: () => void; disabled?: boolean }) {
  const [copied, setCopied] = useState(false);
  if (!invite) return <button className="btn btn-primary" disabled={disabled} onClick={onCreate}>Convidar um amigo</button>;
  const text = `Bora fazer um Double Date no Sintonia? Entra pelo meu convite: ${invite.url}`;
  return (
    <div className="dd-invite">
      <p className="muted small">Mande este link para o amigo ou amiga. Quando aceitar, vocês viram uma dupla.</p>
      <input readOnly value={invite.url} onFocus={(e) => e.target.select()} />
      <div className="row">
        <button className="btn btn-primary" onClick={async () => {
          if (navigator.share) { try { await navigator.share({ title: 'Double Date no Sintonia', text, url: invite.url }); return; } catch { /* cancelado */ } }
          await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000);
        }}>{copied ? 'Copiado ✓' : 'Compartilhar convite'}</button>
        <button className="btn btn-outline" onClick={onCancel}>Cancelar</button>
      </div>
    </div>
  );
}

function PairCard({ card, onInfo }: { card: DdCard; onInfo: (p: Profile) => void }) {
  return (
    <div className="dd-card">
      {card.likedYou && <div className="super-ribbon">👯 Essa dupla curtiu vocês</div>}
      <div className="dd-photos">
        {card.members.map((p) => (
          <button key={p.id} className="dd-person" onClick={() => onInfo(p)} style={{ backgroundImage: `url(${media(p.photos[0]?.url ?? '')})` }}>
            <span>{p.name}, {p.age} {p.verified && '✔︎'}</span>
          </button>
        ))}
      </div>
      <p className="muted small center">Toque em cada pessoa para ver o perfil</p>
    </div>
  );
}

export default function DoubleDate() {
  const { socket } = useSession();
  const catalog = useCatalog();
  const nav = useNavigate();
  const [data, setData] = useState<Pairs | null>(null);
  const [pairId, setPairId] = useState<string>('');
  const [deck, setDeck] = useState<DdCard[]>([]);
  const [chats, setChats] = useState<DdMatch[]>([]);
  const [info, setInfo] = useState<Profile | null>(null);
  const [toast, setToast] = useState('');
  const [popup, setPopup] = useState<{ matchId: string; members: Profile[] } | null>(null);
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(''), 2800); };

  const loadPairs = useCallback(async () => {
    try {
      const d = await api<Pairs>('/dd/pairs');
      setData(d);
      setPairId((cur) => (d.pairs.some((p) => p.id === cur) ? cur : d.pairs[0]?.id ?? ''));
    } catch (e: any) { flash(e.message); }
    api<DdMatch[]>('/dd/matches').then(setChats).catch(() => {});
  }, []);
  useEffect(() => { loadPairs(); }, [loadPairs]);
  useEffect(() => { if (pairId) api<DdCard[]>(`/dd/discover?pairId=${pairId}`).then(setDeck).catch((e) => flash(e.message)); else setDeck([]); }, [pairId]);
  useEffect(() => {
    if (!socket) return;
    const onPair = () => loadPairs();
    const onMatch = (p: { matchId: string; members: Profile[] }) => { setPopup(p); loadPairs(); };
    const onMsg = () => api<DdMatch[]>('/dd/matches').then(setChats).catch(() => {});
    socket.on('dd:pair', onPair); socket.on('dd:match', onMatch); socket.on('dd:message', onMsg);
    return () => { socket.off('dd:pair', onPair); socket.off('dd:match', onMatch); socket.off('dd:message', onMsg); };
  }, [socket, loadPairs]);

  const swipe = async (action: 'like' | 'pass') => {
    const card = deck[0];
    if (!card) return;
    setDeck((d) => d.slice(1));
    try {
      const r = await api('/dd/swipes', { body: { pairId, targetPairId: card.pairId, action } });
      if (r.matched) setPopup({ matchId: r.matchId, members: r.members });
      else if (action === 'like') flash('Curtida enviada! Se alguém da outra dupla curtir vocês, dá match.');
    } catch (e: any) { setDeck((d) => [card, ...d]); flash(e.message); }
    if (deck.length <= 3) api<DdCard[]>(`/dd/discover?pairId=${pairId}`).then((more) => setDeck((d) => [...d, ...more.filter((m) => !d.some((x) => x.pairId === m.pairId) && m.pairId !== card.pairId)])).catch(() => {});
  };

  const invite = async () => { try { await api('/dd/invite', { body: {} }); loadPairs(); } catch (e: any) { flash(e.message); } };
  const cancelInvite = async () => { await api('/dd/invite', { method: 'DELETE' }).catch(() => {}); loadPairs(); };
  const leave = async (p: DdPair) => {
    if (!confirm(`Desfazer a dupla com ${p.friend.name}? As conversas em grupo dessa dupla serão encerradas.`)) return;
    await api(`/dd/pairs/${p.id}`, { method: 'DELETE' }).catch(() => {});
    loadPairs();
  };

  if (!data) return <div className="page"><p className="muted">Carregando…</p></div>;
  const max = data.maxFriends ?? catalog?.limits.doubleDateFriends ?? 3;

  return (
    <div className="page dd">
      <div className="row between">
        <button className="icon-btn" onClick={() => nav('/')} aria-label="Voltar"><Icon name="back" /></button>
        <h2>👯 Double Date</h2>
        <span />
      </div>

      {!data.pairs.length ? (
        <div className="empty mode-setup">
          <div className="big-emoji">👯</div>
          <h3>Encontros em dupla</h3>
          <p className="muted">Chame um amigo ou amiga, formem uma dupla e conheçam outras duplas. Quando uma pessoa de cada dupla curtir a outra, abre um chat em grupo com os quatro.</p>
          <InviteBox invite={data.invite} onCreate={invite} onCancel={cancelInvite} />
        </div>
      ) : (
        <>
          <div className="dd-pairs">
            {data.pairs.map((p) => (
              <button key={p.id} className={p.id === pairId ? 'dd-pair on' : 'dd-pair'} onClick={() => setPairId(p.id)}>
                <img src={media(p.friend.photos[0]?.url ?? '')} alt="" /><span>Você + {p.friend.name}</span>
              </button>
            ))}
          </div>

          <div className="dd-deck">
            {deck[0] ? <PairCard card={deck[0]} onInfo={setInfo} /> : (
              <div className="empty"><div className="radar" /><h3>Acabaram as duplas por aqui</h3><p className="muted">Chame mais amigos para o Sintonia ou volte mais tarde.</p></div>
            )}
          </div>
          <div className="actions">
            <button className="act act-pass" disabled={!deck.length} onClick={() => swipe('pass')} aria-label="Não"><Icon name="x" size={30} /></button>
            <button className="act act-like" disabled={!deck.length} onClick={() => swipe('like')} aria-label="Curtir dupla"><Icon name="heart" size={30} fill /></button>
          </div>

          {!!chats.length && <h3 className="section">Conversas em grupo</h3>}
          <ul className="convos">
            {chats.map((c) => (
              <li key={c.matchId}>
                <Link to={`/double-date/chat/${c.matchId}`}>
                  <div className="dd-avatars">{c.members.map((m) => <img key={m.id} src={media(m.photos[0]?.url ?? '')} alt="" />)}</div>
                  <div className="convo-text">
                    <div className="convo-top"><b>{c.members.map((m) => m.name).join(', ')}</b>{c.lastMessage && <small>{timeAgo(c.lastMessage.createdAt)}</small>}</div>
                    <p className={c.unread ? 'unread' : ''}>{c.lastMessage ? `${c.lastMessage.mine ? 'Você: ' : ''}${c.lastMessage.body}` : 'Novo match! Mandem a primeira mensagem.'}</p>
                  </div>
                  {c.unread > 0 && <b className="badge">{c.unread}</b>}
                </Link>
              </li>
            ))}
          </ul>

          <h3 className="section">Minhas duplas <small className="muted">({data.pairs.length}/{max})</small></h3>
          {data.pairs.map((p) => (
            <div key={p.id} className="row between">
              <span>Você + {p.friend.name}</span>
              <button className="link inline danger" onClick={() => leave(p)}>Desfazer dupla</button>
            </div>
          ))}
          {data.pairs.length < max && <InviteBox invite={data.invite} onCreate={invite} onCancel={cancelInvite} />}
        </>
      )}

      {info && <ProfileSheet profile={info} onClose={() => setInfo(null)} />}
      {popup && (
        <div className="sheet-backdrop" onClick={() => setPopup(null)}>
          <div className="dialog center" onClick={(e) => e.stopPropagation()}>
            <div className="big-emoji">👯‍♀️🎉</div>
            <h3>Deu match no Double Date!</h3>
            <div className="dd-avatars big">{popup.members.map((m) => <img key={m.id} src={media(m.photos[0]?.url ?? '')} alt="" />)}</div>
            <p className="muted">{popup.members.map((m) => m.name).join(', ')} e você estão num chat em grupo.</p>
            <button className="btn btn-primary" onClick={() => nav(`/double-date/chat/${popup.matchId}`)}>Ir para o chat</button>
            <button className="link" onClick={() => setPopup(null)}>Continuar deslizando</button>
          </div>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

// Página aberta pelo link do convite.
export function DdInvite() {
  const { code = '' } = useParams();
  const nav = useNavigate();
  const [inv, setInv] = useState<{ inviter: { name: string; age: number; photo: string | null }; own: boolean } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api(`/dd/invite/${code}`).then(setInv).catch((e) => setError(e.message)); }, [code]);
  const accept = async () => {
    setBusy(true); setError('');
    try { await api(`/dd/invite/${code}/accept`, { body: {} }); nav('/double-date'); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="page">
      <div className="empty mode-setup">
        <div className="big-emoji">👯</div>
        {inv ? (
          <>
            {inv.inviter.photo && <img className="dd-inviter" src={media(inv.inviter.photo)} alt="" />}
            <h3>{inv.own ? 'Este é o seu convite' : `${inv.inviter.name} te chamou para um Double Date`}</h3>
            <p className="muted">{inv.own ? 'Mande o link para um amigo ou amiga aceitar.' : 'Aceite para formar uma dupla e conhecer outras duplas juntos.'}</p>
            {!inv.own && <button className="btn btn-primary" disabled={busy} onClick={accept}>Aceitar e formar dupla</button>}
          </>
        ) : !error && <p className="muted">Carregando…</p>}
        {error && <p className="error">{error}</p>}
        <button className="link" onClick={() => nav('/')}>Voltar</button>
      </div>
    </div>
  );
}
