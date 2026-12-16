import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useSession } from '../session';

interface Plan { id: string; months: number; priceCents: number; label: string }
const brl = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const PERKS = [
  ['❤️', 'Curtidas ilimitadas'],
  ['👀', 'Veja quem curtiu você'],
  ['↩️', 'Volte atrás no último swipe'],
  ['⭐', '5 Super Likes por dia'],
  ['⚡', '1 Boost por dia — apareça primeiro por 30 min'],
];

export default function Premium() {
  const { me, reloadMe } = useSession();
  const [params] = useSearchParams();
  const [plans, setPlans] = useState<{ enabled: boolean; plans: Plan[] } | null>(null);
  const [selected, setSelected] = useState('semester');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/premium/plans').then(setPlans);
    if (params.get('status') === 'success') setTimeout(reloadMe, 1500);
  }, [params, reloadMe]);

  const buy = async () => {
    setBusy(true);
    setError('');
    try { const { url } = await api('/premium/checkout', { body: { planId: selected } }); window.location.href = url; }
    catch (e: any) { setError(e.message); setBusy(false); }
  };

  return (
    <div className="page premium">
      <h2>Sintonia Premium ✦</h2>
      {params.get('status') === 'success' && <p className="ok">Pagamento recebido! Seu Premium será ativado em instantes.</p>}
      {me?.isPremium && <p className="ok">Você é Premium até {new Date(me.premiumUntil!).toLocaleDateString('pt-BR')}. Comprar de novo soma ao tempo atual.</p>}
      <ul className="perks">{PERKS.map(([i, t]) => <li key={t}><span>{i}</span>{t}</li>)}</ul>
      {plans && (
        <div className="plans">
          {plans.plans.map((p) => (
            <button key={p.id} className={selected === p.id ? 'plan on' : 'plan'} onClick={() => setSelected(p.id)}>
              <b>{p.label}</b>
              <span className="price">{brl(p.priceCents / p.months)}<small>/mês</small></span>
              <small>{brl(p.priceCents)} no total</small>
              {p.id === 'semester' && <i>Mais popular</i>}
            </button>
          ))}
        </div>
      )}
      {error && <p className="error">{error}</p>}
      {plans?.enabled ? (
        <button className="btn btn-gold" disabled={busy} onClick={buy}>{busy ? 'Abrindo pagamento…' : 'Continuar para o pagamento'}</button>
      ) : (
        <p className="muted center">Os pagamentos ainda não foram configurados neste servidor.</p>
      )}
      <p className="muted small">Pagamento único processado com segurança pelo Stripe. Não renova automaticamente.</p>
    </div>
  );
}
