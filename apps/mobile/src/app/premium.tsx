import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Linking from 'expo-linking';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Btn, notifyMsg } from '@/components/ui';
import { C, s } from '@/lib/theme';

interface Plan { id: string; months: number; priceCents: number; label: string }
const brl = (c: number) => `R$ ${(c / 100).toFixed(2).replace('.', ',')}`;
const PERKS = [['❤️', 'Curtidas ilimitadas'], ['👀', 'Veja quem curtiu você'], ['↩️', 'Volte atrás no último swipe'], ['⭐', '5 Super Likes por dia'], ['⚡', '1 Boost por dia']];

export default function Premium() {
  const { me, reloadMe } = useSession();
  const [plans, setPlans] = useState<{ enabled: boolean; plans: Plan[] } | null>(null);
  const [sel, setSel] = useState('semester');

  useEffect(() => { api('/premium/plans').then(setPlans); return () => { reloadMe(); }; }, [reloadMe]);

  const buy = async () => {
    try { const { url } = await api('/premium/checkout', { body: { planId: sel } }); await Linking.openURL(url); }
    catch (e: any) { notifyMsg(e.message); }
  };

  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={s.pad}>
        <Text style={[s.link, { textAlign: 'right' }]} onPress={() => router.back()}>Fechar</Text>
        <Text style={[s.h1, { color: '#f59f00' }]}>Sintonia Premium ✦</Text>
        {me?.isPremium && <Text style={{ color: '#0b7a52', marginBottom: 8 }}>Você é Premium até {new Date(me.premiumUntil!).toLocaleDateString('pt-BR')}.</Text>}
        {PERKS.map(([i, t]) => (
          <View key={t} style={[s.row, { paddingVertical: 10, borderBottomWidth: 1, borderColor: C.line }]}><Text style={{ fontSize: 22 }}>{i}</Text><Text style={{ fontSize: 16 }}>{t}</Text></View>
        ))}
        <View style={{ flexDirection: 'row', gap: 8, marginVertical: 18 }}>
          {plans?.plans.map((p) => (
            <Pressable key={p.id} onPress={() => setSel(p.id)} style={{ flex: 1, borderWidth: 2, borderColor: sel === p.id ? C.gold : C.line, backgroundColor: sel === p.id ? '#fffaf0' : '#fff', borderRadius: 14, padding: 12, alignItems: 'center', gap: 4 }}>
              <Text style={{ fontWeight: '700' }}>{p.label}</Text>
              <Text style={{ fontSize: 17, fontWeight: '800' }}>{brl(p.priceCents / p.months)}</Text>
              <Text style={[s.muted, { fontSize: 11 }]}>por mês</Text>
            </Pressable>
          ))}
        </View>
        {plans?.enabled ? <Btn title="Continuar para o pagamento" variant="gold" onPress={buy} /> : <Text style={[s.muted, { textAlign: 'center' }]}>Pagamentos ainda não configurados neste servidor.</Text>}
        <Text style={[s.muted, { fontSize: 12, marginTop: 12 }]}>Pagamento único pelo Stripe, sem renovação automática. Depois de pagar, volte ao app.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
