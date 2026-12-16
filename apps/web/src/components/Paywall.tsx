// Janela de "assine para usar" no estilo Tinder. Qualquer tela chama upsell(erro) quando a API
// responde que o recurso é de outro plano; a janela mostra o plano certo e leva para a assinatura.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type Plan } from '../api';

interface Detail { plan: Exclude<Plan, 'free'> | 'pack'; message: string; pack?: 'boost' | 'superlike' }

export function upsell(err: { code?: string; message: string }) {
  const code = err.code ?? '';
  let detail: Detail | null = null;
  if (code.startsWith('upgrade_')) detail = { plan: code.slice(8) as any, message: err.message };
  else if (code === 'out_of_likes') detail = { plan: 'likes' as any, message: err.message };
  else if (code === 'out_of_superlikes') detail = { plan: 'pack', pack: 'superlike', message: err.message };
  else if (code === 'out_of_boosts') detail = { plan: 'pack', pack: 'boost', message: err.message };
  if (detail) window.dispatchEvent(new CustomEvent('paywall', { detail }));
  return !!detail;
}

const STYLE: Record<string, { title: string; grad: string; perks: string[] }> = {
  plus: { title: 'Sintonia Plus', grad: 'linear-gradient(135deg,#fd5068,#ff7854)', perks: ['Curtidas ilimitadas', 'Voltar atrás', 'Passaporte para qualquer cidade', 'Modo Incógnito'] },
  gold: { title: 'Sintonia Gold', grad: 'linear-gradient(135deg,#f7c948,#e0a500)', perks: ['Veja quem curtiu você', 'Destaques do dia', '5 Super Likes por semana', '1 Boost por mês', 'Tudo do Plus'] },
  platinum: { title: 'Sintonia Platinum', grad: 'linear-gradient(135deg,#4a4a4a,#1d1d1d)', perks: ['Mensagem antes do match', 'Curtida prioritária', 'Confirmação de leitura', 'Tudo do Gold'] },
  pack: { title: 'Ganhe mais destaque', grad: 'linear-gradient(135deg,#7b2ff7,#f107a3)', perks: [] },
};

export default function PaywallModal() {
  const nav = useNavigate();
  const [d, setD] = useState<Detail | null>(null);
  useEffect(() => {
    const on = (e: Event) => setD((e as CustomEvent<Detail>).detail);
    window.addEventListener('paywall', on);
    return () => window.removeEventListener('paywall', on);
  }, []);
  // Vantagens de cada plano vêm do painel admin (/premium/plans).
  const [perks, setPerks] = useState<Record<string, string[]>>({});
  const [likesPlan, setLikesPlan] = useState<string>('plus');
  useEffect(() => {
    if (!d) return;
    api<any>('/premium/plans').then((r) => setPerks(Object.fromEntries(r.plans.map((p: any) => [p.id, p.features])))).catch(() => {});
    api<any>('/catalog').then((c) => setLikesPlan(c.featurePlan?.unlimitedLikes ?? 'plus')).catch(() => {});
  }, [d]);
  if (!d) return null;
  const planKey = (d.plan as string) === 'likes' ? likesPlan : d.plan;
  const st = { ...STYLE[planKey], perks: perks[planKey] ?? STYLE[planKey].perks };
  const go = () => { setD(null); nav(planKey === 'pack' ? `/premium?pack=${d.pack}` : `/premium?plan=${planKey}`); };
  return (
    <div className="sheet-backdrop" onClick={() => setD(null)}>
      <div className="dialog paywall" onClick={(e) => e.stopPropagation()}>
        <div className="paywall-head" style={{ background: st.grad }}>
          <b>{st.title}</b>
          <p>{d.message}</p>
        </div>
        {!!st.perks.length && <ul className="perks">{st.perks.map((p) => <li key={p}><span>✓</span>{p}</li>)}</ul>}
        <button className="btn btn-primary" style={{ background: st.grad }} onClick={go}>
          {planKey === 'pack' ? `Comprar ${d.pack === 'boost' ? 'Boosts' : 'Super Likes'}` : `Quero o ${st.title.replace('Sintonia ', '')}`}
        </button>
        <button className="link" onClick={() => setD(null)}>Agora não</button>
      </div>
    </div>
  );
}
