// Configurações → Notificações (como no Tinder): ligar as notificações neste navegador e escolher quais receber.
import { useEffect, useState } from 'react';
import { api, isOn, type Me, type NotifKind } from '../api';
import { useCatalog } from '../hooks/useCatalog';
import { pushState, enablePush, disablePush, type PushState } from '../push';

const LABELS: [NotifKind, string, Parameters<typeof isOn>[1]?][] = [
  ['matches', 'Novos matches'],
  ['messages', 'Mensagens'],
  ['likes', 'Curtidas recebidas'],
  ['superlikes', 'Super Likes', 'superlike'],
  ['doubleDate', 'Double Date', 'doubleDate'],
  ['matchmaker', 'Matchmaker: recomendações dos amigos', 'matchmaker'],
];

export function BrowserPush({ compact = false, onChange }: { compact?: boolean; onChange?: (s: PushState) => void }) {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { pushState().then(setState); }, []);
  const set = (s: PushState) => { setState(s); onChange?.(s); };
  if (!state) return null;
  const turnOn = async () => { setBusy(true); try { set(await enablePush()); } catch { set(await pushState()); } finally { setBusy(false); } };
  if (state === 'on') return compact ? null : (
    <div className="row between"><span className="small">🔔 Ativadas neste navegador</span><button className="link inline" onClick={async () => { await disablePush(); set('off'); }}>Desativar</button></div>
  );
  if (state === 'off') return <button className="btn btn-primary" disabled={busy} onClick={turnOn}>🔔 Ativar notificações neste navegador</button>;
  if (state === 'denied') return <p className="muted small">🔕 As notificações do Sintonia estão bloqueadas neste navegador. Para liberar, toque no cadeado ao lado do endereço do site → Notificações → Permitir.</p>;
  if (state === 'ios-install') return <p className="muted small">📱 No iPhone, as notificações funcionam com o Sintonia na Tela de Início: toque em Compartilhar → <b>Adicionar à Tela de Início</b>, abra o Sintonia pelo ícone e ative aqui.</p>;
  return compact ? null : <p className="muted small">Este navegador não recebe notificações. No celular, use o Chrome (Android) ou o Safari com o site na Tela de Início (iPhone).</p>;
}

export default function NotificationSettings({ me, setMe }: { me: Me; setMe: (m: Me) => void }) {
  const catalog = useCatalog();
  const toggle = async (k: NotifKind, v: boolean) => setMe(await api<Me>('/me/notifications', { method: 'PUT', body: { [k]: v } }));
  return (
    <>
      <BrowserPush />
      {LABELS.filter(([, , f]) => !f || isOn(catalog, f)).map(([k, label]) => (
        <label key={k} className="switch">
          <input type="checkbox" checked={me.notifications?.[k] !== false} onChange={(e) => toggle(k, e.target.checked)} />
          <span>{label}</span>
        </label>
      ))}
      <p className="muted small">Valem para este navegador e para o app no celular.</p>
    </>
  );
}
