import { useEffect, useState } from 'react';
import { api, media } from '../api';

const REASON: Record<string, string> = {
  fake: 'Perfil falso', inappropriate_photos: 'Fotos impróprias', harassment: 'Assédio', spam: 'Spam',
  scam: 'Golpe', underage: 'Possível menor de idade', other: 'Outro',
};

export default function Admin() {
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  const [status, setStatus] = useState('open');
  const [reports, setReports] = useState<any[]>([]);

  const load = () => {
    api('/admin/stats').then(setStats);
    api(`/admin/reports?status=${status}`).then(setReports);
  };
  useEffect(load, [status]);

  const act = async (id: string, action: 'dismiss' | 'ban') => {
    if (action === 'ban' && !confirm('Banir este usuário? Ele perde o acesso imediatamente.')) return;
    await api(`/admin/reports/${id}`, { body: { action } });
    load();
  };

  return (
    <div className="page">
      <h2>Moderação</h2>
      {stats && (
        <div className="stats">
          {[['Usuários', stats.users], ['Ativos 24h', stats.active_24h], ['Matches', stats.matches], ['Mensagens', stats.messages], ['Premium', stats.premium], ['Denúncias abertas', stats.open_reports]].map(([l, v]) => (
            <div key={l} className="stat"><b>{v}</b><span>{l}</span></div>
          ))}
        </div>
      )}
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
    </div>
  );
}
