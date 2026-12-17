import { BrowserPush } from '../components/Notifications';
import { pushState, type PushState } from '../push';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, media, type DdMatch, type MatchItem } from '../api';
import { useSession } from '../session';

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'agora';
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}

// Convite para ativar as notificações do navegador (some se a pessoa ativar ou dispensar).
function PushPrompt() {
  const [hidden, setHidden] = useState(() => localStorage.getItem('push-ask') === 'no');
  const [state, setState] = useState<PushState | null>(null);
  useEffect(() => { pushState().then(setState); }, []);
  if (hidden || (state !== 'off' && state !== 'ios-install')) return null;
  return (
    <div className="push-prompt">
      <button className="push-x" aria-label="Agora não" onClick={() => { localStorage.setItem('push-ask', 'no'); setHidden(true); }}>✕</button>
      <b>🔔 Saiba na hora quando chegar mensagem</b>
      <BrowserPush compact onChange={setState} />
    </div>
  );
}

export default function Matches() {
  const { socket } = useSession();
  const [list, setList] = useState<MatchItem[] | null>(null);
  const [filter, setFilter] = useState('');
  const [groups, setGroups] = useState<DdMatch[]>([]);

  useEffect(() => {
    const load = () => {
      api<MatchItem[]>('/matches').then(setList).catch(() => setList([]));
      api<DdMatch[]>('/dd/matches').then(setGroups).catch(() => setGroups([]));
    };
    load();
    socket?.on('message:new', load);
    socket?.on('match:new', load);
    socket?.on('match:removed', load);
    socket?.on('dd:message', load);
    socket?.on('dd:match', load);
    return () => { socket?.off('message:new', load); socket?.off('match:new', load); socket?.off('match:removed', load); socket?.off('dd:message', load); socket?.off('dd:match', load); };
  }, [socket]);

  if (!list) return <div className="page"><p className="muted">Carregando…</p></div>;
  const fresh = list.filter((m) => !m.lastMessage);
  const convos = list.filter((m) => m.lastMessage && m.user.name.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="page">
      <PushPrompt />
      <h3 className="section">Novos matches</h3>
      {fresh.length === 0 ? <p className="muted">Nenhum match novo. Continue deslizando!</p> : (
        <div className="new-matches">
          {fresh.map((m) => (
            <Link key={m.matchId} to={`/chat/${m.matchId}`} className="new-match">
              <img src={media(m.user.photos[0]?.url ?? '')} alt="" />
              <span>{m.user.name}</span>
            </Link>
          ))}
        </div>
      )}
      {groups.length > 0 && <>
        <h3 className="section">Double Date 👯</h3>
        <ul className="convos">
          {groups.map((c) => (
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
      </>}
      <h3 className="section">Mensagens</h3>
      {list.some((m) => m.lastMessage) && <input className="search" placeholder="Buscar conversa" value={filter} onChange={(e) => setFilter(e.target.value)} />}
      {convos.length === 0 && <p className="muted">Quando você conversar com seus matches, as conversas aparecem aqui.</p>}
      <ul className="convos">
        {convos.map((m) => (
          <li key={m.matchId}>
            <Link to={`/chat/${m.matchId}`}>
              <img src={media(m.user.photos[0]?.url ?? '')} alt="" />
              <div className="convo-text">
                <div className="convo-top"><b>{m.user.name}</b><small>{timeAgo(m.lastMessage!.createdAt)}</small></div>
                <p className={m.unread ? 'unread' : ''}>{m.lastMessage!.mine && 'Você: '}{m.lastMessage!.body}</p>
              </div>
              {m.unread > 0 && <b className="badge">{m.unread}</b>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
