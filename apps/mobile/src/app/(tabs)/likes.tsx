import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { api, media, type Profile } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Btn, ProfileModal } from '@/components/ui';
import { C, s } from '@/lib/theme';

type Liker = Profile & { superlikedYou: boolean };

export default function Likes() {
  const { setMatchPopup } = useSession();
  const [data, setData] = useState<{ count: number; locked: boolean; users: Liker[] } | null>(null);
  const [info, setInfo] = useState<Profile | null>(null);

  useFocusEffect(useCallback(() => { api('/likes').then(setData).catch(() => {}); }, []));

  const act = async (p: Liker, action: 'like' | 'pass') => {
    setData((d) => d && { ...d, count: d.count - 1, users: d.users.filter((u) => u.id !== p.id) });
    const r = await api('/swipes', { body: { targetId: p.id, action } }).catch(() => null);
    if (r?.matched) setMatchPopup({ matchId: r.matchId, user: r.user });
  };

  if (!data) return <View style={s.screen} />;
  return (
    <View style={[s.screen, s.pad]}>
      <Text style={s.h2}>{data.count} {data.count === 1 ? 'pessoa curtiu' : 'pessoas curtiram'} você</Text>
      {data.locked ? (
        <View style={{ alignItems: 'center', marginTop: 20 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
            {Array.from({ length: Math.min(Math.max(data.count, 2), 4) }).map((_, i) => (
              <View key={i} style={{ width: '46%', aspectRatio: 3 / 4, borderRadius: 14, backgroundColor: i % 2 ? '#f9c4df' : '#e5c6f7' }} />
            ))}
          </View>
          <Text style={{ textAlign: 'center', marginTop: 16 }}>Assine o Premium para ver quem já curtiu você e dar match na hora.</Text>
          <Btn title="Ver quem me curtiu" variant="gold" onPress={() => router.push('/premium')} style={{ paddingHorizontal: 30 }} />
        </View>
      ) : (
        <FlatList
          data={data.users}
          numColumns={2}
          keyExtractor={(u) => u.id}
          columnWrapperStyle={{ gap: 10 }}
          contentContainerStyle={{ gap: 10, paddingVertical: 10 }}
          ListEmptyComponent={<Text style={s.muted}>Ainda não há novas curtidas. Capriche nas fotos e na bio!</Text>}
          renderItem={({ item: u }) => (
            <Pressable onPress={() => setInfo(u)} style={{ flex: 1 / 2, aspectRatio: 3 / 4, borderRadius: 14, overflow: 'hidden', backgroundColor: '#ccc' }}>
              <Image source={{ uri: media(u.photos[0]?.url) }} style={{ flex: 1 }} contentFit="cover" />
              {u.superlikedYou && <Text style={{ position: 'absolute', top: 8, left: 8, backgroundColor: '#fff3c4', color: '#7a5200', fontSize: 11, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, overflow: 'hidden' }}>⭐ Super</Text>}
              <Text style={{ position: 'absolute', bottom: 48, left: 10, color: '#fff', fontWeight: '800', textShadowColor: '#000', textShadowRadius: 6 }}>{u.name}, {u.age}</Text>
              <View style={{ position: 'absolute', bottom: 8, left: 8, right: 8, flexDirection: 'row', gap: 8 }}>
                <Pressable onPress={() => act(u, 'pass')} style={{ flex: 1, backgroundColor: '#fff', borderRadius: 99, padding: 6, alignItems: 'center' }}><Ionicons name="close" size={20} color={C.nope} /></Pressable>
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
