import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api, canUse, isOn, planFor, PLAN_NAME, type Mode, type Profile } from '@/lib/api';
import { BoostSheet, ModeBar, ModeSetup, type BoostUsage } from '@/components/Modes';
import { useCatalog } from '@/components/ProfileExtras';
import { useSession } from '@/lib/session';
import SwipeCard, { type SwipeAction, type SwipeCardHandle } from '@/components/SwipeCard';
import { Btn, ProfileModal, notifyMsg, upsell } from '@/components/ui';
import { shareMatchmaker } from '../matchmaker';
import { C, s } from '@/lib/theme';

export default function Discover() {
  const { setMatchPopup, me } = useSession();
  const catalog = useCatalog();
  const [deck, setDeck] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState<Profile | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [noteFor, setNoteFor] = useState<Profile | null>(null);
  const [note, setNote] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [mode, setMode] = useState<Mode>('for_you');
  const [setup, setSetup] = useState(false);
  const [boostSheet, setBoostSheet] = useState(false);
  const pendingNote = useRef<string | null>(null);
  const topRef = useRef<SwipeCardHandle>(null);
  const superLeft = usage?.superlikesLeft ?? 0;
  const refreshUsage = useCallback(() => api<Usage>('/swipes/usage').then(setUsage).catch(() => {}), []);
  // Contagem regressiva das curtidas (igual ao Tinder quando acabam as curtidas grátis).
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const stackUrl = `/discover?limit=20&mode=${mode}`;
  const load = useCallback(async () => {
    setLoading(true); setSetup(false); setDeck([]);
    try {
      const [list, u] = await Promise.all([api<Profile[]>(stackUrl), api<Usage>('/swipes/usage')]);
      setDeck(list);
      setUsage(u);
    } catch (e: any) {
      if (['music_setup', 'astro_setup', 'college_setup'].includes(e.code)) setSetup(true);
      else notifyMsg(e.message);
    }
    finally { setLoading(false); }
  }, [stackUrl]);
  const changeMode = (m: Mode) => { if (m === 'double_date') router.push('/double-date'); else setMode(m); };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carregamento inicial da pilha
  useEffect(() => { load(); }, [load]);

  const onSwipe = async (p: Profile, action: SwipeAction) => {
    setDeck((d) => d.filter((x) => x.id !== p.id));
    const n = pendingNote.current; pendingNote.current = null;
    try {
      const r = await api('/swipes', { body: { targetId: p.id, action, ...(n ? { note: n } : {}) } });
      if (r.matched) setMatchPopup({ matchId: r.matchId, user: r.user });
      else if (r.missedMatch) notifyMsg(`Você perdeu um match com ${p.name} 💔`);
      refreshUsage();
    } catch (e: any) {
      setDeck((d) => [p, ...d]);
      refreshUsage();
      if (!upsell(e)) notifyMsg(e.message);
    }
    if (deck.length <= 3)
      api<Profile[]>(stackUrl).then((more) => setDeck((d) => [...d, ...more.filter((m) => !d.some((x) => x.id === m.id) && m.id !== p.id)])).catch(() => {});
  };

  const rewind = async () => {
    try { const p = await api<Profile>('/swipes/rewind', { body: {} }); setDeck((d) => [p, ...d]); }
    catch (e: any) { if (!upsell(e)) notifyMsg(e.message); }
  };
  const superActive = !!usage?.superBoostUntil && new Date(usage.superBoostUntil).getTime() > now;
  const boostActive = superActive || (!!usage?.boostUntil && new Date(usage.boostUntil).getTime() > now);
  const superBoost = async () => {
    setBoostSheet(false);
    if (!usage?.superBoostCredits) return router.push('/premium?pack=superboost');
    try { await api('/superboost', { body: {} }); notifyMsg(`Super Boost ativado: muito mais gente vai te ver nas próximas ${catalog?.limits.superBoostHours ?? 3} horas 🚀`); refreshUsage(); }
    catch (e: any) { if (!upsell(e)) notifyMsg(e.message); }
  };
  const boost = async () => {
    setBoostSheet(false);
    if (boostActive) return notifyMsg('Seu Boost está ativo: você é um dos perfis mais vistos da região.');
    try { await api('/boost', { body: {} }); notifyMsg(`Boost ativado por ${catalog?.limits.boostMinutes ?? 30} minutos ⚡`); refreshUsage(); }
    catch (e: any) { if (!upsell(e)) notifyMsg(e.message); }
  };
  const openNote = () => {
    const np = planFor(catalog, 'messageBeforeMatch');
    if (!canUse(me, catalog, 'messageBeforeMatch')) { upsell({ code: `upgrade_${np}`, message: `Com o ${PLAN_NAME[np]} você manda uma mensagem junto com a curtida, antes do match.` }); return; }
    setNote(''); setNoteFor(deck[0]);
  };
  const sendNote = (a: SwipeAction) => { pendingNote.current = note.trim(); setNoteFor(null); topRef.current?.fling(a); };
  const outOfLikes = usage?.likesLeft === 0 && !!usage.likesResetAt;
  const left = outOfLikes ? Math.max(0, new Date(usage!.likesResetAt!).getTime() - now) : 0;
  const clock = `${String(Math.floor(left / 3600000)).padStart(2, '0')}:${String(Math.floor(left / 60000) % 60).padStart(2, '0')}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`;
  const boosts = (usage?.boostsMonthlyLeft ?? 0) + (usage?.boostCredits ?? 0);

  const visible = deck.slice(0, 2).reverse();

  return (
    <View style={[s.screen, { paddingHorizontal: 12 }]}>
      {!!me?.passport && canUse(me, catalog, 'passport') && <Text style={st.passport} onPress={() => router.push('/profile?tab=settings')}>✈️ Passaporte: {me.passport.city} · Alterar</Text>}
      {me?.incognito && <Text style={st.passport}>🕶️ Incógnito: só quem você curtir vê seu perfil</Text>}
      <ModeBar mode={mode} onChange={changeMode} />
      {superActive && <Text style={st.passport}>🚀 Super Boost ativo: seu perfil está em destaque</Text>}
      <View style={{ flex: 1, marginTop: 4 }}>
        {setup && <View style={[st.empty, { justifyContent: 'flex-start', padding: 0, zIndex: 6, backgroundColor: '#fff' }]}><ModeSetup mode={mode} onReady={load} /></View>}
        {loading && !deck.length && <View style={st.empty}><ActivityIndicator size="large" color={C.g2} /><Text style={s.muted}>Procurando pessoas perto de você…</Text></View>}
        {!loading && !setup && !deck.length && (
          <View style={st.empty}>
            <Text style={{ fontSize: 56 }}>🔭</Text>
            <Text style={s.h2}>{mode === 'for_you' ? 'Acabaram os perfis por aqui' : 'Ninguém por aqui ainda'}</Text>
            <Text style={[s.muted, { textAlign: 'center' }]}>{mode === 'for_you' ? 'Aumente a distância ou a faixa de idade no seu perfil para ver mais pessoas.' : mode === 'college' ? 'Ainda não tem mais gente da sua faculdade no Sintonia. Volte mais tarde!' : 'Volte mais tarde ou experimente o modo Para você.'}</Text>
            <Btn title="Ajustar preferências" variant="outline" onPress={() => router.push('/profile')} style={{ paddingHorizontal: 24 }} />
            <Text style={s.link} onPress={load}>Tentar de novo</Text>
          </View>
        )}
        {outOfLikes && !!deck.length && (
          <View style={[st.empty, { zIndex: 5, backgroundColor: '#fff' }]}>
            <Text style={{ fontSize: 56 }}>💗</Text>
            <Text style={s.h2}>Você curtiu todo mundo por agora</Text>
            <Text style={s.muted}>Novas curtidas em</Text>
            <Text style={{ fontSize: 30, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{clock}</Text>
            <Btn title={`Curtidas ilimitadas com o ${PLAN_NAME[planFor(catalog, 'unlimitedLikes')]}`} variant="gold" onPress={() => router.push(`/premium?plan=${planFor(catalog, 'unlimitedLikes')}`)} style={{ paddingHorizontal: 24 }} />
          </View>
        )}
        {visible.map((p) => {
          const top = p.id === deck[0].id;
          return <SwipeCard key={p.id} ref={top ? topRef : undefined} profile={p} top={top} onSwipe={(a) => onSwipe(p, a)} onInfo={() => setInfo(p)} />;
        })}
      </View>
      <View style={st.actions}>
        {isOn(catalog, 'rewind') && <Act icon="arrow-undo" color={C.gold} small onPress={rewind} />}
        <Act icon="close" color={C.nope} onPress={() => topRef.current?.fling('pass')} disabled={!deck.length} />
        {isOn(catalog, 'superlike') && <Act icon="star" color={C.super} small badge={superLeft} onPress={() => topRef.current?.fling('superlike')} disabled={!deck.length} />}
        <Act icon="heart" color={C.like} onPress={() => topRef.current?.fling('like')} disabled={!deck.length || outOfLikes} />
        {isOn(catalog, 'boost') && <Act icon="flash" color={boostActive ? '#fff' : C.boost} bg={boostActive ? C.boost : undefined} small badge={boosts} badgeColor={C.boost} onPress={() => (isOn(catalog, 'superBoost') ? setBoostSheet(true) : boost())} />}
        {isOn(catalog, 'messageBeforeMatch') && <Act icon="chatbubble-ellipses" color={C.fg} small onPress={openNote} disabled={!deck.length} />}
      </View>
      {!me?.discoverable && <Text style={st.banner}>Seu perfil está oculto. Ative em Perfil → Configurações.</Text>}
      <Modal visible={!!noteFor} transparent animationType="slide" onRequestClose={() => setNoteFor(null)}>
        <Pressable style={st.backdrop} onPress={() => setNoteFor(null)}>
          <Pressable style={st.sheet} onPress={() => {}}>
            <Text style={s.h2}>Mensagem para {noteFor?.name}</Text>
            <Text style={s.muted}>Ela chega junto com a sua curtida, antes do match.</Text>
            <TextInput style={[s.input, { minHeight: 90, marginTop: 10, textAlignVertical: 'top' }]} multiline maxLength={catalog?.limits.noteMaxChars ?? 140} autoFocus value={note} onChangeText={setNote} placeholder="Escreva algo que puxe assunto…" placeholderTextColor={C.muted} />
            <Text style={[s.muted, { textAlign: 'right' }]}>{note.length}/{catalog?.limits.noteMaxChars ?? 140}</Text>
            <Btn title="Curtir com mensagem" disabled={!note.trim()} onPress={() => sendNote('like')} />
            <Btn title="⭐ Super Like com mensagem" variant="outline" disabled={!note.trim() || superLeft === 0} onPress={() => sendNote('superlike')} />
          </Pressable>
        </Pressable>
      </Modal>
      {boostSheet && <BoostSheet usage={usage} onBoost={boost} onSuperBoost={superBoost} onClose={() => setBoostSheet(false)} />}
      {info && (
        <ProfileModal profile={info} onClose={() => setInfo(null)} onBlocked={() => setDeck((d) => d.filter((x) => x.id !== info.id))}>
          {isOn(catalog, 'matchmaker') && <Btn title="💘 Pedir opinião aos amigos" variant="outline" style={{ marginTop: 24 }}
            onPress={() => shareMatchmaker(info.id).catch((e) => notifyMsg(e.message))} />}
        </ProfileModal>
      )}
    </View>
  );
}

interface Usage extends BoostUsage {
  plan: string; likesLeft: number | null; likesResetAt: string | null; superlikesLeft: number;
}

// Nomes lidos pelo leitor de tela (VoiceOver/TalkBack).
const ACT_LABEL: Record<string, string> = { 'arrow-undo': 'Voltar perfil', close: 'Não curtir', star: 'Super Like', heart: 'Curtir', flash: 'Boost', 'chatbubble-ellipses': 'Curtir com mensagem' };

function Act({ icon, color, onPress, small, disabled, badge, bg, badgeColor = C.super }: { icon: any; color: string; onPress: () => void; small?: boolean; disabled?: boolean; badge?: number; bg?: string; badgeColor?: string }) {
  const size = small ? 46 : 62;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={ACT_LABEL[icon] ?? icon} onPress={onPress} disabled={disabled} style={({ pressed }) => [st.act, { width: size, height: size, borderRadius: size / 2, opacity: disabled ? 0.4 : 1, backgroundColor: bg ?? '#fff', transform: [{ scale: pressed ? 0.9 : 1 }] }]}>
      <Ionicons name={icon} size={small ? 22 : 30} color={color} />
      {!!badge && <View style={[st.badge, { backgroundColor: badgeColor }]}><Text style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>{badge}</Text></View>}
    </Pressable>
  );
}

const st = StyleSheet.create({
  empty: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
  actions: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10, paddingVertical: 14 },
  act: { backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', elevation: 4, shadowColor: '#28143c', shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  badge: { position: 'absolute', top: -3, right: -3, backgroundColor: C.super, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  passport: { backgroundColor: '#e8f4ff', color: '#0a5aa8', textAlign: 'center', padding: 7, borderRadius: 99, fontSize: 13, fontWeight: '600', marginTop: 4, overflow: 'hidden' },
  backdrop: { flex: 1, backgroundColor: 'rgba(20,10,30,.55)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 22, paddingBottom: 36 },
  banner: { backgroundColor: '#fff3c4', color: '#7a5200', padding: 8, borderRadius: 10, marginBottom: 8, fontSize: 13 },
});
