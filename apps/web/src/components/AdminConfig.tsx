// Painel admin → Configurações: tudo que o administrador do app pode parametrizar sem mexer no código.
import { useEffect, useState } from 'react';
import { api, resetCatalog } from '../api';

type PlanId = 'free' | 'plus' | 'gold' | 'platinum';
const PLAN_NAME: Record<PlanId, string> = { free: 'Grátis', plus: 'Plus', gold: 'Gold', platinum: 'Platinum' };
interface Resp { config: any; defaults: any; features: Record<string, { label: string; paid: boolean }> }

const LIMITS: [string, string, string?][] = [
  ['freeLikes', 'Curtidas grátis por período'],
  ['likesWindowHours', 'Período das curtidas grátis', 'horas'],
  ['boostMinutes', 'Duração do Boost', 'minutos'],
  ['topPicksPerDay', 'Destaques por dia'],
  ['noteMaxChars', 'Tamanho da mensagem antes do match', 'caracteres'],
  ['minPhotos', 'Mínimo de fotos no cadastro'],
  ['maxPhotos', 'Máximo de fotos no perfil'],
  ['bioMaxChars', 'Tamanho da bio', 'caracteres'],
  ['messageMaxChars', 'Tamanho da mensagem no chat', 'caracteres'],
  ['maxDistanceKm', 'Distância máxima de busca', 'km'],
  ['verifyAutoApprove', 'Semelhança para aprovar selfie automaticamente', '%'],
];
const lines = (v: string[]) => v.join('\n');
const split = (v: string) => v.split('\n').map((x) => x.trim()).filter(Boolean);

