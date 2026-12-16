import { useState } from 'react';
import { media, GENDER_LABEL, goalLabel, type Profile } from '../api';
import { Icon } from './Icon';
import ReportDialog from './ReportDialog';

export default function ProfileSheet({ profile, onClose, onBlocked }: { profile: Profile; onClose: () => void; onBlocked?: () => void }) {
  const [reporting, setReporting] = useState(false);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <button className="sheet-close" onClick={onClose} aria-label="Fechar"><Icon name="x" /></button>
        <div className="sheet-photos">
          {profile.photos.map((p) => <img key={p.id} src={media(p.url)} alt="" />)}
        </div>
        <div className="sheet-body">
          <h2>{profile.name}, {profile.age}</h2>
          <p className="muted">
            {GENDER_LABEL[profile.gender]}
            {profile.city && ` · ${profile.city}`}
            {profile.distanceKm != null && ` · a ${profile.distanceKm} km`}
          </p>
          {goalLabel(profile.relationshipGoal) && <><h4>Procurando</h4><p>{goalLabel(profile.relationshipGoal)!.emoji} {goalLabel(profile.relationshipGoal)!.label}</p></>}
          {profile.job && <p><Icon name="briefcase" size={16} /> {profile.job}</p>}
          {profile.school && <p>🎓 {profile.school}</p>}
          {profile.bio && <p className="bio">{profile.bio}</p>}
          {!!profile.interests.length && (
            <>
              <h4>Interesses</h4>
              <div className="chips">{profile.interests.map((i) => <span key={i} className="chip">{i}</span>)}</div>
            </>
          )}
          <button className="btn btn-outline danger" onClick={() => setReporting(true)}>
            <Icon name="shield" size={18} /> Denunciar ou bloquear {profile.name}
          </button>
        </div>
      </div>
      {reporting && (
        <ReportDialog user={profile} onClose={() => setReporting(false)} onDone={() => { setReporting(false); onBlocked?.(); onClose(); }} />
      )}
    </div>
  );
}
