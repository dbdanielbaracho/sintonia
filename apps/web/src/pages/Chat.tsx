import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, media, ApiError, type Message, type Profile } from '../api';
import { AreYouSureDialog, BotherYou } from '../components/AreYouSure';
import { useSession } from '../session';
import { Icon } from '../components/Icon';
import ProfileSheet from '../components/ProfileSheet';
import ReportDialog from '../components/ReportDialog';
import GifPicker from '../components/GifPicker';
import { startCall } from '../components/VideoCall';
import { VerifiedBadge } from '../components/SwipeCard';
import { useCatalog } from '../hooks/useCatalog';
import ShareDateDialog from '../components/ShareDate';
import { isOn } from '../api';

const ICEBREAKERS = ['Qual foi a melhor viagem da sua vida?', 'Pizza de domingo ou churrasco?', 'Que música você tá ouvindo sem parar?'];

export default function Chat() {
  const { matchId = '' } = useParams();
  const [search, setSearch] = useSearchParams();
  const { me, socket, refreshUnread } = useSession();
  const nav = useNavigate();
  const [user, setUser] = useState<Profile | null>(null);
  const [msgs, setMsgs] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [report, setReport] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [gifOpen, setGifOpen] = useState(false);
  const [receipts, setReceipts] = useState(false);
  const [ays, setAys] = useState<string | null>(null);
  const [dateOpen, setDateOpen] = useState(false);
  const catalog = useCatalog();
  const bottom = useRef<HTMLDivElement>(null);
  const typingTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    api(`/matches/${matchId}/messages`).then((d) => {
      setUser(d.user);
      // Veio do app ("Atender no navegador"): liga de volta automaticamente.
      if (search.get('call') === '1') { setSearch({}, { replace: true }); setTimeout(() => startCall(matchId, d.user), 600); }
      setMsgs(d.messages);
      setReceipts(!!d.readReceipts);
      setHasMore(d.messages.length === 50);
      api(`/matches/${matchId}/read`, { body: {} }).then(refreshUnread).catch(() => {});
    }).catch(() => nav('/matches'));
  }, [matchId, nav, refreshUnread]);

  useEffect(() => {
    if (!socket) return;
    const onMsg = (m: Message) => {
      if (m.matchId !== matchId) return;
      setMsgs((l) => (l.some((x) => x.id === m.id) ? l : [...l, m]));
      if (m.senderId !== me?.id) { socket.emit('message:read', { matchId }); setTyping(false); setTimeout(refreshUnread, 300); }
    };
    const onRead = (p: { matchId: string; at: string }) => {
      if (p.matchId === matchId) setMsgs((l) => l.map((m) => (m.senderId === me?.id && !m.readAt ? { ...m, readAt: p.at } : m)));
    };
    const onTyping = (p: { matchId: string; typing: boolean }) => p.matchId === matchId && setTyping(p.typing);
    const onRemoved = (p: { matchId: string }) => p.matchId === matchId && nav('/matches');
    socket.on('message:new', onMsg);
    socket.on('message:read', onRead);
    socket.on('typing', onTyping);
    socket.on('match:removed', onRemoved);
    return () => { socket.off('message:new', onMsg); socket.off('message:read', onRead); socket.off('typing', onTyping); socket.off('match:removed', onRemoved); };
  }, [socket, matchId, me?.id, nav, refreshUnread]);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs.length, typing]);

  const send = async (e?: FormEvent, preset?: string, gifUrl?: string, confirm?: boolean) => {
    e?.preventDefault();
    const body = gifUrl ? '' : (preset ?? text).trim();
    if (!body && !gifUrl) return;
    if (!gifUrl) setText('');
    socket?.emit('typing', { matchId, typing: false });
    // "Tem certeza?": o servidor devolve are_you_sure; a mensagem volta para a caixa até a pessoa decidir.
    const askAgain = () => { setText(body); setAys(body); };
    if (socket?.connected) {
      socket.emit('message:send', { matchId, body, gifUrl, confirm }, (r: any) => {
        if (r.ok) setMsgs((l) => (l.some((x) => x.id === r.message.id) ? l : [...l, r.message]));
        else if (r.code === 'are_you_sure') askAgain();
      });
    } else {
      try {
        const m = await api<Message>(`/matches/${matchId}/messages`, { body: { body, gifUrl, confirm } });
        setMsgs((l) => [...l, m]);
      } catch (err) { if (err instanceof ApiError && err.code === 'are_you_sure') askAgain(); }
    }
  };

  const onType = (v: string) => {
    setText(v);
    socket?.emit('typing', { matchId, typing: true });
    window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(() => socket?.emit('typing', { matchId, typing: false }), 2000);
  };

  const loadOlder = async () => {
    const d = await api(`/matches/${matchId}/messages?before=${encodeURIComponent(msgs[0].createdAt)}`);
    setMsgs((l) => [...d.messages, ...l]);
    setHasMore(d.messages.length === 50);
  };

  const unmatch = async () => {
    if (!confirm(`Desfazer o match com ${user?.name}? A conversa será apagada para os dois.`)) return;
    await api(`/matches/${matchId}`, { method: 'DELETE' });
    nav('/matches');
  };

  if (!user) return null;
  const lastMine = [...msgs].reverse().find((m) => m.senderId === me?.id);

  return (
    <div className="chat">
      <header className="chat-head">
        <button className="icon-btn" onClick={() => nav('/matches')} aria-label="Voltar"><Icon name="back" /></button>
        <button className="chat-who" onClick={() => setSheet(true)}>
          <img src={media(user.photos[0]?.url ?? '')} alt="" />
          <b>{user.name}</b>{user.verified && <VerifiedBadge size={16} />}
        </button>
        {catalog?.features.video && <button className="icon-btn" onClick={() => startCall(matchId, user)} aria-label="Videochamada">📹</button>}
        <button className="icon-btn" onClick={() => setMenu(!menu)} aria-label="Opções"><Icon name="more" /></button>
        {menu && (
          <div className="menu" onClick={() => setMenu(false)}>
            <button onClick={() => setSheet(true)}>Ver perfil</button>
            {isOn(catalog, 'shareMyDate') && <button onClick={() => setDateOpen(true)}>📅 Share My Date: compartilhar encontro</button>}
            <button onClick={unmatch}>Desfazer match</button>
            <button className="danger" onClick={() => setReport(true)}>Denunciar / bloquear</button>
          </div>
        )}
      </header>
      <div className="messages">
        {hasMore && <button className="link center" onClick={loadOlder}>Carregar anteriores</button>}
        {msgs.length === 0 && (
          <div className="chat-empty">
            <img src={media(user.photos[0]?.url ?? '')} alt="" />
            <p>Vocês deram match! Que tal quebrar o gelo?</p>
            {ICEBREAKERS.map((t) => <button key={t} className="chip" onClick={() => send(undefined, t)}>{t}</button>)}
          </div>
        )}
        {msgs.map((m) => {
          const mine = m.senderId === me?.id;
          return (
            <div key={m.id} className={m.gifUrl ? (mine ? 'bubble mine gif' : 'bubble gif') : mine ? 'bubble mine' : 'bubble'}>
              {m.gifUrl ? <img src={m.gifUrl} alt="GIF" loading="lazy" /> : m.body}
              <small>{new Date(m.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</small>
              {m.flagged && !mine && <BotherYou onReport={() => setReport(true)} />}
            </div>
          );
        })}
        {receipts && lastMine?.readAt && msgs[msgs.length - 1]?.id === lastMine.id && <p className="seen">Visto</p>}
        {typing && <div className="bubble typing"><span /><span /><span /></div>}
        <div ref={bottom} />
      </div>
      {gifOpen && <GifPicker onClose={() => setGifOpen(false)} onPick={(url) => { setGifOpen(false); send(undefined, undefined, url); }} />}
      <form className="composer" onSubmit={send}>
        {catalog?.features.gifs && <button type="button" className="gif-btn" onClick={() => setGifOpen(!gifOpen)}>GIF</button>}
        <input placeholder="Escreva uma mensagem" maxLength={2000} value={text} onChange={(e) => onType(e.target.value)} />
        <button className="send" disabled={!text.trim()} aria-label="Enviar"><Icon name="send" /></button>
      </form>
      {ays && <AreYouSureDialog text={ays} onEdit={() => setAys(null)} onSend={() => { const t = ays; setAys(null); setText(''); send(undefined, t, undefined, true); }} />}
      {sheet && <ProfileSheet profile={user} onClose={() => setSheet(false)} onBlocked={() => nav('/matches')} />}
      {dateOpen && <ShareDateDialog matchId={matchId} other={user} onClose={() => setDateOpen(false)} />}
      {report && <ReportDialog user={user} onClose={() => setReport(false)} onDone={() => nav('/matches')} />}
    </div>
  );
}
