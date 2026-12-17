import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { api, media, ApiError, isOn, type Message, type Profile } from '@/lib/api';
import ShareDateModal from '@/components/ShareDate';
import { AreYouSureModal, BotherYou } from '@/components/Modes';
import { useSession } from '@/lib/session';
import { Chip, ProfileModal, ReportModal, VerifiedBadge, confirmAsync } from '@/components/ui';
import { useCatalog } from '@/components/ProfileExtras';
import { C, GRAD, s } from '@/lib/theme';

const ICEBREAKERS = ['Qual foi a melhor viagem da sua vida?', 'Pizza de domingo ou churrasco?', 'Que música você tá ouvindo sem parar?'];

export default function Chat() {
  const { id: matchId } = useLocalSearchParams<{ id: string }>();
  const { me, socket, refreshUnread } = useSession();
  const [user, setUser] = useState<Profile | null>(null);
  const [msgs, setMsgs] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [menu, setMenu] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [report, setReport] = useState(false);
  const [receipts, setReceipts] = useState(false);
  const [gifOpen, setGifOpen] = useState(false);
  const [ays, setAys] = useState<string | null>(null);
  const [gifQ, setGifQ] = useState('');
  const [gifs, setGifs] = useState<{ id: string; url: string; preview: string }[]>([]);
  const catalog = useCatalog();
  const list = useRef<FlatList>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    api(`/matches/${matchId}/messages`).then((d) => {
      setUser(d.user);
      setMsgs(d.messages);
      setReceipts(!!d.readReceipts);
      api(`/matches/${matchId}/read`, { body: {} }).then(refreshUnread).catch(() => {});
    }).catch(() => router.back());
  }, [matchId, refreshUnread]);

  useEffect(() => {
    if (!socket) return;
    const onMsg = (m: Message) => {
      if (m.matchId !== matchId) return;
      setMsgs((l) => (l.some((x) => x.id === m.id) ? l : [...l, m]));
      if (m.senderId !== me?.id) { socket.emit('message:read', { matchId }); setTyping(false); setTimeout(refreshUnread, 300); }
    };
    const onRead = (p: { matchId: string; at: string }) => p.matchId === matchId && setMsgs((l) => l.map((m) => (m.senderId === me?.id && !m.readAt ? { ...m, readAt: p.at } : m)));
    const onTyping = (p: { matchId: string; typing: boolean }) => p.matchId === matchId && setTyping(p.typing);
    const onRemoved = (p: { matchId: string }) => p.matchId === matchId && router.back();
    socket.on('message:new', onMsg); socket.on('message:read', onRead); socket.on('typing', onTyping); socket.on('match:removed', onRemoved);
    return () => { socket.off('message:new', onMsg); socket.off('message:read', onRead); socket.off('typing', onTyping); socket.off('match:removed', onRemoved); };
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
    socket?.emit('typing', { matchId, typing: false });
    // "Tem certeza?": mensagem ofensiva volta para a caixa até a pessoa decidir.
    const askAgain = () => { setText(body); setAys(body); };
    if (socket?.connected)
      socket.emit('message:send', { matchId, body, gifUrl, confirm }, (r: any) => {
        if (r.ok) setMsgs((l) => (l.some((x) => x.id === r.message.id) ? l : [...l, r.message]));
        else if (r.code === 'are_you_sure') askAgain();
      });
    else api<Message>(`/matches/${matchId}/messages`, { body: { body, gifUrl, confirm } }).then((m) => setMsgs((l) => [...l, m]))
      .catch((e) => { if (e instanceof ApiError && e.code === 'are_you_sure') askAgain(); });
  };

  const onType = (v: string) => {
    setText(v);
    socket?.emit('typing', { matchId, typing: true });
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => socket?.emit('typing', { matchId, typing: false }), 2000);
  };

  const unmatch = async () => {
    setMenu(false);
    if (!(await confirmAsync('Desfazer match', `A conversa com ${user?.name} será apagada para os dois.`))) return;
    await api(`/matches/${matchId}`, { method: 'DELETE' });
    router.back();
  };

  if (!user) return <SafeAreaView style={s.screen} />;
  const lastMine = [...msgs].reverse().find((m) => m.senderId === me?.id);

  return (
    <SafeAreaView style={s.screen} edges={['top', 'bottom']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, borderBottomWidth: 1, borderColor: C.line }}>
        <Pressable onPress={() => router.back()} hitSlop={10}><Ionicons name="chevron-back" size={28} color={C.muted} /></Pressable>
        <Pressable onPress={() => setSheet(true)} style={[s.row, { flex: 1 }]}>
          <Image source={{ uri: media(user.photos[0]?.url) }} style={{ width: 40, height: 40, borderRadius: 20 }} />
          <Text style={{ fontWeight: '700', fontSize: 17 }}>{user.name}</Text>{user.verified && <VerifiedBadge size={16} />}
        </Pressable>
        <Pressable onPress={() => setMenu(!menu)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Opções"><Ionicons name="ellipsis-horizontal" size={24} color={C.muted} /></Pressable>
      </View>
      {menu && (
        <View style={{ position: 'absolute', right: 10, top: 100, backgroundColor: '#fff', borderRadius: 14, zIndex: 10, elevation: 8, shadowOpacity: 0.2, shadowRadius: 12 }}>
          <Text style={{ padding: 14 }} onPress={() => { setMenu(false); setSheet(true); }}>Ver perfil</Text>
          {isOn(catalog, 'shareMyDate') && <Text style={{ padding: 14 }} onPress={() => { setMenu(false); setDateOpen(true); }}>📅 Share My Date</Text>}
          <Text style={{ padding: 14 }} onPress={unmatch}>Desfazer match</Text>
          <Text style={{ padding: 14, color: C.nope }} onPress={() => { setMenu(false); setReport(true); }}>Denunciar / bloquear</Text>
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
              <Image source={{ uri: media(user.photos[0]?.url) }} style={{ width: 110, height: 110, borderRadius: 55 }} />
              <Text>Vocês deram match! Que tal quebrar o gelo?</Text>
              {ICEBREAKERS.map((t) => <Chip key={t} label={t} onPress={() => send(t)} />)}
            </View>
          }
          renderItem={({ item: m }) => {
            const mine = m.senderId === me?.id;
            const time = new Date(m.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
            if (m.gifUrl) return (
              <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start' }}>
                <Image source={{ uri: m.gifUrl }} style={{ width: 200, height: 160, borderRadius: 14 }} contentFit="cover" autoplay />
                {mine && receipts && m.id === lastMine?.id && m.readAt && <Text style={[s.muted, { fontSize: 11, textAlign: 'right' }]}>Visto</Text>}
              </View>
            );
            return mine ? (
              <View style={{ alignSelf: 'flex-end', maxWidth: '78%' }}>
                <LinearGradient colors={GRAD} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingHorizontal: 13, paddingVertical: 9, borderRadius: 18, borderBottomRightRadius: 4 }}>
                  <Text style={{ color: '#fff', fontSize: 16 }}>{m.body}</Text>
                  <Text style={{ color: '#fff', opacity: 0.7, fontSize: 10, textAlign: 'right' }}>{time}</Text>
                </LinearGradient>
                {receipts && m.id === lastMine?.id && m.readAt && msgs[msgs.length - 1]?.id === m.id && <Text style={[s.muted, { fontSize: 11, textAlign: 'right' }]}>Visto</Text>}
              </View>
            ) : (
              <View style={{ alignSelf: 'flex-start', maxWidth: '78%', backgroundColor: C.soft, paddingHorizontal: 13, paddingVertical: 9, borderRadius: 18, borderBottomLeftRadius: 4 }}>
                <Text style={{ fontSize: 16 }}>{m.body}</Text>
                <Text style={{ opacity: 0.5, fontSize: 10, textAlign: 'right' }}>{time}</Text>
                {m.flagged && <BotherYou onReport={() => setReport(true)} />}
              </View>
            );
          }}
          ListFooterComponent={typing ? <Text style={[s.muted, { marginTop: 4 }]}>{user.name} está digitando…</Text> : undefined}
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
          <TextInput style={[s.input, { flex: 1, borderRadius: 99 }]} placeholder="Escreva uma mensagem" placeholderTextColor={C.muted} maxLength={2000} value={text} onChangeText={onType} onSubmitEditing={() => send()} returnKeyType="send" />
          <Pressable onPress={() => send()} disabled={!text.trim()} style={{ opacity: text.trim() ? 1 : 0.4 }}>
            <LinearGradient colors={GRAD} style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="send" size={20} color="#fff" />
            </LinearGradient>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
      {!!ays && <AreYouSureModal text={ays} onEdit={() => setAys(null)} onSend={() => { const t = ays; setAys(null); setText(''); send(t, undefined, true); }} />}
      {sheet && <ProfileModal profile={user} onClose={() => setSheet(false)} onBlocked={() => router.back()} />}
      {report && <ReportModal user={user} onClose={() => setReport(false)} onDone={() => router.back()} />}
      {dateOpen && <ShareDateModal matchId={matchId} other={user} onClose={() => setDateOpen(false)} />}
    </SafeAreaView>
  );
}
