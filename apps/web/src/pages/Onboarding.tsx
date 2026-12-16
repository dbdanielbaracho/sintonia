import { useState } from 'react';
import { useSession } from '../session';
import { api, type Me } from '../api';
import PhotoManager from '../components/PhotoManager';
import { ProfileFields, draftFrom, detectLocation, type Draft } from '../components/ProfileFields';

export default function Onboarding() {
  const { me, setMe, logout } = useSession();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(draftFrom(me!));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState(false);
  const [coords, setCoords] = useState({ lat: '', lng: '', city: '' });
  if (!me) return null;

  const saveProfile = async () => {
    setBusy(true);
    setError('');
    try { setMe(await api<Me>('/me', { method: 'PATCH', body: draft })); setStep(2); }
    catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  };
  const locate = async () => {
    setBusy(true);
    setError('');
    try {
      const body = manual
        ? { lat: Number(coords.lat), lng: Number(coords.lng), city: coords.city || undefined }
        : await detectLocation();
      setMe(await api<Me>('/me/location', { method: 'PUT', body }));
    } catch (e: any) { setError(e.message); setManual(true); }
    finally { setBusy(false); }
  };

  return (
    <div className="onboarding">
      <div className="steps">{[0, 1, 2].map((i) => <span key={i} className={i <= step ? 'on' : ''} />)}</div>
      {step === 0 && (
        <>
          <h2>Adicione suas fotos</h2>
          <p className="muted">Pelo menos 1 foto. Perfis com 3 ou mais recebem bem mais matches.</p>
          <PhotoManager />
          <button className="btn btn-primary" disabled={!me.photos.length} onClick={() => setStep(1)}>Continuar</button>
        </>
      )}
      {step === 1 && (
        <>
          <h2>Sobre você</h2>
          <ProfileFields draft={draft} onChange={setDraft} />
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary" disabled={busy} onClick={saveProfile}>Continuar</button>
          <button className="link" onClick={() => setStep(0)}>Voltar</button>
        </>
      )}
      {step === 2 && (
        <>
          <h2>Onde você está?</h2>
          <p className="muted">Usamos sua localização só para mostrar pessoas próximas. Outras pessoas veem apenas a distância aproximada, nunca o local exato.</p>
          {manual && (
            <div className="form">
              <label>Cidade<input value={coords.city} onChange={(e) => setCoords({ ...coords, city: e.target.value })} /></label>
              <div className="row">
                <label>Latitude<input inputMode="decimal" placeholder="-23.55" value={coords.lat} onChange={(e) => setCoords({ ...coords, lat: e.target.value })} /></label>
                <label>Longitude<input inputMode="decimal" placeholder="-46.63" value={coords.lng} onChange={(e) => setCoords({ ...coords, lng: e.target.value })} /></label>
              </div>
            </div>
          )}
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary" disabled={busy} onClick={locate}>{manual ? 'Salvar localização' : 'Permitir localização'}</button>
          {!manual && <button className="link" onClick={() => setManual(true)}>Informar manualmente</button>}
          <button className="link" onClick={() => setStep(1)}>Voltar</button>
        </>
      )}
      <button className="link muted" onClick={logout}>Sair</button>
    </div>
  );
}
