// Chat em grupo do Double Date (as duas duplas juntas).
import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { api, ApiError, type DdMessage, type Profile } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Chip, ProfileModal, ReportModal, confirmAsync } from '@/components/ui';
import { AreYouSureModal, Avatars, BotherYou } from '@/components/Modes';
import { useCatalog } from '@/lib/useCatalog';
import { C, GRAD, s } from '@/lib/theme';

export default function DdChat() {
  const { id: matchId } = useLocalSearchParams<{ id: string }>();
  const { me, socket, refreshUnread } = useSession();
  const catalog = useCatalog();
  const [members, setMembers] = useState<Profile[]>([]);
  const [msgs, setMsgs] = useState<DdMessage[]>([]);
  const [text, setText] = useState('');
  const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState<Profile | null>(null);
  const [report, setReport] = useState<Profile | null>(null);
  const [ays, setAys] = useState<string | null>(null);
  const [gifOpen, setGifOpen] = useState(false);
  const [gifQ, setGifQ] = useState('');
  const [gifs, setGifs] = useState<{ id: string; url: string; preview: string }[]>([]);
  const list = useRef<FlatList>(null);

  useEffect(() => {
    api(`/dd/matches/${matchId}/messages`).then((d) => {
      setMembers(d.members); setMsgs(d.messages);
      api(`/dd/matches/${matchId}/read`, { body: {} }).then(refreshUnread).catch(() => {});
    }).catch(() => router.back());
  }, [matchId, refreshUnread]);
  useEffect(() => {
    if (!socket) return;
    const onMsg = (m: DdMessage) => {
      if (m.matchId !== matchId) return;
      setMsgs((l) => (l.some((x) => x.id === m.id) ? l : [...l, m]));
      if (m.senderId !== me?.id) api(`/dd/matches/${matchId}/read`, { body: {} }).then(refreshUnread).catch(() => {});
    };
    const onRemoved = (p: { matchId: string }) => p.matchId === matchId && router.back();
    socket.on('dd:message', onMsg); socket.on('dd:match-removed', onRemoved);
    return () => { socket.off('dd:message', onMsg); socket.off('dd:match-removed', onRemoved); };
  }, [socket, matchId, me?.id, refreshUnread]);
  useEffect(() => {
    if (!gifOpen) return;
    const t = setTimeout(() => api(`/gifs?q=${encodeURIComponent(gifQ)}`).then(setGifs).catch(() => {}), 300);
    return () => clearTimeout(t);
  }, [gifOpen, gifQ]);

  const send = (preset?: string, gifUrl?: string, confirm?: boolean) => {
    const body = gifUrl ? '' : (preset ?? text).trim();
    if (!body && !gifUrl) return;
    if (!gifUrl) setText('');
    api<DdMessage>(`/dd/matches/${matchId}/messages`, { body: { body, gifUrl, confirm } })
      .then((m) => setMsgs((l) => (l.some((x) => x.id === m.id) ? l : [...l, m])))
      .catch((e) => { if (e instanceof ApiError && e.code === 'are_you_sure') { setText(body); setAys(body); } });
  };
  const leave = async () => {
    setMenu(false);
    if (!(await confirmAsync('Sair da conversa', 'O match entre as duplas será desfeito para todos.'))) return;
    await api(`/dd/matches/${matchId}`, { method: 'DELETE' }).catch(() => {});
    router.back();
  };
  const others = members.filter((m) => m.id !== me?.id);
  const who = (id: string) => members.find((m) => m.id === id);

  return (
    <SafeAreaView style={s.screen} edges={['top', 'bottom']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, borderBottomWidth: 1, borderColor: C.line }}>
        <Pressable onPress={() => router.back()} hitSlop={10}><Ionicons name="chevron-back" size={28} color={C.muted} /></Pressable>
        <Avatars people={others} />
        <Text style={{ fontWeight: '700', fontSize: 16, flex: 1 }} numberOfLines={1}>{others.map((m) => m.name).join(', ')}</Text>
        <Pressable onPress={() => setMenu(!menu)} hitSlop={10}><Ionicons name="ellipsis-horizontal" size={24} color={C.muted} /></Pressable>
      </View>
      {menu && (
        <View style={{ position: 'absolute', right: 10, top: 100, backgroundColor: '#fff', borderRadius: 14, zIndex: 10, elevation: 8, shadowOpacity: 0.2, shadowRadius: 12 }}>
          {others.map((m) => <Text key={m.id} style={{ padding: 14 }} onPress={() => { setMenu(false); setSheet(m); }}>Ver perfil de {m.name}</Text>)}
          <Text style={{ padding: 14 }} onPress={leave}>Sair da conversa</Text>
          {others.map((m) => <Text key={`r${m.id}`} style={{ padding: 14, color: C.nope }} onPress={() => { setMenu(false); setReport(m); }}>Denunciar {m.name}</Text>)}
        </View>
      )}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FlatList
          ref={list}
          data={msgs}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 14, gap: 6, flexGrow: 1 }}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <Avatars people={others} size={64} />
              <Text style={{ textAlign: 'center' }}>Deu match entre as duplas! Que tal sugerir um programa a quatro?</Text>
              {['Bora num barzinho sexta?', 'Que tal um boliche no fim de semana?', 'Karaokê, alguém topa?'].map((t) => <Chip key={t} label={t} onPress={() => send(t)} />)}
            </View>
          }
          renderItem={({ item: m }) => {
            const mine = m.senderId === me?.id;
            const author = who(m.senderId);
            const time = new Date(m.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
            if (m.gifUrl) return (
              <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start' }}>
                {!mine && <Text style={[s.muted, { fontSize: 12, marginBottom: 2 }]}>{author?.name}</Text>}
                <Image source={{ uri: m.gifUrl }} style={{ width: 200, height: 160, borderRadius: 14 }} contentFit="cover" autoplay />
              </View>
            );
            return mine ? (
              <LinearGradient colors={GRAD} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ alignSelf: 'flex-end', maxWidth: '78%', paddingHorizontal: 13, paddingVertical: 9, borderRadius: 18, borderBottomRightRadius: 4 }}>
                <Text style={{ color: '#fff', fontSize: 16 }}>{m.body}</Text>
                <Text style={{ color: '#fff', opacity: 0.7, fontSize: 10, textAlign: 'right' }}>{time}</Text>
              </LinearGradient>
            ) : (
              <View style={{ alignSelf: 'flex-start', maxWidth: '78%' }}>
                <Text style={[s.muted, { fontSize: 12, marginBottom: 2, marginLeft: 6 }]}>{author?.name}</Text>
                <View style={{ backgroundColor: C.soft, paddingHorizontal: 13, paddingVertical: 9, borderRadius: 18, borderBottomLeftRadius: 4 }}>
                  <Text style={{ fontSize: 16 }}>{m.body}</Text>
                  <Text style={{ opacity: 0.5, fontSize: 10, textAlign: 'right' }}>{time}</Text>
                  {m.flagged && author && <BotherYou onReport={() => setReport(author)} />}
                </View>
              </View>
            );
          }}
        />
        {gifOpen && (
          <View style={{ borderTopWidth: 1, borderColor: C.line, padding: 8 }}>
            <View style={s.row}>
              <TextInput style={[s.input, { flex: 1, paddingVertical: 8 }]} placeholder="Buscar GIFs" placeholderTextColor={C.muted} value={gifQ} onChangeText={setGifQ} autoFocus />
              <Text style={s.link} onPress={() => setGifOpen(false)}>Fechar</Text>
            </View>
            <FlatList horizontal data={gifs} keyExtractor={(g) => g.id} style={{ marginTop: 6 }} contentContainerStyle={{ gap: 4 }}
              renderItem={({ item: g }) => (
                <Pressable onPress={() => { setGifOpen(false); send(undefined, g.url); }}>
                  <Image source={{ uri: g.preview }} style={{ width: 110, height: 90, borderRadius: 6 }} contentFit="cover" autoplay />
                </Pressable>
              )} />
          </View>
        )}
        <View style={{ flexDirection: 'row', gap: 8, padding: 10, borderTopWidth: 1, borderColor: C.line, alignItems: 'center' }}>
          {catalog?.features.gifs && <Pressable onPress={() => setGifOpen(!gifOpen)} style={{ borderWidth: 1.5, borderColor: C.line, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 3 }}><Text style={{ fontWeight: '800', fontSize: 12, color: C.muted }}>GIF</Text></Pressable>}
          <TextInput style={[s.input, { flex: 1, borderRadius: 99 }]} placeholder="Mensagem para o grupo" placeholderTextColor={C.muted} maxLength={2000} value={text} onChangeText={setText} onSubmitEditing={() => send()} returnKeyType="send" />
          <Pressable onPress={() => send()} disabled={!text.trim()} style={{ opacity: text.trim() ? 1 : 0.4 }}>
            <LinearGradient colors={GRAD} style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="send" size={20} color="#fff" />
            </LinearGradient>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
      {!!ays && <AreYouSureModal text={ays} onEdit={() => setAys(null)} onSend={() => { const t = ays; setAys(null); setText(''); send(t, undefined, true); }} />}
      {sheet && <ProfileModal profile={sheet} onClose={() => setSheet(null)} />}
      {report && <ReportModal user={report} onClose={() => setReport(null)} onDone={() => { setReport(null); router.back(); }} />}
    </SafeAreaView>
  );
}
