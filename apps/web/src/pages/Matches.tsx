import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, media, type MatchItem } from '../api';
import { useSession } from '../session';

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'agora';
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}

export default function Matches() {
  const { socket } = useSession();
  const [list, setList] = useState<MatchItem[] | null>(null);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    const load = () => api<MatchItem[]>('/matches').then(setList).catch(() => setList([]));
    load();
    socket?.on('message:new', load);
    socket?.on('match:new', load);
    socket?.on('match:removed', load);
    return () => { socket?.off('message:new', load); socket?.off('match:new', load); socket?.off('match:removed', load); };
  }, [socket]);

  if (!list) return <div className="page"><p className="muted">Carregando…</p></div>;
  const fresh = list.filter((m) => !m.lastMessage);
  const convos = list.filter((m) => m.lastMessage && m.user.name.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="page">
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
