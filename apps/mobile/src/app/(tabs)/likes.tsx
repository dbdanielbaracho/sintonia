import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { api, media, type Profile } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Btn, ProfileModal, VerifiedBadge, upsell } from '@/components/ui';
import { useCatalog } from '@/components/ProfileExtras';
import { isOn, planFor, PLAN_NAME } from '@/lib/api';
import { C, s } from '@/lib/theme';

type Liker = Profile & { superlikedYou?: boolean };
interface ListData { count: number; locked: boolean; users: Liker[] }

// Aba "Curtidas" do Tinder: "X curtidas" (Gold) e "Destaques" do dia (Gold).
export default function Likes() {
  const { setMatchPopup } = useSession();
  const catalog = useCatalog();
  const [tab, setTab] = useState<'likes' | 'picks'>('likes');
  const [likes, setLikes] = useState<ListData | null>(null);
  const [picks, setPicks] = useState<ListData | null>(null);
  const [info, setInfo] = useState<Profile | null>(null);

  useFocusEffect(useCallback(() => {
    api<ListData>('/likes').then(setLikes).catch(() => setLikes({ count: 0, locked: true, users: [] }));
    api<ListData>('/top-picks').then(setPicks).catch(() => setPicks({ count: 0, locked: true, users: [] }));
  }, []));

  const act = async (p: Liker, action: 'like' | 'pass' | 'superlike') => {
    const drop = (d: ListData | null) => d && { ...d, count: Math.max(0, d.count - 1), users: d.users.filter((u) => u.id !== p.id) };
    setLikes(drop); setPicks(drop);
    try {
      const r = await api('/swipes', { body: { targetId: p.id, action } });
      if (r?.matched) setMatchPopup({ matchId: r.matchId, user: r.user });
    } catch (e: any) { upsell(e); }
  };

  const data = tab === 'likes' ? likes : picks;
  if (!data) return <View style={s.screen} />;
  return (
    <View style={[s.screen, s.pad]}>
      <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderColor: C.line, marginHorizontal: -18, marginTop: -8 }}>
        {(['likes', 'picks'] as const).filter((t) => t === 'likes' || isOn(catalog, 'topPicks')).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} style={{ flex: 1, padding: 12, borderBottomWidth: 3, borderColor: tab === t ? C.gold : 'transparent' }}>
            <Text style={{ textAlign: 'center', fontWeight: '700', color: tab === t ? C.fg : C.muted }}>{t === 'likes' ? `${likes?.count ?? 0} curtidas` : 'Destaques'}</Text>
          </Pressable>
        ))}
      </View>
      {data.locked ? (
        <View style={{ alignItems: 'center', marginTop: 20 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
            {Array.from({ length: Math.min(Math.max(data.count, 2), 4) }).map((_, i) => (
              <View key={i} style={{ width: '46%', aspectRatio: 3 / 4, borderRadius: 14, backgroundColor: i % 2 ? '#f9c4df' : '#e5c6f7' }} />
            ))}
          </View>
          <Text style={{ textAlign: 'center', marginTop: 16 }}>{tab === 'likes' ? `Assine o ${PLAN_NAME[planFor(catalog, 'likesYou')]} para ver quem já curtiu você e dar match na hora.` : `Os Destaques são escolhidos todo dia para você. Assine o ${PLAN_NAME[planFor(catalog, 'topPicks')]} para ver e curtir.`}</Text>
          <Btn title={tab === 'likes' ? 'Ver quem me curtiu' : 'Desbloquear Destaques'} variant="gold" onPress={() => router.push(`/premium?plan=${planFor(catalog, tab === 'likes' ? 'likesYou' : 'topPicks')}`)} style={{ paddingHorizontal: 30 }} />
        </View>
      ) : (
        <FlatList
          data={data.users}
          numColumns={2}
          keyExtractor={(u) => u.id}
          columnWrapperStyle={{ gap: 10 }}
          contentContainerStyle={{ gap: 10, paddingVertical: 10 }}
          ListHeaderComponent={tab === 'picks' ? <Text style={s.muted}>Escolhidos para você hoje · renovam a cada 24 horas</Text> : undefined}
          ListEmptyComponent={<Text style={s.muted}>{tab === 'likes' ? 'Ainda não há novas curtidas. Capriche nas fotos e na bio!' : 'Você já viu todos os Destaques de hoje. Volte amanhã!'}</Text>}
          renderItem={({ item: u }) => (
            <Pressable onPress={() => setInfo(u)} style={{ flex: 1 / 2, aspectRatio: 3 / 4, borderRadius: 14, overflow: 'hidden', backgroundColor: '#ccc' }}>
              <Image source={{ uri: media(u.photos[0]?.url) }} style={{ flex: 1 }} contentFit="cover" />
              {u.superlikedYou && <Text style={{ position: 'absolute', top: 8, left: 8, backgroundColor: '#fff3c4', color: '#7a5200', fontSize: 11, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, overflow: 'hidden' }}>⭐ Super</Text>}
              <View style={{ position: 'absolute', bottom: 48, left: 10, right: 10 }}>
                <View style={[s.row, { gap: 4 }]}><Text style={{ color: '#fff', fontWeight: '800', textShadowColor: '#000', textShadowRadius: 6 }}>{u.name}, {u.age}</Text>{u.verified && <VerifiedBadge size={14} />}</View>
                {!!u.reason && <Text style={{ color: '#fff', fontSize: 11, textShadowColor: '#000', textShadowRadius: 6 }}>{u.reason}</Text>}
              </View>
              <View style={{ position: 'absolute', bottom: 8, left: 8, right: 8, flexDirection: 'row', gap: 8 }}>
                <Pressable onPress={() => act(u, 'pass')} style={{ flex: 1, backgroundColor: '#fff', borderRadius: 99, padding: 6, alignItems: 'center' }}><Ionicons name="close" size={20} color={C.nope} /></Pressable>
                {tab === 'picks' && <Pressable onPress={() => act(u, 'superlike')} style={{ flex: 1, backgroundColor: '#fff', borderRadius: 99, padding: 6, alignItems: 'center' }}><Ionicons name="star" size={20} color={C.super} /></Pressable>}
                <Pressable onPress={() => act(u, 'like')} style={{ flex: 1, backgroundColor: '#fff', borderRadius: 99, padding: 6, alignItems: 'center' }}><Ionicons name="heart" size={20} color={C.like} /></Pressable>
              </View>
            </Pressable>
          )}
        />
      )}
      {info && <ProfileModal profile={info} onClose={() => setInfo(null)} />}
    </View>
  );
}
