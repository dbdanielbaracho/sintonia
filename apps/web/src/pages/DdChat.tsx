// Chat em grupo do Double Date (as duas duplas juntas).
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, media, ApiError, type Profile } from '../api';
import { useSession } from '../session';
import { useCatalog } from '../hooks/useCatalog';
import { Icon } from '../components/Icon';
import ProfileSheet from '../components/ProfileSheet';
import ReportDialog from '../components/ReportDialog';
import GifPicker from '../components/GifPicker';
import { AreYouSureDialog, BotherYou } from '../components/AreYouSure';

interface DdMessage { id: string; matchId: string; senderId: string; body: string; gifUrl: string | null; flagged: boolean; createdAt: string }

export default function DdChat() {
  const { matchId = '' } = useParams();
  const { me, socket } = useSession();
  const catalog = useCatalog();
  const nav = useNavigate();
  const [members, setMembers] = useState<Profile[]>([]);
  const [msgs, setMsgs] = useState<DdMessage[]>([]);
  const [text, setText] = useState('');
  const [gifOpen, setGifOpen] = useState(false);
  const [sheet, setSheet] = useState<Profile | null>(null);
  const [report, setReport] = useState<Profile | null>(null);
  const [menu, setMenu] = useState(false);
  const [ays, setAys] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api(`/dd/matches/${matchId}/messages`).then((d) => {
      setMembers(d.members); setMsgs(d.messages);
      api(`/dd/matches/${matchId}/read`, { body: {} }).catch(() => {});
    }).catch(() => nav('/double-date'));
  }, [matchId, nav]);
  useEffect(() => {
    if (!socket) return;
    const onMsg = (m: DdMessage) => {
      if (m.matchId !== matchId) return;
      setMsgs((l) => (l.some((x) => x.id === m.id) ? l : [...l, m]));
      if (m.senderId !== me?.id) api(`/dd/matches/${matchId}/read`, { body: {} }).catch(() => {});
    };
    const onRemoved = (p: { matchId: string }) => p.matchId === matchId && nav('/double-date');
    socket.on('dd:message', onMsg); socket.on('dd:match-removed', onRemoved);
    return () => { socket.off('dd:message', onMsg); socket.off('dd:match-removed', onRemoved); };
  }, [socket, matchId, me?.id, nav]);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs.length]);

  const send = async (e?: FormEvent, preset?: string, gifUrl?: string, confirm?: boolean) => {
    e?.preventDefault();
    const body = gifUrl ? '' : (preset ?? text).trim();
    if (!body && !gifUrl) return;
    if (!gifUrl) setText('');
    try {
      const m = await api<DdMessage>(`/dd/matches/${matchId}/messages`, { body: { body, gifUrl, confirm } });
      setMsgs((l) => (l.some((x) => x.id === m.id) ? l : [...l, m]));
    } catch (err) {
      if (err instanceof ApiError && err.code === 'are_you_sure') { setText(body); setAys(body); }
    }
  };
  const leave = async () => {
    if (!confirm('Sair desta conversa em grupo? O match entre as duplas será desfeito para todos.')) return;
    await api(`/dd/matches/${matchId}`, { method: 'DELETE' }).catch(() => {});
    nav('/double-date');
  };

  const others = members.filter((m) => m.id !== me?.id);
  const who = (id: string) => members.find((m) => m.id === id);

  return (
    <div className="chat">
      <header className="chat-head">
        <button className="icon-btn" onClick={() => nav('/double-date')} aria-label="Voltar"><Icon name="back" /></button>
        <div className="chat-who">
          <div className="dd-avatars">{others.map((m) => <img key={m.id} src={media(m.photos[0]?.url ?? '')} alt="" onClick={() => setSheet(m)} />)}</div>
          <b>{others.map((m) => m.name).join(', ')}</b>
        </div>
        <button className="icon-btn" onClick={() => setMenu(!menu)} aria-label="Opções"><Icon name="more" /></button>
        {menu && (
          <div className="menu" onClick={() => setMenu(false)}>
            {others.map((m) => <button key={m.id} onClick={() => setSheet(m)}>Ver perfil de {m.name}</button>)}
            <button onClick={leave}>Sair da conversa</button>
            {others.map((m) => <button key={`r${m.id}`} className="danger" onClick={() => setReport(m)}>Denunciar {m.name}</button>)}
          </div>
        )}
      </header>
      <div className="messages">
        {msgs.length === 0 && (
          <div className="chat-empty">
            <div className="dd-avatars big">{others.map((m) => <img key={m.id} src={media(m.photos[0]?.url ?? '')} alt="" />)}</div>
            <p>Deu match entre as duplas! Que tal sugerir um programa a quatro?</p>
            {['Bora num barzinho sexta?', 'Que tal um boliche no fim de semana?', 'Karaokê, alguém topa?'].map((t) => <button key={t} className="chip" onClick={() => send(undefined, t)}>{t}</button>)}
          </div>
        )}
        {msgs.map((m) => {
          const mine = m.senderId === me?.id;
          const author = who(m.senderId);
          return (
            <div key={m.id} className={`dd-msg ${mine ? 'mine' : ''}`}>
              {!mine && <small className="dd-author">{author?.name}</small>}
              <div className={m.gifUrl ? (mine ? 'bubble mine gif' : 'bubble gif') : mine ? 'bubble mine' : 'bubble'}>
                {m.gifUrl ? <img src={m.gifUrl} alt="GIF" loading="lazy" /> : m.body}
                <small>{new Date(m.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</small>
                {m.flagged && !mine && author && <BotherYou onReport={() => setReport(author)} />}
              </div>
            </div>
          );
        })}
        <div ref={bottom} />
      </div>
      {gifOpen && <GifPicker onClose={() => setGifOpen(false)} onPick={(url) => { setGifOpen(false); send(undefined, undefined, url); }} />}
      <form className="composer" onSubmit={send}>
        {catalog?.features.gifs && <button type="button" className="gif-btn" onClick={() => setGifOpen(!gifOpen)}>GIF</button>}
        <input placeholder="Mensagem para o grupo" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
        <button className="send" disabled={!text.trim()} aria-label="Enviar"><Icon name="send" /></button>
      </form>
      {ays && <AreYouSureDialog text={ays} onEdit={() => setAys(null)} onSend={() => { const t = ays; setAys(null); setText(''); send(undefined, t, undefined, true); }} />}
      {sheet && <ProfileSheet profile={sheet} onClose={() => setSheet(null)} />}
      {report && <ReportDialog user={report} onClose={() => setReport(null)} onDone={() => { setReport(null); nav('/double-date'); }} />}
    </div>
  );
}
