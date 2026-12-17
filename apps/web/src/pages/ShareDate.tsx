// Página aberta pelo link do Share My Date — funciona para qualquer pessoa, com ou sem conta.
import { useEffect, useState } from 'react';
import { useParams, useLocation } from 'react-router-dom';
import { api, media, ApiError, type Profile } from '../api';
import { VerifiedBadge } from '../components/SwipeCard';
import ProfileSheet from '../components/ProfileSheet';
import { fmtDay, fmtTime } from '../share';

interface Shared {
  sharer: { name: string; photo: string | null };
  match: { name: string; age: number; verified: boolean; photo: string | null; profile: Profile | null };
  startsAt: string; place: string; address: string | null; note: string | null; updatedAt: string; mapsUrl: string;
}

export default function ShareDatePage() {
  const loc = useLocation();
  const token = useParams().token ?? loc.pathname.split('/encontro/')[1]?.split(/[/?#]/)[0] ?? '';
  const [d, setD] = useState<Shared | null>(null);
  const [err, setErr] = useState('');
  const [sheet, setSheet] = useState(false);
  useEffect(() => {
    api<Shared>(`/share/date/${encodeURIComponent(token)}`).then(setD).catch((e) => setErr(e instanceof ApiError ? e.message : 'Não foi possível abrir o link.'));
  }, [token]);

  return (
    <div className="public-page">
      <header><span className="brand">sintonia</span></header>
      {err ? <div className="public-card"><h2>😕</h2><p>{err}</p></div> : !d ? <div className="center-screen"><div className="logo-pulse">💞</div></div> : (
        <div className="public-card">
          <p className="muted">{d.sharer.name} compartilhou um encontro com você</p>
          <div className="sd-photo" style={{ backgroundImage: d.match.photo ? `url(${media(d.match.photo)})` : undefined }}>
            <div><b>{d.match.name}, {d.match.age}</b> {d.match.verified && <VerifiedBadge size={18} />}</div>
          </div>
          <div className="sd-card">
            <p>📅 <b>{fmtDay(new Date(d.startsAt))}</b> às <b>{fmtTime(new Date(d.startsAt))}</b></p>
            <p>📍 <b>{d.place}</b>{d.address && <><br /><small className="muted">{d.address}</small></>}</p>
            <a className="link" href={d.mapsUrl} target="_blank" rel="noreferrer">Abrir no mapa →</a>
            {d.note && <p>💬 “{d.note}”</p>}
          </div>
          {d.match.profile
            ? <button className="btn btn-outline" onClick={() => setSheet(true)}>Ver perfil de {d.match.name}</button>
            : <p className="muted small">Quem tem conta no Sintonia vê o perfil completo de {d.match.name}. <a href="/">Entrar</a></p>}
          <small className="muted">Atualizado em {new Date(d.updatedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}. Se os planos mudarem, este link mostra a versão nova.</small>
        </div>
      )}
      {sheet && d?.match.profile && <ProfileSheet profile={d.match.profile} onClose={() => setSheet(false)} readOnly />}
    </div>
  );
}
