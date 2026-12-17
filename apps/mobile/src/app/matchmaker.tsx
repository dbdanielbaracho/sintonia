// Matchmaker (como no Tinder): amigos e família recebem um link por 24 h, veem perfis da sua descoberta
// e recomendam quem combina com você. Eles não curtem nem mandam mensagem por você — quem decide é você.
import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { api, media, type Profile } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Btn, ProfileModal, confirmAsync, notifyMsg } from '@/components/ui';
import { shareText } from '@/components/ShareDate';
import { C, s } from '@/lib/theme';

interface MmInfo {
  maxFriends: number; hours: number;
  session: { code: string; url: string; expiresAt: string; focusId: string | null } | null;
  friends: { id: string; name: string; likes: number }[];
  recommendations: { profile: Profile; by: string[] }[];
}
const INVITE = 'Me ajuda a escolher no Sintonia? Abre o link e recomenda quem você acha que combina comigo 💘';

export async function shareMatchmaker(focusId?: string) {
  const r = await api<{ url: string }>('/matchmaker/session', { body: focusId ? { focusId } : {} });
  await shareText(focusId ? 'O que você acha desse perfil para mim? Me ajuda no Sintonia 💘' : INVITE, r.url);
}

export default function MatchmakerScreen() {
  const { socket } = useSession();
  const [d, setD] = useState<MmInfo | null>(null);
  const [view, setView] = useState<Profile | null>(null);
  const [now, setNow] = useState(0);
  const load = useCallback(() => { api<MmInfo>('/matchmaker').then((x) => { setD(x); setNow(Date.now()); }).catch((e) => notifyMsg(e.message)); }, []);
  useEffect(() => {
    load();
    socket?.on('mm:recommendation', load);
    return () => { socket?.off('mm:recommendation', load); };
  }, [load, socket]);

  const start = async () => { try { await api('/matchmaker/session', { body: {} }); load(); } catch (e: any) { notifyMsg(e.message); } };
  const end = async () => {
    if (!(await confirmAsync('Encerrar Matchmaker?', 'O link para de funcionar para seus amigos.'))) return;
    await api('/matchmaker/session', { method: 'DELETE' });
    load();
  };
  const left = d?.session ? Math.max(0, new Date(d.session.expiresAt).getTime() - now) : 0;

  return (
    <SafeAreaView style={s.screen}>
      <View style={[s.row, { padding: 10 }]}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel="Voltar"><Ionicons name="chevron-back" size={28} color={C.muted} /></Pressable>
        <Text style={{ fontSize: 20, fontWeight: '800' }}>💘 Matchmaker</Text>
      </View>
      {!d ? <Text style={[s.muted, s.pad]}>Carregando…</Text> : (
        <ScrollView contentContainerStyle={[s.pad, { gap: 10 }]}>
          <Text style={s.muted}>Chame até {d.maxFriends} amigos para ver perfis e recomendar quem combina com você. O link vale {d.hours} horas e funciona mesmo para quem não tem conta. Eles não curtem nem mandam mensagem por você: os recomendados aparecem primeiro na sua pilha, e você decide.</Text>
          {!d.session ? <Btn title="Convidar amigos" onPress={start} /> : (
            <View style={{ backgroundColor: C.soft, borderRadius: 14, padding: 12, gap: 8 }}>
              <Text selectable style={{ fontSize: 13 }}>{d.session.url}</Text>
              <Btn title="Compartilhar link" onPress={() => shareText(INVITE, d.session!.url)} />
              <Btn title="Mandar pelo WhatsApp" variant="outline" onPress={() => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(`${INVITE} ${d.session!.url}`)}`)} />
              <Text style={s.muted}>Termina em {Math.floor(left / 3600_000)} h {Math.floor((left % 3600_000) / 60_000)} min · {d.friends.length}/{d.maxFriends} amigos</Text>
              <Text style={[s.link, { color: C.nope }]} onPress={end}>Encerrar Matchmaker</Text>
            </View>
          )}
          {!!d.friends.length && <Text style={s.h4}>Quem está ajudando</Text>}
          {d.friends.map((f) => (
            <View key={f.id} style={[s.row, { justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderColor: C.line }]}>
              <Text>👤 {f.name}</Text><Text style={s.muted}>{f.likes} recomendação(ões)</Text>
            </View>
          ))}
          <Text style={s.h4}>Recomendados para você</Text>
          {!d.recommendations.length ? <Text style={s.muted}>Ainda nenhuma recomendação. Quando seus amigos recomendarem alguém, aparece aqui e no começo da sua pilha.</Text> : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {d.recommendations.map((r) => (
                <Pressable key={r.profile.id} onPress={() => setView(r.profile)} style={{ width: '48%', aspectRatio: 3 / 4, borderRadius: 14, overflow: 'hidden', backgroundColor: '#ddd' }}>
                  <Image source={{ uri: media(r.profile.photos[0]?.url) }} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" />
                  <View style={{ marginTop: 'auto', padding: 8, backgroundColor: 'rgba(0,0,0,.45)' }}>
                    <Text style={{ color: '#fff', fontWeight: '700' }}>{r.profile.name}, {r.profile.age}</Text>
                    <Text style={{ color: '#fff', fontSize: 12 }}>💘 por {r.by.join(', ')}</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          )}
          {d.recommendations.length > 0 && <Btn title="Ver na minha pilha" variant="outline" onPress={() => router.push('/')} />}
        </ScrollView>
      )}
      {view && <ProfileModal profile={view} onClose={() => setView(null)} onBlocked={load} />}
    </SafeAreaView>
  );
}
