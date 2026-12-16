import { useNavigate } from 'react-router-dom';
import { useSession } from '../session';
import { media } from '../api';

export default function MatchModal() {
  const { matchPopup, setMatchPopup, me } = useSession();
  const nav = useNavigate();
  if (!matchPopup || !me) return null;
  const close = () => setMatchPopup(null);
  return (
    <div className="match-modal">
      <h1>Deu match!</h1>
      <p>Você e {matchPopup.user.name} se curtiram.</p>
      <div className="match-avatars">
        <img src={media(me.photos[0]?.url ?? '')} alt="" />
        <img src={media(matchPopup.user.photos[0]?.url ?? '')} alt="" />
      </div>
      <button className="btn btn-primary" onClick={() => { close(); nav(`/chat/${matchPopup.matchId}`); }}>Enviar mensagem</button>
      <button className="btn btn-ghost-light" onClick={close}>Continuar deslizando</button>
    </div>
  );
}
