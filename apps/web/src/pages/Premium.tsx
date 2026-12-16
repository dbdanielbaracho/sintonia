// Tela de assinatura no estilo Tinder: abas Plus / Gold / Platinum, escolha do período e compras avulsas.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, hasPlan, PLAN_NAME, type FeatureKey, type Plan } from '../api';
import { useCatalog } from '../hooks/useCatalog';
import { useSession } from '../session';

interface PlanInfo { id: Exclude<Plan, 'free'>; label: string; features: string[]; options: { months: 1 | 6 | 12; priceCents: number; fullPriceCents?: number }[] }
interface Data { enabled: boolean; promo: { percent: number; until: string | null; label: string } | null; plans: PlanInfo[]; packs: { id: string; label: string; priceCents: number }[] }
const brl = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const GRAD: Record<string, string> = {
  plus: 'linear-gradient(135deg,#fd5068,#ff7854)', gold: 'linear-gradient(135deg,#f7c948,#e0a500)', platinum: 'linear-gradient(135deg,#4a4a4a,#111)',
};
// Tabela de comparação montada com o que o administrador configurou (plano de cada recurso e recursos ligados).
const COMPARE: [FeatureKey, string][] = [
  ['unlimitedLikes', 'Curtidas ilimitadas'], ['rewind', 'Voltar atrás ilimitado'], ['passport', 'Passaporte para qualquer cidade'],
  ['incognito', 'Modo Incógnito'], ['likesYou', 'Veja quem curtiu você'], ['topPicks', 'Destaques do dia'],
  ['messageBeforeMatch', 'Mensagem antes do match'], ['priorityLikes', 'Curtida prioritária'], ['readReceipts', 'Confirmação de leitura'],
];
const RANK: Record<Plan, number> = { free: 0, plus: 1, gold: 2, platinum: 3 };

export default function Premium() {
  const { me, reloadMe } = useSession();
  const [params] = useSearchParams();
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<Exclude<Plan, 'free'>>((params.get('plan') as any) || 'gold');
  const [months, setMonths] = useState<1 | 6 | 12>(6);
  const [error, setError] = useState('');
  const catalog = useCatalog();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Data>('/premium/plans').then(setData);
    if (params.get('status') === 'success') { setTimeout(reloadMe, 1500); setTimeout(reloadMe, 5000); }
  }, [params, reloadMe]);

  const go = async (path: string, body: object) => {
    setBusy(true); setError('');
    try { const { url } = await api(path, { body }); window.location.href = url; }
    catch (e: any) { setError(e.message); setBusy(false); }
  };

  const plan = data?.plans.find((p) => p.id === tab);
  const current = me?.plan ?? 'free';

  return (
    <div className="page premium">
      {params.get('status') === 'success' && <p className="ok">Pagamento recebido! Seu plano é ativado em instantes.</p>}
      {current !== 'free' && <p className="ok">Você é <b>{PLAN_NAME[current]}</b>{me?.planUntil && ` até ${new Date(me.planUntil).toLocaleDateString('pt-BR')}`}.</p>}

      {data?.promo && (
        <div className="promo-banner">🔥 {data.promo.label || 'Promoção'}: <b>{data.promo.percent}% off</b>{data.promo.until && ` até ${new Date(data.promo.until).toLocaleDateString('pt-BR')}`}</div>
      )}
      <div className="plan-tabs">
        {(['plus', 'gold', 'platinum'] as const).map((p) => (
          <button key={p} className={tab === p ? 'on' : ''} style={tab === p ? { background: GRAD[p] } : undefined} onClick={() => setTab(p)}>{PLAN_NAME[p]}</button>
        ))}
      </div>

      <div className="plan-hero" style={{ background: GRAD[tab] }}>
        <h2>Sintonia {PLAN_NAME[tab]}</h2>
        <p>{tab === 'plus' ? 'Curta sem limites e viaje com o Passaporte.' : tab === 'gold' ? 'Veja quem já curtiu você e dê match na hora.' : 'Seja visto primeiro e mande mensagem antes do match.'}</p>
      </div>

      {plan && (
        <div className="plans">
          {plan.options.map((o) => (
            <button key={o.months} className={months === o.months ? 'plan on' : 'plan'} onClick={() => setMonths(o.months)}>
              <b>{o.months} {o.months === 1 ? 'mês' : 'meses'}</b>
              {o.fullPriceCents && o.fullPriceCents > o.priceCents && <s className="muted small">{brl(o.fullPriceCents)}</s>}
              <span className="price">{brl(o.priceCents / o.months)}<small>/mês</small></span>
              <small>{brl(o.priceCents)} {o.months === 1 ? 'por mês' : `a cada ${o.months} meses`}</small>
              {o.months === 6 && <i>Mais popular</i>}
              {o.months === 12 && <i>Melhor preço</i>}
            </button>
          ))}
        </div>
      )}

      {error && <p className="error">{error}</p>}
      {data?.enabled ? (
        hasPlan(me, tab) && me?.hasSubscription
          ? <button className="btn btn-outline" disabled={busy} onClick={() => go('/premium/portal', {})}>Gerenciar ou cancelar assinatura</button>
          : <button className="btn btn-primary" style={{ background: GRAD[tab] }} disabled={busy} onClick={() => go('/premium/checkout', { plan: tab, months })}>
              {busy ? 'Abrindo pagamento…' : `Assinar ${PLAN_NAME[tab]}`}
            </button>
      ) : <p className="muted center">Os pagamentos ainda não foram configurados neste servidor.</p>}
      <p className="muted small center">Renova automaticamente. Cancele quando quiser em Perfil → Configurações → Gerenciar assinatura. Direito de arrependimento de 7 dias.</p>

      <h4 className="sec">O que vem em cada plano</h4>
      <table className="compare">
        <thead><tr><th /><th>Plus</th><th>Gold</th><th>Platinum</th></tr></thead>
        <tbody>
          {COMPARE.filter(([k]) => catalog?.enabled[k] !== false).map(([k, label]) => {
            const min = (catalog?.featurePlan[k] ?? 'plus') as Plan;
            return <tr key={k}><td>{label}</td>{(['plus', 'gold', 'platinum'] as const).map((p) => <td key={p}>{RANK[p] >= RANK[min] ? '✓' : '—'}</td>)}</tr>;
          })}
        </tbody>
      </table>

      {!!data?.packs.length && (
        <>
          <h4 className="sec">Compras avulsas</h4>
          <div className="packs">
            {data.packs.map((p) => (
              <button key={p.id} className={params.get('pack') && p.id.startsWith(params.get('pack')!) ? 'pack on' : 'pack'} disabled={!data.enabled || busy} onClick={() => go('/premium/packs/checkout', { packId: p.id })}>
                <span>{p.id.startsWith('boost') ? '⚡' : '⭐'}</span><b>{p.label}</b><small>{brl(p.priceCents)}</small>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
