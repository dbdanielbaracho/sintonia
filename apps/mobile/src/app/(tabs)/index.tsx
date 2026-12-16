import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api, type Profile } from '@/lib/api';
import { useSession } from '@/lib/session';
import SwipeCard, { type SwipeAction, type SwipeCardHandle } from '@/components/SwipeCard';
import { Btn, ProfileModal, notifyMsg } from '@/components/ui';
import { C, s } from '@/lib/theme';

export default function Discover() {
  const { setMatchPopup, me } = useSession();
  const [deck, setDeck] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState<Profile | null>(null);
  const [superLeft, setSuperLeft] = useState(0);
  const topRef = useRef<SwipeCardHandle>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, u] = await Promise.all([api<Profile[]>('/discover?limit=20'), api('/swipes/usage')]);
      setDeck(list);
      setSuperLeft(u.superlikesLeft);
    } catch (e: any) { notifyMsg(e.message); }
    finally { setLoading(false); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carregamento inicial da pilha
  useEffect(() => { load(); }, [load]);

  const onSwipe = async (p: Profile, action: SwipeAction) => {
    setDeck((d) => d.filter((x) => x.id !== p.id));
    try {
      const r = await api('/swipes', { body: { targetId: p.id, action } });
      if (r.matched) setMatchPopup({ matchId: r.matchId, user: r.user });
      if (action === 'superlike') setSuperLeft((n) => Math.max(0, n - 1));
    } catch (e: any) {
      setDeck((d) => [p, ...d]);
      notifyMsg(e.message);
      if (e.code === 'out_of_likes') router.push('/premium');
    }
    if (deck.length <= 3)
      api<Profile[]>('/discover?limit=20').then((more) => setDeck((d) => [...d, ...more.filter((m) => !d.some((x) => x.id === m.id) && m.id !== p.id)])).catch(() => {});
  };

  const premiumAction = async (path: string, ok: (r: any) => void) => {
    try { ok(await api(path, { body: {} })); }
    catch (e: any) { if (e.code === 'premium_required') router.push('/premium'); else notifyMsg(e.message); }
  };

  const visible = deck.slice(0, 2).reverse();

  return (
    <View style={[s.screen, { paddingHorizontal: 12 }]}>
      <View style={{ flex: 1, marginTop: 4 }}>
        {loading && !deck.length && <View style={st.empty}><ActivityIndicator size="large" color={C.g2} /><Text style={s.muted}>Procurando pessoas perto de você…</Text></View>}
        {!loading && !deck.length && (
          <View style={st.empty}>
            <Text style={{ fontSize: 56 }}>🔭</Text>
            <Text style={s.h2}>Acabaram os perfis por aqui</Text>
            <Text style={[s.muted, { textAlign: 'center' }]}>Aumente a distância ou a faixa de idade no seu perfil para ver mais pessoas.</Text>
            <Btn title="Ajustar preferências" variant="outline" onPress={() => router.push('/profile')} style={{ paddingHorizontal: 24 }} />
            <Text style={s.link} onPress={load}>Tentar de novo</Text>
          </View>
        )}
        {visible.map((p) => {
          const top = p.id === deck[0].id;
          return <SwipeCard key={p.id} ref={top ? topRef : undefined} profile={p} top={top} onSwipe={(a) => onSwipe(p, a)} onInfo={() => setInfo(p)} />;
        })}
      </View>
      <View style={st.actions}>
        <Act icon="arrow-undo" color={C.gold} small onPress={() => premiumAction('/swipes/rewind', (p) => setDeck((d) => [p, ...d]))} />
        <Act icon="close" color={C.nope} onPress={() => topRef.current?.fling('pass')} disabled={!deck.length} />
        <Act icon="star" color={C.super} small badge={superLeft} onPress={() => topRef.current?.fling('superlike')} disabled={!deck.length} />
        <Act icon="heart" color={C.like} onPress={() => topRef.current?.fling('like')} disabled={!deck.length} />
        <Act icon="flash" color={C.boost} small onPress={() => premiumAction('/boost', () => notifyMsg('Boost ativado por 30 minutos ⚡'))} />
      </View>
      {!me?.discoverable && <Text style={st.banner}>Seu perfil está oculto. Ative em Perfil → Configurações.</Text>}
      {info && <ProfileModal profile={info} onClose={() => setInfo(null)} onBlocked={() => setDeck((d) => d.filter((x) => x.id !== info.id))} />}
    </View>
  );
}

function Act({ icon, color, onPress, small, disabled, badge }: { icon: any; color: string; onPress: () => void; small?: boolean; disabled?: boolean; badge?: number }) {
  const size = small ? 48 : 64;
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [st.act, { width: size, height: size, borderRadius: size / 2, opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.9 : 1 }] }]}>
      <Ionicons name={icon} size={small ? 22 : 32} color={color} />
      {!!badge && <View style={st.badge}><Text style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>{badge}</Text></View>}
    </Pressable>
  );
}

const st = StyleSheet.create({
  empty: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
  actions: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 14, paddingVertical: 14 },
  act: { backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', elevation: 4, shadowColor: '#28143c', shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  badge: { position: 'absolute', top: -3, right: -3, backgroundColor: C.super, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  banner: { backgroundColor: '#fff3c4', color: '#7a5200', padding: 8, borderRadius: 10, marginBottom: 8, fontSize: 13 },
});
