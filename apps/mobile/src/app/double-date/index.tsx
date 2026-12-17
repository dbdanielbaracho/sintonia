// Double Date: forme dupla com um amigo, deslize outras duplas e converse em grupo quando der match.
import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, media, type DdCard, type DdMatch, type DdPair, type Profile } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Btn, ProfileModal, confirmAsync, notifyMsg } from '@/components/ui';
import { Avatars } from '@/components/Modes';
import { C, s } from '@/lib/theme';

interface Pairs { maxFriends: number; pairs: DdPair[]; invite: { code: string; url: string } | null }

function InviteBox({ invite, onCreate, onCancel }: { invite: Pairs['invite']; onCreate: () => void; onCancel: () => void }) {
  if (!invite) return <Btn title="Convidar um amigo" onPress={onCreate} />;
  return (
    <View style={{ marginTop: 8 }}>
      <Text style={s.muted}>Mande o convite para o amigo ou amiga. Quando aceitar, vocês viram uma dupla.</Text>
      <Text selectable style={[s.input, { marginTop: 8, fontSize: 13 }]}>{invite.url}</Text>
      <Btn title="Compartilhar convite" onPress={() => Share.share({ message: `Bora fazer um Double Date no Sintonia? Entra pelo meu convite: ${invite.url}` })} />
      <Text style={s.link} onPress={onCancel}>Cancelar convite</Text>
    </View>
  );
}

