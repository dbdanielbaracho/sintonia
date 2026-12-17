// Share My Date (como no Tinder): a partir da conversa, planeje o encontro e mande o link para amigos ou família.
import { useEffect, useState, type FormEvent } from 'react';
import { api, media, type DatePlan, type Profile } from '../api';
import { useCatalog } from '../hooks/useCatalog';
import { shareLink, whatsappLink, fmtDay, fmtTime } from '../share';

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export default function ShareDateDialog({ matchId, other, onClose }: { matchId: string; other: Profile; onClose: () => void }) {
  const catalog = useCatalog();
  const days = catalog?.limits.shareDateDaysAhead ?? 30;
  const [plan, setPlan] = useState<DatePlan | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({ date: '', time: '20:00', place: '', address: '', note: '' });
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<DatePlan[]>(`/dates?matchId=${matchId}`).then((l) => { setPlan(l[0] ?? null); setEditing(!l[0]); }).catch(() => setEditing(true)).finally(() => setLoaded(true));
  }, [matchId]);

  const startEdit = () => {
    if (plan) {
      const d = new Date(plan.startsAt);
      setF({ date: ymd(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}`, place: plan.place, address: plan.address ?? '', note: plan.note ?? '' });
    }
    setEditing(true);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!f.date || !f.time) return setErr('Escolha o dia e o horário.');
    const startsAt = new Date(`${f.date}T${f.time}`).toISOString();
    const body = { startsAt, place: f.place.trim(), address: f.address.trim() || null, note: f.note.trim() || null };
    setBusy(true);
    try {
      const p = plan ? await api<DatePlan>(`/dates/${plan.id}`, { method: 'PATCH', body }) : await api<DatePlan>('/dates', { body: { ...body, matchId } });
      setPlan(p); setEditing(false);
      setMsg(plan ? 'Encontro atualizado. Quem tem o link já vê a mudança.' : 'Encontro salvo! Agora mande o link.');
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  const cancel = async () => {
    if (!plan || !confirm('Cancelar este encontro? Quem tem o link vai ver que foi cancelado.')) return;
    await api(`/dates/${plan.id}`, { method: 'DELETE' });
    setPlan(null); setF({ date: '', time: '20:00', place: '', address: '', note: '' }); setEditing(true); setMsg('Encontro cancelado.');
  };

  const text = plan ? `Vou sair com ${other.name} ${fmtDay(new Date(plan.startsAt))} às ${fmtTime(new Date(plan.startsAt))}, no ${plan.place}. Detalhes:` : '';
  const share = async () => {
    if (!plan) return;
    const r = await shareLink(plan.url, text, 'Meu encontro');
    if (r === 'copied') setMsg('Link copiado. Cole na conversa com quem você quiser.');
  };

  const today = new Date();
  const max = new Date(Date.now() + days * 86_400_000);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="dialog share-date" onClick={(e) => e.stopPropagation()}>
        <div className="sd-head">
          <img src={media(other.photos[0]?.url ?? '')} alt="" />
          <div><h3>Share My Date</h3><small className="muted">Seu encontro com {other.name}</small></div>
        </div>
        {!loaded ? <p className="muted">Carregando…</p> : editing ? (
          <form className="form" onSubmit={save}>
            <p className="muted small">Conte para amigos ou família onde e quando vai ser. Eles recebem um link com o nome e a foto de {other.name}, o lugar e o horário — e veem na hora se você mudar alguma coisa. {other.name} não é avisado(a).</p>
            <div className="row">
              <label className="field grow"><span>Dia</span><input type="date" required min={ymd(today)} max={ymd(max)} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
              <label className="field"><span>Horário</span><input type="time" required value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></label>
            </div>
            <label className="field"><span>Onde</span><input required minLength={2} maxLength={120} placeholder="Ex.: Café do Centro" value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} /></label>
            <label className="field"><span>Endereço <small className="muted">(opcional)</small></span><input maxLength={200} placeholder="Rua, número, bairro" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></label>
            <label className="field"><span>Recado <small className="muted">(opcional)</small></span><textarea maxLength={300} rows={2} placeholder="Ex.: Te mando mensagem quando chegar em casa" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
            {err && <p className="error">{err}</p>}
            <button className="btn btn-primary" disabled={busy}>{plan ? 'Salvar alterações' : 'Salvar encontro'}</button>
            {plan && <button type="button" className="btn btn-outline" onClick={() => setEditing(false)}>Voltar</button>}
          </form>
        ) : plan && (
          <>
            <div className="sd-card">
              <p>📅 <b>{fmtDay(new Date(plan.startsAt))}</b> às <b>{fmtTime(new Date(plan.startsAt))}</b></p>
              <p>📍 <b>{plan.place}</b>{plan.address && <><br /><small className="muted">{plan.address}</small></>}</p>
              {plan.note && <p>💬 {plan.note}</p>}
            </div>
            <button className="btn btn-primary" onClick={share}>Compartilhar link</button>
            <a className="btn btn-outline" href={whatsappLink(text, plan.url)} target="_blank" rel="noreferrer">Mandar pelo WhatsApp</a>
            <div className="row between">
              <button className="link" onClick={startEdit}>Editar</button>
              <button className="link danger" onClick={cancel}>Cancelar encontro</button>
            </div>
            <small className="muted">O link para de funcionar 1 dia depois do encontro.</small>
          </>
        )}
        {msg && <p className="success small">{msg}</p>}
      </div>
    </div>
  );
}