export default function AdminConfig() {
  const [data, setData] = useState<Resp | null>(null);
  const [c, setC] = useState<any>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const load = (r: Resp) => { setData(r); setC(structuredClone(r.config)); };
  useEffect(() => { api<Resp>('/premium/admin/config').then(load).catch((e) => setMsg(e.message)); }, []);
  if (!c || !data) return msg ? <p className="error">{msg}</p> : <p className="muted">Carregando…</p>;

  const set = (path: string, value: unknown) => {
    const next = structuredClone(c);
    const keys = path.split('.');
    let o = next;
    for (const k of keys.slice(0, -1)) o = o[k];
    o[keys.at(-1)!] = value;
    setC(next);
  };
  const save = async (body = c) => {
    setBusy(true); setMsg('');
    try { load(await api<Resp>('/premium/admin/config', { method: 'PUT', body })); resetCatalog(); setMsg('Configurações salvas ✓ — já valem no app (quem está com o app aberto vê ao recarregar).'); }
    catch (e: any) { setMsg(e.message); }
    finally { setBusy(false); }
  };
  const num = (path: string, v: number) => <input type="number" value={v} onChange={(e) => set(path, Number(e.target.value))} />;

  return (
    <div className="admin-config">
      <h3 className="section">Recursos</h3>
      <p className="muted small">Ligue ou desligue cada recurso e escolha qual plano libera os pagos.</p>
      <table className="compare cfg">
        <thead><tr><th>Recurso</th><th>Ligado</th><th>Plano</th></tr></thead>
        <tbody>
          {Object.entries(data.features).map(([k, f]) => (
            <tr key={k}>
              <td>{f.label}</td>
              <td><input type="checkbox" checked={c.enabled[k]} onChange={(e) => set(`enabled.${k}`, e.target.checked)} /></td>
              <td>{f.paid ? (
                <select value={c.featurePlan[k]} onChange={(e) => set(`featurePlan.${k}`, e.target.value)}>
                  {(['plus', 'gold', 'platinum'] as const).map((p) => <option key={p} value={p}>{PLAN_NAME[p]}</option>)}
                </select>
              ) : <span className="muted small">todos</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 className="section">Limites</h3>
      <div className="cfg-grid">
        {LIMITS.map(([k, label, unit]) => (
          <label key={k}>{label}{unit && <small className="muted"> ({unit})</small>}{num(`limits.${k}`, c.limits[k])}</label>
        ))}
      </div>
      <table className="compare cfg">
        <thead><tr><th>Por plano</th>{(['free', 'plus', 'gold', 'platinum'] as PlanId[]).map((p) => <th key={p}>{PLAN_NAME[p]}</th>)}</tr></thead>
        <tbody>
          <tr><td>Super Likes por semana</td>{(['free', 'plus', 'gold', 'platinum'] as PlanId[]).map((p) => <td key={p}>{num(`limits.superlikesWeekly.${p}`, c.limits.superlikesWeekly[p])}</td>)}</tr>
          <tr><td>Boosts por mês</td>{(['free', 'plus', 'gold', 'platinum'] as PlanId[]).map((p) => <td key={p}>{num(`limits.boostsMonthly.${p}`, c.limits.boostsMonthly[p])}</td>)}</tr>
        </tbody>
      </table>
      <p className="muted small">A idade mínima de 18 anos é fixa: a lei não permite mudar.</p>

      <h3 className="section">Promoção</h3>
      <div className="cfg-grid">
        <label>Desconto (%) {num('promo.percent', c.promo.percent)}</label>
        <label>Válida até <input type="date" value={c.promo.until ? c.promo.until.slice(0, 10) : ''}
          onChange={(e) => set('promo.until', e.target.value ? new Date(`${e.target.value}T23:59:59-03:00`).toISOString() : null)} /></label>
        <label>Nome da promoção <input value={c.promo.label} maxLength={60} placeholder="Ex.: Black Friday" onChange={(e) => set('promo.label', e.target.value)} /></label>
      </div>
      <p className="muted small">0% = sem promoção. O desconto vale para assinaturas novas; os preços cheios ficam em "Preços".</p>

      <h3 className="section">Vantagens mostradas em cada plano</h3>
      <div className="cfg-grid three">
        {(['plus', 'gold', 'platinum'] as const).map((p) => (
          <label key={p}>{PLAN_NAME[p]} <small className="muted">(uma por linha)</small>
            <textarea rows={6} value={lines(c.planFeatures[p])} onChange={(e) => set(`planFeatures.${p}`, e.target.value.split('\n'))} onBlur={(e) => set(`planFeatures.${p}`, split(e.target.value))} />
          </label>
        ))}
      </div>

      <h3 className="section">Perfil: perguntas, interesses e "Mais sobre mim"</h3>
      <div className="cfg-grid">
        <label>Perguntas <small className="muted">(uma por linha)</small>
          <textarea rows={8} value={lines(c.catalog.prompts)} onChange={(e) => set('catalog.prompts', e.target.value.split('\n'))} onBlur={(e) => set('catalog.prompts', split(e.target.value))} />
        </label>
        <label>Interesses <small className="muted">(um por linha)</small>
          <textarea rows={8} value={lines(c.catalog.interests)} onChange={(e) => set('catalog.interests', e.target.value.split('\n'))} onBlur={(e) => set('catalog.interests', split(e.target.value))} />
        </label>
      </div>
      <div className="cfg-grid three">
        {Object.entries(c.catalog.lifestyle as Record<string, { label: string; options: string[] }>).map(([k, v]) => (
          <label key={k}>
            <input value={v.label} onChange={(e) => set(`catalog.lifestyle.${k}.label`, e.target.value)} />
            <textarea rows={5} value={lines(v.options)} onChange={(e) => set(`catalog.lifestyle.${k}.options`, e.target.value.split('\n'))} onBlur={(e) => set(`catalog.lifestyle.${k}.options`, split(e.target.value))} />
          </label>
        ))}
      </div>

      {msg && <p className={msg.includes('✓') ? 'ok' : 'error'}>{msg}</p>}
      <div className="row">
        <button className="btn btn-primary" disabled={busy} onClick={() => save()}>{busy ? 'Salvando…' : 'Salvar configurações'}</button>
        <button className="btn btn-outline" disabled={busy} onClick={() => confirm('Voltar todas as configurações (exceto preços) para o padrão?') && save(data.defaults)}>Restaurar padrões</button>
      </div>
    </div>
  );
}