export default function DoubleDate() {
  const { socket } = useSession();
  const [data, setData] = useState<Pairs | null>(null);
  const [pairId, setPairId] = useState('');
  const [deck, setDeck] = useState<DdCard[]>([]);
  const [chats, setChats] = useState<DdMatch[]>([]);
  const [info, setInfo] = useState<Profile | null>(null);
  const [popup, setPopup] = useState<{ matchId: string; members: Profile[] } | null>(null);

  const loadPairs = useCallback(async () => {
    try {
      const d = await api<Pairs>('/dd/pairs');
      setData(d);
      setPairId((cur) => (d.pairs.some((p) => p.id === cur) ? cur : d.pairs[0]?.id ?? ''));
    } catch (e: any) { notifyMsg(e.message); }
    api<DdMatch[]>('/dd/matches').then(setChats).catch(() => {});
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carregamento inicial
  useEffect(() => { loadPairs(); }, [loadPairs]);
  useEffect(() => {
    if (!pairId) return;
    api<DdCard[]>(`/dd/discover?pairId=${pairId}`).then(setDeck).catch((e) => notifyMsg(e.message));
  }, [pairId]);
  useEffect(() => {
    if (!socket) return;
    const onPair = () => loadPairs();
    const onMatch = (p: { matchId: string; members: Profile[] }) => { setPopup(p); loadPairs(); };
    const onMsg = () => api<DdMatch[]>('/dd/matches').then(setChats).catch(() => {});
    socket.on('dd:pair', onPair); socket.on('dd:match', onMatch); socket.on('dd:message', onMsg);
    return () => { socket.off('dd:pair', onPair); socket.off('dd:match', onMatch); socket.off('dd:message', onMsg); };
  }, [socket, loadPairs]);

  const swipe = async (action: 'like' | 'pass') => {
    const card = deck[0];
    if (!card) return;
    setDeck((d) => d.slice(1));
    try {
      const r = await api('/dd/swipes', { body: { pairId, targetPairId: card.pairId, action } });
      if (r.matched) setPopup({ matchId: r.matchId, members: r.members });
    } catch (e: any) { setDeck((d) => [card, ...d]); notifyMsg(e.message); }
    if (deck.length <= 3) api<DdCard[]>(`/dd/discover?pairId=${pairId}`).then((more) => setDeck((d) => [...d, ...more.filter((m) => !d.some((x) => x.pairId === m.pairId) && m.pairId !== card.pairId)])).catch(() => {});
  };
  const invite = async () => { try { await api('/dd/invite', { body: {} }); loadPairs(); } catch (e: any) { notifyMsg(e.message); } };
  const cancelInvite = async () => { await api('/dd/invite', { method: 'DELETE' }).catch(() => {}); loadPairs(); };
  const leave = async (p: DdPair) => {
    if (!(await confirmAsync('Desfazer dupla', `Desfazer a dupla com ${p.friend.name}? As conversas em grupo dessa dupla serão encerradas.`))) return;
    await api(`/dd/pairs/${p.id}`, { method: 'DELETE' }).catch(() => {});
    loadPairs();
  };
  const card = deck[0];

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <View style={[s.row, { padding: 10 }]}>
        <Pressable onPress={() => router.back()} hitSlop={10}><Ionicons name="chevron-back" size={28} color={C.muted} /></Pressable>
        <Text style={[s.h2, { marginBottom: 0 }]}>👯 Double Date</Text>
      </View>
      {!data ? <Text style={[s.muted, s.pad]}>Carregando…</Text> : !data.pairs.length ? (
        <ScrollView contentContainerStyle={{ padding: 24, gap: 8, alignItems: 'stretch' }}>
          <Text style={{ fontSize: 56, textAlign: 'center' }}>👯</Text>
          <Text style={[s.h2, { textAlign: 'center' }]}>Encontros em dupla</Text>
          <Text style={[s.muted, { textAlign: 'center' }]}>Chame um amigo ou amiga, formem uma dupla e conheçam outras duplas. Quando uma pessoa de cada dupla curtir a outra, abre um chat em grupo com os quatro.</Text>
          <InviteBox invite={data.invite} onCreate={invite} onCancel={cancelInvite} />
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {data.pairs.map((p) => (
              <Pressable key={p.id} onPress={() => setPairId(p.id)} style={[s.chip, s.row, { gap: 6 }, p.id === pairId && s.chipOn]}>
                <Image source={{ uri: media(p.friend.photos[0]?.url) }} style={{ width: 26, height: 26, borderRadius: 13 }} />
                <Text style={[s.chipText, p.id === pairId && s.chipTextOn]}>Você + {p.friend.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          {card ? (
            <View style={{ marginTop: 12, borderRadius: 20, overflow: 'hidden', backgroundColor: '#000' }}>
              {card.likedYou && <Text style={{ position: 'absolute', zIndex: 2, top: 10, alignSelf: 'center', backgroundColor: C.super, color: '#fff', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 99, overflow: 'hidden', fontWeight: '700' }}>👯 Essa dupla curtiu vocês</Text>}
              <View style={{ flexDirection: 'row', height: 360, gap: 2 }}>
                {card.members.map((p) => (
                  <Pressable key={p.id} style={{ flex: 1 }} onPress={() => setInfo(p)}>
                    <Image source={{ uri: media(p.photos[0]?.url) }} style={{ flex: 1 }} contentFit="cover" />
                    <Text style={{ position: 'absolute', bottom: 10, left: 10, color: '#fff', fontWeight: '800', fontSize: 17, textShadowColor: '#000', textShadowRadius: 6 }}>{p.name}, {p.age}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={{ backgroundColor: '#fff', textAlign: 'center', padding: 8, color: C.muted, fontSize: 12 }}>Toque em cada pessoa para ver o perfil</Text>
            </View>
          ) : (
            <View style={{ alignItems: 'center', padding: 30, gap: 6 }}>
              <Text style={{ fontSize: 48 }}>🔭</Text>
              <Text style={s.h2}>Acabaram as duplas por aqui</Text>
              <Text style={[s.muted, { textAlign: 'center' }]}>Chame mais amigos para o Sintonia ou volte mais tarde.</Text>
            </View>
          )}
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 24, marginVertical: 14 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Não curtir dupla" disabled={!card} onPress={() => swipe('pass')} style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', elevation: 4, shadowOpacity: 0.15, shadowRadius: 8, opacity: card ? 1 : 0.4 }}><Ionicons name="close" size={30} color={C.nope} /></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Curtir dupla" disabled={!card} onPress={() => swipe('like')} style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', elevation: 4, shadowOpacity: 0.15, shadowRadius: 8, opacity: card ? 1 : 0.4 }}><Ionicons name="heart" size={30} color={C.like} /></Pressable>
          </View>

          {!!chats.length && <Text style={s.h4}>Conversas em grupo</Text>}
          {chats.map((c) => (
            <Pressable key={c.matchId} onPress={() => router.push(`/double-date/chat/${c.matchId}`)} style={[s.row, { paddingVertical: 10, borderBottomWidth: 1, borderColor: C.line }]}>
              <Avatars people={c.members} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700' }} numberOfLines={1}>{c.members.map((m) => m.name).join(', ')}</Text>
                <Text style={[s.muted, c.unread > 0 && { color: C.fg, fontWeight: '700' }]} numberOfLines={1}>{c.lastMessage ? `${c.lastMessage.mine ? 'Você: ' : ''}${c.lastMessage.body}` : 'Novo match! Mandem a primeira mensagem.'}</Text>
              </View>
              {c.unread > 0 && <Text style={{ backgroundColor: C.g2, color: '#fff', borderRadius: 10, paddingHorizontal: 7, overflow: 'hidden', fontWeight: '700' }}>{c.unread}</Text>}
            </Pressable>
          ))}

          <Text style={s.h4}>Minhas duplas ({data.pairs.length}/{data.maxFriends})</Text>
          {data.pairs.map((p) => (
            <View key={p.id} style={[s.row, { justifyContent: 'space-between', paddingVertical: 6 }]}>
              <Text>Você + {p.friend.name}</Text>
              <Text style={{ color: C.nope, fontWeight: '600' }} onPress={() => leave(p)}>Desfazer dupla</Text>
            </View>
          ))}
          {data.pairs.length < data.maxFriends && <InviteBox invite={data.invite} onCreate={invite} onCancel={cancelInvite} />}
        </ScrollView>
      )}
      {info && <ProfileModal profile={info} onClose={() => setInfo(null)} />}
      <Modal visible={!!popup} transparent animationType="fade" onRequestClose={() => setPopup(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(20,10,30,.7)', justifyContent: 'center', padding: 24 }}>
          <View style={{ backgroundColor: '#fff', borderRadius: 22, padding: 22, alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 44 }}>👯‍♀️🎉</Text>
            <Text style={s.h2}>Deu match no Double Date!</Text>
            {popup && <Avatars people={popup.members} size={64} />}
            <Text style={[s.muted, { textAlign: 'center' }]}>{popup?.members.map((m) => m.name).join(', ')} e você estão num chat em grupo.</Text>
            <View style={{ alignSelf: 'stretch' }}>
              <Btn title="Ir para o chat" onPress={() => { const id = popup!.matchId; setPopup(null); router.push(`/double-date/chat/${id}`); }} />
            </View>
            <Text style={s.link} onPress={() => setPopup(null)}>Continuar deslizando</Text>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
