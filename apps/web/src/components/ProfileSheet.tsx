import { useState } from 'react';
import { media, GENDER_LABEL, goalLabel, type Profile } from '../api';
import { useCatalog } from '../hooks/useCatalog';
import { Icon } from './Icon';
import ReportDialog from './ReportDialog';
import { VerifiedBadge } from './SwipeCard';

// readOnly: perfil aberto pelo link do Share My Date (só para ver). onAskFriends: "Pedir opinião aos amigos" (Matchmaker).
export default function ProfileSheet({ profile, onClose, onBlocked, readOnly, onAskFriends }: {
  profile: Profile; onClose: () => void; onBlocked?: () => void; readOnly?: boolean; onAskFriends?: () => void;
}) {
  const [reporting, setReporting] = useState(false);
  const catalog = useCatalog();
  const goal = goalLabel(profile.relationshipGoal);
  const life = Object.entries(profile.lifestyle ?? {});
  // Intercala fotos e blocos de informação, como o perfil expandido do Tinder.
  const blocks: React.ReactNode[] = [];
  if (profile.bio) blocks.push(<section key="bio"><h4>Sobre mim</h4><p className="bio">{profile.bio}</p></section>);
  if (goal) blocks.push(<section key="goal"><h4>Procurando</h4><p className="big-goal">{goal.emoji} {goal.label}</p></section>);
  (profile.prompts ?? []).forEach((p, i) => blocks.push(<section key={`p${i}`} className="prompt-card"><small>{p.q}</small><b>{p.a}</b></section>));
  if (life.length || profile.heightCm) blocks.push(
    <section key="life"><h4>Mais sobre mim</h4><div className="chips">
      {profile.heightCm && <span className="chip">📏 {profile.heightCm} cm</span>}
      {life.map(([k, v]) => <span key={k} className="chip" title={catalog?.lifestyle[k]?.label}>{v}</span>)}
    </div></section>,
  );
  if (profile.interests.length) blocks.push(<section key="int"><h4>Interesses</h4><div className="chips">{profile.interests.map((i) => <span key={i} className="chip">{i}</span>)}</div></section>);
  if (profile.anthem) blocks.push(
    <section key="anthem"><h4>Meu hino</h4><div className="anthem">
      {profile.anthem.image ? <img src={profile.anthem.image} alt="" /> : <span>🎵</span>}
      <div><b>{profile.anthem.title}</b><small>{profile.anthem.artist}</small></div>
      {profile.anthem.spotifyId && <a href={`https://open.spotify.com/track/${profile.anthem.spotifyId}`} target="_blank" rel="noreferrer">Ouvir</a>}
      {profile.anthem.appleId && <a href={`https://music.apple.com/br/song/${profile.anthem.appleId}`} target="_blank" rel="noreferrer">Ouvir</a>}
    </div></section>,
  );
  if (profile.songs?.length) blocks.push(
    <section key="songs"><h4>Minhas músicas</h4>
      {profile.songs.slice(0, 6).map((s) => (
        <div key={s.appleId ?? s.title} className="anthem">
          {s.image ? <img src={s.image} alt="" /> : <span>🎵</span>}
          <div><b>{s.title}</b><small>{s.artist}</small></div>
          {s.appleId && <a href={`https://music.apple.com/br/song/${s.appleId}`} target="_blank" rel="noreferrer">Ouvir</a>}
        </div>
      ))}
      {profile.songs.length > 6 && <small className="muted">+ {profile.songs.length - 6} músicas</small>}
    </section>,
  );
  const rest = profile.photos.slice(1);
  const flow: React.ReactNode[] = [];
  const n = Math.max(blocks.length, rest.length);
  for (let i = 0; i < n; i++) {
    if (blocks[i]) flow.push(blocks[i]);
    if (rest[i]) flow.push(<img key={rest[i].id} className="sheet-photo" src={media(rest[i].url)} alt="" />);
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <button className="sheet-close" onClick={onClose} aria-label="Fechar"><Icon name="x" /></button>
        {profile.photos[0] && <img className="sheet-photo" src={media(profile.photos[0].url)} alt="" />}
        <div className="sheet-body">
          <h2>{profile.name}, {profile.age} {profile.verified && <VerifiedBadge />}</h2>
          <p className="muted">
            {GENDER_LABEL[profile.gender]}
            {profile.city && ` · ${profile.city}`}
            {profile.distanceKm != null && ` · a ${profile.distanceKm} km`}
          </p>
          {profile.job && <p><Icon name="briefcase" size={16} /> {profile.job}</p>}
          {profile.school && <p>🎓 {profile.school}</p>}
          {profile.college && <p>🎓 Estuda na {profile.college} <small className="muted">(e-mail confirmado)</small></p>}
          {profile.zodiac && <p>{profile.zodiac.emoji} {profile.zodiac.label}{profile.compatibility != null && ` · ${profile.compatibility}% compatível com você`}</p>}
          {profile.instagram && (
            <a className="insta-link" href={`https://www.instagram.com/${profile.instagram}/`} target="_blank" rel="noreferrer">
              <span className="insta-icon" aria-hidden>◎</span> @{profile.instagram}
            </a>
          )}
          {profile.note && <p className="note-inline">💬 “{profile.note}”</p>}
          {profile.reason && <p className="muted">✨ {profile.reason}</p>}
        </div>
        <div className="sheet-flow">{flow}</div>
        {!readOnly && <div className="sheet-body">
          {onAskFriends && <button className="btn btn-outline" onClick={onAskFriends}>💘 Pedir opinião aos amigos</button>}
          <button className="btn btn-outline danger" onClick={() => setReporting(true)}>
            <Icon name="shield" size={18} /> Denunciar ou bloquear {profile.name}
          </button>
        </div>}
      </div>
      {reporting && (
        <ReportDialog user={profile} onClose={() => setReporting(false)} onDone={() => { setReporting(false); onBlocked?.(); onClose(); }} />
      )}
    </div>
  );
}
