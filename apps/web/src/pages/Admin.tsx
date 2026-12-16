import { useEffect, useState } from 'react';
import { tokens, API_URL } from '../api';
import AdminPrices from '../components/AdminPrices';
import AdminConfig from '../components/AdminConfig';
import { api, media } from '../api';

const REASON: Record<string, string> = {
  fake: 'Perfil falso', inappropriate_photos: 'Fotos impróprias', harassment: 'Assédio', spam: 'Spam',
  scam: 'Golpe', underage: 'Possível menor de idade', other: 'Outro',
};

export default function Admin() {
  const [view, setView] = useState<'moderation' | 'config'>('moderation');
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  const [status, setStatus] = useState('open');
  const [reports, setReports] = useState<any[]>([]);
  const [verifs, setVerifs] = useState<any[]>([]);
  const [selfies, setSelfies] = useState<Record<string, string>>({});

  const load = () => {
    api('/admin/stats').then(setStats);
    api(`/admin/reports?status=${status}`).then(setReports);
    api<any[]>('/admin/verifications').then(async (list) => {
      setVerifs(list);
      // Selfies são privadas: baixamos com o token de admin.
      for (const v of list) {
        const r = await fetch(`${API_URL}/api/admin/verifications/${v.id}/selfie`, { headers: { Authorization: `Bearer ${tokens.access}` } });
        if (r.ok) { const url = URL.createObjectURL(await r.blob()); setSelfies((s) => ({ ...s, [v.id]: url })); }
      }
    }).catch(() => {});
  };
  useEffect(load, [status]);

  const review = async (id: string, action: 'approve' | 'reject') => { await api(`/admin/verifications/${id}`, { body: { action } }); load(); };
  const act = async (id: string, action: 'dismiss' | 'ban') => {
    if (action === 'ban' && !confirm('Banir este usuário? Ele perde o acesso imediatamente.')) return;
    await api(`/admin/reports/${id}`, { body: { action } });
    load();
  };

  return (
    <div className="page">
      <h2>Administração</h2>
      <div className="segmented">
        <button className={view === 'moderation' ? 'on' : ''} onClick={() => setView('moderation')}>Moderação</button>
        <button className={view === 'config' ? 'on' : ''} onClick={() => setView('config')}>Configurações e preços</button>
      </div>
      {view === 'config' ? <><AdminPrices /><AdminConfig /></> : <>
      {stats && (
        <div className="stats">
          {[['Usuários', stats.users], ['Ativos 24h', stats.active_24h], ['Matches', stats.matches], ['Mensagens', stats.messages], ['Assinantes', stats.premium], ['Denúncias abertas', stats.open_reports], ['Selfies p/ analisar', stats.pending_verifications]].map(([l, v]) => (
            <div key={l} className="stat"><b>{v}</b><span>{l}</span></div>
          ))}
        </div>
      )}
      {verifs.length > 0 && (
        <>
          <h3 className="section">Verificações de selfie</h3>
          {verifs.map((v) => (
            <div key={v.id} className="report">
              <div className="report-photos">
                {selfies[v.id] ? <img src={selfies[v.id]} alt="selfie" style={{ outline: '3px solid #1d9bf0' }} /> : <div className="blur-card" />}
                {v.photos.slice(0, 2).map((p: any) => <img key={p.id} src={media(p.url)} alt="" />)}
              </div>
              <div>
                <b>{v.name}</b>
                <p className="muted">Pose pedida: {v.pose}</p>
                {v.similarity != null && <p className="muted">Semelhança automática: {Math.round(v.similarity)}%</p>}
                <div className="row">
                  <button className="btn btn-small btn-outline" onClick={() => review(v.id, 'reject')}>Recusar</button>
                  <button className="btn btn-small btn-primary" onClick={() => review(v.id, 'approve')}>Aprovar selo</button>
                </div>
              </div>
            </div>
          ))}
        </>
      )}
      <h3 className="section">Denúncias</h3>
      <div className="segmented">
        {[['open', 'Abertas'], ['actioned', 'Banidos'], ['dismissed', 'Arquivadas']].map(([k, l]) => (
          <button key={k} className={status === k ? 'on' : ''} onClick={() => setStatus(k)}>{l}</button>
        ))}
      </div>
      {reports.length === 0 && <p className="muted">Nenhuma denúncia aqui.</p>}
      {reports.map((r) => (
        <div key={r.id} className="report">
          <div className="report-photos">{r.reported_photos.slice(0, 3).map((p: any) => (
            <div key={p.id} className="admin-photo">
              <img src={media(p.url)} alt="" />
              <button className="link danger" onClick={async () => { if (confirm('Remover esta foto?')) { await api(`/admin/photos/${p.id}`, { method: 'DELETE' }); load(); } }}>Remover</button>
            </div>
          ))}</div>
          <div>
            <b>{r.reported_name}</b> <small className="muted">{r.reported_email}</small>
            <p><span className="tag">{REASON[r.reason] ?? r.reason}</span> {r.total_reports > 1 && <span className="tag danger">{r.total_reports} denúncias</span>}</p>
            {r.details && <p className="muted">“{r.details}”</p>}
            <small className="muted">por {r.reporter_name} em {new Date(r.created_at).toLocaleString('pt-BR')}</small>
            {status === 'open' && (
              <div className="row">
                <button className="btn btn-small btn-outline" onClick={() => act(r.id, 'dismiss')}>Arquivar</button>
                <button className="btn btn-small btn-danger" onClick={() => act(r.id, 'ban')}>Banir usuário</button>
              </div>
            )}
          </div>
        </div>
      ))}
      </>}
    </div>
  );
}
