import { forwardRef, useImperativeHandle, useState } from 'react';
import { motion, useMotionValue, useTransform, animate } from 'motion/react';
import { media, goalLabel, type Profile } from '../api';
import { Icon } from './Icon';

export type SwipeAction = 'like' | 'pass' | 'superlike';
export interface SwipeCardHandle { fling: (a: SwipeAction) => void }

interface Props { profile: Profile; top: boolean; onSwipe: (a: SwipeAction) => void; onInfo: () => void }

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
        <div className="card-info">
          <div className="card-title">
            <h3>{profile.name} <span>{profile.age}</span></h3>
            <button className="info-btn" aria-label="Ver perfil" onClick={onInfo}><Icon name="info" /></button>
          </div>
          {profile.recentlyActive && <p className="active-dot">Ativo recentemente</p>}
          {photo === 0 && goalLabel(profile.relationshipGoal) && <span className="goal-tag">{goalLabel(profile.relationshipGoal)!.emoji} {goalLabel(profile.relationshipGoal)!.label}</span>}
          {photo === 0 && profile.job && <p><Icon name="briefcase" size={16} /> {profile.job}</p>}
          {profile.distanceKm != null && <p><Icon name="pin" size={16} /> a {profile.distanceKm} km</p>}
          {photo > 0 && profile.bio && <p className="card-bio">{profile.bio}</p>}
          {photo > 0 && <div className="chips small">{profile.interests.slice(0, 5).map((i) => <span key={i} className="chip">{i}</span>)}</div>}
        </div>
      </div>
    </motion.div>
  );
});
export default SwipeCard;
