// Painel admin: preços dos planos e compras avulsas, em reais. Vale para novas compras na hora.
import { useEffect, useState } from 'react';
import { api } from '../api';

type Months = { 1: number; 6: number; 12: number };
interface Prices { plans: { plus: Months; gold: Months; platinum: Months }; packs: Record<string, number> }
const PACK_LABEL: Record<string, string> = { boost_1: '1 Boost', boost_5: '5 Boosts', superlike_5: '5 Super Likes', superlike_25: '25 Super Likes' };
const PLAN_LABEL = { plus: 'Plus', gold: 'Gold', platinum: 'Platinum' } as const;
const toReais = (c: number) => (c / 100).toFixed(2).replace('.', ',');
const toCents = (s: string) => Math.round(Number(s.replace(/\./g, '').replace(',', '.')) * 100);

export default function AdminPrices() {
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = (p: Prices) => {
    const f: Record<string, string> = {};
    for (const [plan, m] of Object.entries(p.plans)) for (const [k, v] of Object.entries(m)) f[`${plan}.${k}`] = toReais(v);
    for (const [k, v] of Object.entries(p.packs)) f[`pack.${k}`] = toReais(v);
    setForm(f);
  };
  useEffect(() => { api<Prices>('/premium/admin/prices').then(load).catch((e) => setMsg(e.message)); }, []);
  if (!form) return msg ? <p className="error">{msg}</p> : null;

  const save = async () => {
    setBusy(true); setMsg('');
    try {
      const body: Prices = { plans: { plus: {} as Months, gold: {} as Months, platinum: {} as Months }, packs: {} };
      for (const [key, val] of Object.entries(form)) {
        const c = toCents(val);
        if (!Number.isFinite(c)) throw new Error(`Valor inválido: ${val}`);
        const [a, b] = key.split('.');
        if (a === 'pack') body.packs[b] = c; else (body.plans as any)[a][b] = c;
      }
      load(await api<Prices>('/premium/admin/prices', { method: 'PUT', body }));
      setMsg('Preços salvos ✓ — já valem para as próximas compras.');
    } catch (e: any) { setMsg(e.message); } finally { setBusy(false); }
  };
  const input = (key: string) => (
    <label className="price-input">R$ <input inputMode="decimal" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>
  );

  return (
    <div className="admin-prices">
      <h3 className="section">Preços</h3>
      <table className="compare">
        <thead><tr><th>Plano</th><th>1 mês</th><th>6 meses (total)</th><th>12 meses (total)</th></tr></thead>
        <tbody>
          {(Object.keys(PLAN_LABEL) as (keyof typeof PLAN_LABEL)[]).map((p) => (
            <tr key={p}><td>{PLAN_LABEL[p]}</td><td>{input(`${p}.1`)}</td><td>{input(`${p}.6`)}</td><td>{input(`${p}.12`)}</td></tr>
          ))}
        </tbody>
      </table>
      <h4 className="sec">Compras avulsas</h4>
      <table className="compare">
        <tbody>{Object.keys(PACK_LABEL).map((k) => <tr key={k}><td>{PACK_LABEL[k]}</td><td>{input(`pack.${k}`)}</td></tr>)}</tbody>
      </table>
      <p className="muted small">Quem já assina continua pagando o preço antigo até cancelar ou trocar de plano (igual ao Tinder).</p>
      {msg && <p className={msg.includes('✓') ? 'ok' : 'error'}>{msg}</p>}
      <button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? 'Salvando…' : 'Salvar preços'}</button>
    </div>
  );
}
