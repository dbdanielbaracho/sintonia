import { forwardRef, useImperativeHandle, useState } from 'react';
import { motion, useMotionValue, useTransform, animate } from 'motion/react';
import { media, goalLabel, type Profile } from '../api';
import { Icon } from './Icon';
import { ModeHighlight } from './Modes';

export type SwipeAction = 'like' | 'pass' | 'superlike';
export interface SwipeCardHandle { fling: (a: SwipeAction) => void }

interface Props { profile: Profile; top: boolean; onSwipe: (a: SwipeAction) => void; onInfo: () => void }

export const VerifiedBadge = ({ size = 20 }: { size?: number }) => (
  <svg className="verified" width={size} height={size} viewBox="0 0 24 24" aria-label="Perfil verificado"><title>Perfil verificado</title>
    <path fill="#1d9bf0" d="M12 1l2.6 2.2 3.4-.4.9 3.3 3 1.6-1.2 3.2 1.2 3.2-3 1.6-.9 3.3-3.4-.4L12 23l-2.6-2.2-3.4.4-.9-3.3-3-1.6 1.2-3.2L2.1 9.9l3-1.6.9-3.3 3.4.4z" />
    <path fill="#fff" d="M10.6 15.6l-3.2-3.2 1.4-1.4 1.8 1.8 4.6-4.6 1.4 1.4z" />
  </svg>
);

// O que aparece embaixo de cada foto, como no Tinder: 1ª foto = básico; depois bio, perguntas, estilo de vida…
function CardInfo({ p, photo }: { p: Profile; photo: number }) {
  const goal = goalLabel(p.relationshipGoal);
  const pages: React.ReactNode[] = [];
  pages.push(
    <>
      {p.recentlyActive && <p className="active-dot">Ativo recentemente</p>}
      {goal && <span className="goal-tag">{goal.emoji} {goal.label}</span>}
      {p.job && <p><Icon name="briefcase" size={16} /> {p.job}</p>}
      {p.distanceKm != null && <p><Icon name="pin" size={16} /> a {p.distanceKm} km</p>}
    </>,
  );
  if (p.bio) pages.push(<p className="card-bio">{p.bio}</p>);
  for (const pr of p.prompts ?? []) pages.push(<div className="card-prompt"><small>{pr.q}</small><b>{pr.a}</b></div>);
  const life = Object.values(p.lifestyle ?? {});
  if (life.length || p.heightCm) pages.push(
    <div className="chips small">{p.heightCm && <span className="chip">📏 {p.heightCm} cm</span>}{life.map((v) => <span key={v} className="chip">{v}</span>)}</div>,
  );
  if (p.interests.length) pages.push(<div className="chips small">{p.interests.map((i) => <span key={i} className="chip">{i}</span>)}</div>);
  if (p.anthem) pages.push(<p>🎵 <b>{p.anthem.title}</b> · {p.anthem.artist}</p>);
  return <>{pages[Math.min(photo, pages.length - 1)]}</>;
}

const SwipeCard = forwardRef<SwipeCardHandle, Props>(({ profile, top, onSwipe, onInfo }, ref) => {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useTransform(x, [-300, 300], [-18, 18]);
  const likeOpacity = useTransform(x, [30, 140], [0, 1]);
  const nopeOpacity = useTransform(x, [-140, -30], [1, 0]);
  const superOpacity = useTransform(y, [-140, -40], [1, 0]);
  const [photo, setPhoto] = useState(0);
  const [gone, setGone] = useState(false);

  const fling = async (a: SwipeAction) => {
    if (gone) return;
    setGone(true);
    const w = window.innerWidth;
    await Promise.all(
      a === 'superlike'
        ? [animate(y, -window.innerHeight, { duration: 0.35 })]
        : [animate(x, a === 'like' ? w : -w, { duration: 0.35 }), animate(y, 40, { duration: 0.35 })],
    );
    onSwipe(a);
  };
  useImperativeHandle(ref, () => ({ fling }));

  const photos = profile.photos.length ? profile.photos : [{ id: 'x', url: '' }];

  return (
    <motion.div
      className="card"
      style={{ x, y, rotate, zIndex: top ? 2 : 1, scale: top ? 1 : 0.95 }}
      drag={top && !gone}
      dragSnapToOrigin
      dragElastic={0.9}
      onDragEnd={(_, info) => {
        if (info.offset.y < -130 && Math.abs(info.offset.x) < 120) fling('superlike');
        else if (info.offset.x > 130 || info.velocity.x > 800) fling('like');
        else if (info.offset.x < -130 || info.velocity.x < -800) fling('pass');
      }}
    >
      <div className="card-photo" style={{ backgroundImage: photos[photo].url ? `url(${media(photos[photo].url)})` : undefined }}>
        <div className="photo-bars">{photos.map((p, i) => <span key={p.id} className={i === photo ? 'on' : ''} />)}</div>
        <button className="tap tap-left" aria-label="Foto anterior" onClick={() => setPhoto(Math.max(0, photo - 1))} />
        <button className="tap tap-right" aria-label="Próxima foto" onClick={() => setPhoto(Math.min(photos.length - 1, photo + 1))} />
        <motion.div className="stamp stamp-like" style={{ opacity: likeOpacity }}>CURTI</motion.div>
        <motion.div className="stamp stamp-nope" style={{ opacity: nopeOpacity }}>NÃO</motion.div>
        <motion.div className="stamp stamp-super" style={{ opacity: superOpacity }}>SUPER</motion.div>
        {profile.superlikedYou && <div className="super-ribbon">⭐ Te deu um Super Like</div>}
        {!!profile.recommendedBy?.length && <div className="rec-ribbon" style={{ top: profile.superlikedYou ? 56 : 22 }}>💘 Recomendado por {profile.recommendedBy.slice(0, 2).join(' e ')}{profile.recommendedBy.length > 2 ? ` +${profile.recommendedBy.length - 2}` : ''}</div>}
        {profile.note && <div className="note-bubble">💬 “{profile.note}”</div>}
        <div className="card-info">
          <div className="card-title">
            <h3>{profile.name} <span>{profile.age}</span> {profile.verified && <VerifiedBadge size={24} />}</h3>
            <button className="info-btn" aria-label="Ver perfil" onClick={onInfo}><Icon name="info" /></button>
          </div>
          <ModeHighlight p={profile} />
          <CardInfo p={profile} photo={photo} />
        </div>
      </div>
    </motion.div>
  );
});
export default SwipeCard;
