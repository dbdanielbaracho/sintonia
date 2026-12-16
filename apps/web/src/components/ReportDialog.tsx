import { useState } from 'react';
import { api, type Profile } from '../api';

const REASONS: [string, string][] = [
  ['fake', 'Perfil falso'],
  ['inappropriate_photos', 'Fotos impróprias'],
  ['harassment', 'Assédio ou ofensas'],
  ['spam', 'Spam ou propaganda'],
  ['scam', 'Golpe / pediu dinheiro'],
  ['underage', 'Parece ser menor de idade'],
  ['other', 'Outro motivo'],
];

export default function ReportDialog({ user, onClose, onDone }: { user: Pick<Profile, 'id' | 'name'>; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try { await fn(); onDone(); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <h3>Denunciar {user.name}</h3>
        <p className="muted">Sua denúncia é anônima. {user.name} também será bloqueado(a) e o match desfeito.</p>
        <div className="radio-list">
          {REASONS.map(([k, label]) => (
            <label key={k} className={reason === k ? 'on' : ''}>
              <input type="radio" name="reason" checked={reason === k} onChange={() => setReason(k)} /> {label}
            </label>
          ))}
        </div>
        <textarea rows={3} maxLength={1000} placeholder="Detalhes (opcional)" value={details} onChange={(e) => setDetails(e.target.value)} />
        {error && <p className="error">{error}</p>}
        <button className="btn btn-primary" disabled={!reason || busy} onClick={() => run(() => api('/reports', { body: { userId: user.id, reason, details } }))}>
          Enviar denúncia
        </button>
        <button className="btn btn-outline" disabled={busy} onClick={() => run(() => api('/blocks', { body: { userId: user.id } }))}>
          Só bloquear
        </button>
        <button className="link" onClick={onClose}>Cancelar</button>
      </div>
    </div>
  );
}
