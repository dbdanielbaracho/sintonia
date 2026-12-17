import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import { api, media, type DdMatch, type MatchItem } from '@/lib/api';
import { Avatars } from '@/components/Modes';
import { useSession } from '@/lib/session';
import { C, s } from '@/lib/theme';

function timeAgo(iso: string) {
  const sec = (Date.now() - new Date(iso).getTime()) / 1000;
  if (sec < 60) return 'agora';
  if (sec < 3600) return `${Math.floor(sec / 60)} min`;
  if (sec < 86400) return `${Math.floor(sec / 3600)} h`;
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}

export default function Matches() {
  const { socket } = useSession();
  const [list, setList] = useState<MatchItem[]>([]);
  const [filter, setFilter] = useState('');
  const [groups, setGroups] = useState<DdMatch[]>([]);
  const load = useCallback(() => {
    api<MatchItem[]>('/matches').then(setList).catch(() => {});
    api<DdMatch[]>('/dd/matches').then(setGroups).catch(() => setGroups([]));
  }, []);

  useFocusEffect(load);
  useEffect(() => {
    socket?.on('message:new', load); socket?.on('match:new', load); socket?.on('match:removed', load); socket?.on('dd:message', load); socket?.on('dd:match', load);
    return () => { socket?.off('message:new', load); socket?.off('match:new', load); socket?.off('match:removed', load); socket?.off('dd:message', load); socket?.off('dd:match', load); };
  }, [socket, load]);

  const fresh = list.filter((m) => !m.lastMessage);
  const convos = list.filter((m) => m.lastMessage && m.user.name.toLowerCase().includes(filter.toLowerCase()));

  return (
    <View style={s.screen}>
      <FlatList
        data={convos}
        keyExtractor={(m) => m.matchId}
        contentContainerStyle={s.pad}
        ListHeaderComponent={
          <>
            <Text style={{ color: C.g2, fontWeight: '700', fontSize: 15, marginBottom: 8 }}>Novos matches</Text>
            {fresh.length === 0 ? <Text style={s.muted}>Nenhum match novo. Continue deslizando!</Text> : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingBottom: 12 }}>
                {fresh.map((m) => (
                  <Pressable key={m.matchId} onPress={() => router.push(`/chat/${m.matchId}`)} style={{ alignItems: 'center', gap: 6 }}>
                    <Image source={{ uri: media(m.user.photos[0]?.url) }} style={{ width: 74, height: 96, borderRadius: 12, borderWidth: 2, borderColor: C.g2 }} />
                    <Text style={{ fontWeight: '600', fontSize: 13 }}>{m.user.name}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
            {groups.length > 0 && <>
              <Text style={{ color: C.g2, fontWeight: '700', fontSize: 15, marginTop: 14, marginBottom: 8 }}>Double Date 👯</Text>
              {groups.map((c) => (
                <Pressable key={c.matchId} onPress={() => router.push(`/double-date/chat/${c.matchId}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderColor: C.line }}>
                  <Avatars people={c.members} size={40} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700', fontSize: 15 }} numberOfLines={1}>{c.members.map((x) => x.name).join(', ')}</Text>
                    <Text numberOfLines={1} style={{ color: c.unread ? C.fg : C.muted, fontWeight: c.unread ? '700' : '400' }}>{c.lastMessage ? `${c.lastMessage.mine ? 'Você: ' : ''}${c.lastMessage.body}` : 'Novo match! Mandem a primeira mensagem.'}</Text>
                  </View>
                  {c.unread > 0 && <View style={{ backgroundColor: C.g2, borderRadius: 10, minWidth: 20, height: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}><Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{c.unread}</Text></View>}
                </Pressable>
              ))}
            </>}
            <Text style={{ color: C.g2, fontWeight: '700', fontSize: 15, marginTop: 14, marginBottom: 8 }}>Mensagens</Text>
            {list.some((m) => m.lastMessage) && <TextInput style={s.input} placeholder="Buscar conversa" placeholderTextColor={C.muted} value={filter} onChangeText={setFilter} />}
          </>
        }
        ListEmptyComponent={<Text style={[s.muted, { marginTop: 8 }]}>Quando você conversar com seus matches, as conversas aparecem aqui.</Text>}
        renderItem={({ item: m }) => (
          <Pressable onPress={() => router.push(`/chat/${m.matchId}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderColor: C.line }}>
            <Image source={{ uri: media(m.user.photos[0]?.url) }} style={{ width: 58, height: 58, borderRadius: 29 }} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontWeight: '700', fontSize: 16 }}>{m.user.name}</Text>
                <Text style={[s.muted, { fontSize: 12 }]}>{timeAgo(m.lastMessage!.createdAt)}</Text>
              </View>
              <Text numberOfLines={1} style={{ color: m.unread ? C.fg : C.muted, fontWeight: m.unread ? '700' : '400' }}>
                {m.lastMessage!.mine ? 'Você: ' : ''}{m.lastMessage!.body}
              </Text>
            </View>
            {m.unread > 0 && <View style={{ backgroundColor: C.g2, borderRadius: 10, minWidth: 20, height: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}><Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{m.unread}</Text></View>}
          </Pressable>
        )}
      />
    </View>
  );
}
