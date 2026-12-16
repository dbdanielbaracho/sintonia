// Assinaturas no estilo Tinder: Plus / Gold / Platinum (1, 6 ou 12 meses) e compras avulsas.
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Linking from 'expo-linking';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, hasPlan, PLAN_COLOR, PLAN_NAME, PLAN_RANK, type FeatureKey, type Plan } from '@/lib/api';
import { useCatalog } from '@/lib/useCatalog';
import { useSession } from '@/lib/session';
import { Btn, notifyMsg } from '@/components/ui';
import { C, s } from '@/lib/theme';

type Paid = Exclude<Plan, 'free'>;
interface PlanInfo { id: Paid; label: string; features: string[]; options: { months: 1 | 6 | 12; priceCents: number }[] }
interface Data { enabled: boolean; plans: PlanInfo[]; packs: { id: string; label: string; priceCents: number }[] }
const brl = (c: number) => `R$ ${(c / 100).toFixed(2).replace('.', ',')}`;
const PITCH: Record<Paid, string> = {
  plus: 'Curta sem limites e viaje com o Passaporte.',
  gold: 'Veja quem já curtiu você e dê match na hora.',
  platinum: 'Seja visto primeiro e mande mensagem antes do match.',
};
const COMPARE: [FeatureKey, string][] = [
  ['unlimitedLikes', 'Curtidas ilimitadas'], ['rewind', 'Voltar atrás ilimitado'], ['passport', 'Passaporte'], ['incognito', 'Modo Incógnito'],
  ['likesYou', 'Veja quem curtiu você'], ['topPicks', 'Destaques do dia'], ['messageBeforeMatch', 'Mensagem antes do match'],
  ['priorityLikes', 'Curtida prioritária'], ['readReceipts', 'Confirmação de leitura'],
];

export default function Premium() {
  const { me, reloadMe } = useSession();
  const catalog = useCatalog();
  const params = useLocalSearchParams<{ plan?: string; pack?: string }>();
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<Paid>((['plus', 'gold', 'platinum'].includes(params.plan ?? '') ? params.plan : 'gold') as Paid);
  const [months, setMonths] = useState<1 | 6 | 12>(6);
  const [busy, setBusy] = useState(false);

  useEffect(() => { api<Data>('/premium/plans').then(setData).catch(() => {}); return () => { reloadMe(); }; }, [reloadMe]);

  const go = async (path: string, body: object) => {
    setBusy(true);
    try { const { url } = await api(path, { body }); await Linking.openURL(url); }
    catch (e: any) { notifyMsg(e.message); }
    finally { setBusy(false); }
  };

  const plan = data?.plans.find((p) => p.id === tab);
  const [c1, c2] = PLAN_COLOR[tab];
  const subscribed = hasPlan(me, tab) && me?.hasSubscription;

  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={s.pad}>
        <Text style={[s.link, { textAlign: 'right' }]} onPress={() => router.back()}>Fechar</Text>
        {me && me.plan !== 'free' && <Text style={{ color: '#0b7a52', marginBottom: 8 }}>Você é {PLAN_NAME[me.plan]}{me.planUntil ? ` até ${new Date(me.planUntil).toLocaleDateString('pt-BR')}` : ''}.</Text>}

        <View style={{ flexDirection: 'row', backgroundColor: C.soft, borderRadius: 99, padding: 4, gap: 4 }}>
          {(['plus', 'gold', 'platinum'] as const).map((p) => (
            <Pressable key={p} onPress={() => setTab(p)} style={{ flex: 1, padding: 9, borderRadius: 99, backgroundColor: tab === p ? PLAN_COLOR[p][1] : 'transparent' }}>
              <Text style={{ textAlign: 'center', fontWeight: '800', color: tab === p ? '#fff' : C.muted }}>{PLAN_NAME[p]}</Text>
            </Pressable>
          ))}
        </View>

        <LinearGradient colors={[c1, c2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 18, padding: 22, marginTop: 14 }}>
          <Text style={{ color: '#fff', fontSize: 24, fontWeight: '800' }}>Sintonia {PLAN_NAME[tab]}</Text>
          <Text style={{ color: '#fff', opacity: 0.92, marginTop: 4 }}>{PITCH[tab]}</Text>
        </LinearGradient>

        <View style={{ flexDirection: 'row', gap: 8, marginVertical: 18 }}>
          {plan?.options.map((o) => (
            <Pressable key={o.months} onPress={() => setMonths(o.months)} style={{ flex: 1, borderWidth: 2, borderColor: months === o.months ? c2 : C.line, borderRadius: 14, padding: 10, alignItems: 'center', gap: 3 }}>
              {o.months !== 1 && <Text style={{ fontSize: 10, fontWeight: '800', color: c2 }}>{o.months === 6 ? 'MAIS POPULAR' : 'MELHOR PREÇO'}</Text>}
              <Text style={{ fontWeight: '700' }}>{o.months} {o.months === 1 ? 'mês' : 'meses'}</Text>
              <Text style={{ fontSize: 16, fontWeight: '800' }}>{brl(o.priceCents / o.months)}</Text>
              <Text style={[s.muted, { fontSize: 11 }]}>por mês</Text>
            </Pressable>
          ))}
        </View>

        {data?.enabled ? (
          subscribed
            ? <Btn title="Gerenciar ou cancelar assinatura" variant="outline" disabled={busy} onPress={() => go('/premium/portal', {})} />
            : <Btn title={busy ? 'Abrindo pagamento…' : `Assinar ${PLAN_NAME[tab]}`} variant="gold" disabled={busy} onPress={() => go('/premium/checkout', { plan: tab, months })} />
        ) : <Text style={[s.muted, { textAlign: 'center' }]}>Pagamentos ainda não configurados neste servidor.</Text>}
        <Text style={[s.muted, { fontSize: 12, marginTop: 10, textAlign: 'center' }]}>Renova automaticamente. Cancele quando quiser. Direito de arrependimento de 7 dias. Depois de pagar, volte ao app.</Text>

        <Text style={s.h4}>O que vem no {PLAN_NAME[tab]}</Text>
        {COMPARE.filter(([k]) => catalog?.enabled[k] !== false).map(([k, f]) => {
          const min = (catalog?.featurePlan[k] ?? 'plus') as Plan;
          const ok = PLAN_RANK[tab] >= PLAN_RANK[min];
          return (
            <View key={f} style={[s.row, { paddingVertical: 9, borderBottomWidth: 1, borderColor: C.line }]}>
              <Text style={{ color: ok ? C.like : '#c9c5d3', fontWeight: '800', width: 18 }}>{ok ? '✓' : '—'}</Text>
              <Text style={{ color: ok ? C.fg : C.muted }}>{f}</Text>
            </View>
          );
        })}

        {!!data?.packs.length && (
          <>
            <Text style={s.h4}>Compras avulsas</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {data.packs.map((p) => (
                <Pressable key={p.id} disabled={!data.enabled || busy} onPress={() => go('/premium/packs/checkout', { packId: p.id })}
                  style={{ width: '31%', borderWidth: 2, borderColor: params.pack && p.id.startsWith(params.pack) ? C.g2 : C.line, borderRadius: 14, padding: 10, alignItems: 'center', opacity: data.enabled ? 1 : 0.5 }}>
                  <Text style={{ fontSize: 22 }}>{p.id.startsWith('boost') ? '⚡' : '⭐'}</Text>
                  <Text style={{ fontWeight: '700', textAlign: 'center', fontSize: 13 }}>{p.label}</Text>
                  <Text style={s.muted}>{brl(p.priceCents)}</Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
