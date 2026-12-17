import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Modal, Platform, Pressable, ScrollView, Text, TextInput, View, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCatalog } from '../lib/useCatalog';
import { api, media, uploadPhoto, upgradePlanFor, GENDER_LABEL, GOALS, PLAN_NAME, goalLabel, type Gender, type Me, type Profile } from '../lib/api';
import { useSession } from '../lib/session';
import { C, GRAD, s } from '../lib/theme';
import { ProfileModeInfo } from './Modes';

export function Btn({ title, onPress, variant = 'primary', disabled, style }: {
  title: string; onPress: () => void; variant?: 'primary' | 'outline' | 'gold' | 'danger'; disabled?: boolean; style?: ViewStyle;
}) {
  const content = <Text style={[s.btnText, variant === 'outline' && { color: C.fg }, variant === 'gold' && { color: '#3d2a00' }]}>{title}</Text>;
  const base = [s.btn, { opacity: disabled ? 0.45 : 1 }, style];
  if (variant === 'primary' || variant === 'gold')
    return (
      <Pressable onPress={onPress} disabled={disabled}>
        <LinearGradient colors={variant === 'gold' ? ['#f7c948', '#f59f00'] : GRAD} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={base}>{content}</LinearGradient>
      </Pressable>
    );
  return <Pressable onPress={onPress} disabled={disabled} style={[...base, variant === 'outline' ? s.btnOutline : { backgroundColor: C.nope }]}>{content}</Pressable>;
}

export function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={[s.chip, on && s.chipOn]}>
      <Text style={[s.chipText, on && s.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, ...props }: { label: string } & React.ComponentProps<typeof TextInput>) {
  return (
    <View>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor={C.muted} style={[s.input, props.multiline && { minHeight: 90, textAlignVertical: 'top' }]} {...props} />
    </View>
  );
}

export const confirmAsync = (title: string, msg: string) =>
  Platform.OS === 'web'
    ? Promise.resolve(window.confirm(`${title}\n\n${msg}`))
    : new Promise<boolean>((res) =>
        Alert.alert(title, msg, [{ text: 'Cancelar', style: 'cancel', onPress: () => res(false) }, { text: 'Confirmar', style: 'destructive', onPress: () => res(true) }]),
      );

export const notifyMsg = (msg: string) => (Platform.OS === 'web' ? window.alert(msg) : Alert.alert('Sintonia', msg));

// ---------- Fotos ----------
export function PhotoGrid() {
  const { me, setMe } = useSession();
  const [busy, setBusy] = useState(false);
  if (!me) return null;
  const add = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [3, 4], quality: 0.8 });
    if (r.canceled) return;
    setBusy(true);
    try { setMe(await uploadPhoto(r.assets[0].uri, r.assets[0].mimeType ?? 'image/jpeg')); }
    catch (e: any) { notifyMsg(e.message); }
    finally { setBusy(false); }
  };
  const remove = async (id: string) => setMe(await api<Me>(`/me/photos/${id}`, { method: 'DELETE' }));
  const makeMain = async (id: string) =>
    setMe(await api<Me>('/me/photos/order', { method: 'PUT', body: { ids: [id, ...me.photos.filter((p) => p.id !== id).map((p) => p.id)] } }));

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginVertical: 12 }}>
      {Array.from({ length: 9 }).map((_, i) => {
        const p = me.photos[i];
        return (
          <Pressable key={p?.id ?? i} onPress={p ? (i ? () => makeMain(p.id) : undefined) : add} disabled={busy}
            style={{ width: '31%', aspectRatio: 3 / 4, borderRadius: 14, borderWidth: p ? 0 : 2, borderStyle: 'dashed', borderColor: '#d8d3e3', backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center', overflow: 'visible' }}>
            {p ? (
              <>
                <Image source={{ uri: media(p.url) }} style={{ width: '100%', height: '100%', borderRadius: 14 }} contentFit="cover" />
                {i === 0 && <Text style={{ position: 'absolute', top: 6, left: 6, backgroundColor: 'rgba(0,0,0,.55)', color: '#fff', fontSize: 10, fontWeight: '700', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 99 }}>Principal</Text>}
                <Pressable onPress={() => remove(p.id)} hitSlop={8} style={{ position: 'absolute', bottom: -6, right: -6, backgroundColor: '#fff', borderRadius: 14, width: 28, height: 28, alignItems: 'center', justifyContent: 'center', elevation: 3, shadowOpacity: 0.2, shadowRadius: 4 }}>
                  <Ionicons name="close" size={16} color={C.nope} />
                </Pressable>
              </>
            ) : busy && i === me.photos.length ? <ActivityIndicator color={C.g2} /> : <Ionicons name="add" size={28} color={C.g2} />}
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------- Formulário de perfil ----------
export const INTERESTS = ['Música ao vivo', 'Viagens', 'Café', 'Trilhas', 'Cinema', 'Cozinhar', 'Yoga', 'Futebol', 'Games', 'Vinho', 'Praia', 'Pets', 'Livros', 'Dança', 'Fotografia', 'Arte', 'Academia', 'Séries'];
export type Draft = Pick<Me, 'name' | 'bio' | 'job' | 'school' | 'city' | 'interests' | 'showMe' | 'gender' | 'relationshipGoal'>;
export const draftFrom = (m: Me): Draft => ({ name: m.name, bio: m.bio, job: m.job, school: m.school, city: m.city, interests: m.interests, showMe: m.showMe, gender: m.gender, relationshipGoal: m.relationshipGoal });

export function ProfileForm({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  const catalog = useCatalog();
  const toggle = <T,>(l: T[], v: T) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v]);
  const genders = Object.keys(GENDER_LABEL) as Gender[];
  return (
    <View>
      <Field label={`Sobre mim (${draft.bio.length}/500)`} value={draft.bio} maxLength={500} multiline placeholder="Conte algo que puxe assunto…" onChangeText={(bio) => onChange({ ...draft, bio })} />
      <Field label="Profissão" value={draft.job} maxLength={80} onChangeText={(job) => onChange({ ...draft, job })} />
      <Field label="Escola / faculdade" value={draft.school} maxLength={80} onChangeText={(school) => onChange({ ...draft, school })} />
      <Field label="Cidade" value={draft.city} maxLength={80} onChangeText={(city) => onChange({ ...draft, city })} />
      <Text style={s.label}>Eu sou</Text>
      <View style={s.chips}>{genders.map((g) => <Chip key={g} label={GENDER_LABEL[g]} on={draft.gender === g} onPress={() => onChange({ ...draft, gender: g })} />)}</View>
      <Text style={s.label}>O que você procura</Text>
      <View style={s.chips}>{GOALS.map((g) => <Chip key={g.id} label={`${g.emoji} ${g.label}`} on={draft.relationshipGoal === g.id} onPress={() => onChange({ ...draft, relationshipGoal: g.id })} />)}</View>
      <Text style={s.label}>Quero conhecer</Text>
      <View style={s.chips}>{genders.map((g) => <Chip key={g} label={GENDER_LABEL[g]} on={draft.showMe.includes(g)} onPress={() => { const n = toggle(draft.showMe, g); if (n.length) onChange({ ...draft, showMe: n }); }} />)}</View>
      <Text style={s.label}>Interesses ({draft.interests.length}/10)</Text>
      <View style={s.chips}>
        {[...new Set([...(catalog?.interests ?? INTERESTS), ...draft.interests])].map((i) => (
          <Chip key={i} label={i} on={draft.interests.includes(i)} onPress={() => { const n = toggle(draft.interests, i); if (n.length <= 10) onChange({ ...draft, interests: n }); }} />
        ))}
      </View>
    </View>
  );
}

export async function getLocation() {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') throw new Error('Permita o acesso à localização para ver pessoas perto de você.');
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  let city: string | undefined;
  try { city = (await Location.reverseGeocodeAsync(pos.coords))[0]?.city ?? undefined; } catch {}
  return { lat: pos.coords.latitude, lng: pos.coords.longitude, city };
}

// ---------- Perfil completo + denúncia ----------
const REASONS: [string, string][] = [
  ['fake', 'Perfil falso'], ['inappropriate_photos', 'Fotos impróprias'], ['harassment', 'Assédio ou ofensas'],
  ['spam', 'Spam ou propaganda'], ['scam', 'Golpe / pediu dinheiro'], ['underage', 'Parece ser menor de idade'], ['other', 'Outro motivo'],
];

export function ReportModal({ user, onClose, onDone }: { user: Pick<Profile, 'id' | 'name'>; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const run = async (fn: () => Promise<unknown>) => { try { await fn(); onDone(); } catch (e: any) { notifyMsg(e.message); } };
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(20,10,30,.55)', justifyContent: 'flex-end' }} onPress={onClose}>
        <Pressable style={{ backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 22 }}>
          <Text style={s.h2}>Denunciar {user.name}</Text>
          <Text style={s.muted}>Sua denúncia é anônima. {user.name} também será bloqueado(a).</Text>
          <View style={{ gap: 6, marginTop: 10 }}>
            {REASONS.map(([k, l]) => <Chip key={k} label={l} on={reason === k} onPress={() => setReason(k)} />)}
          </View>
          <TextInput style={[s.input, { marginTop: 10 }]} placeholder="Detalhes (opcional)" value={details} onChangeText={setDetails} maxLength={1000} />
          <Btn title="Enviar denúncia" disabled={!reason} onPress={() => run(() => api('/reports', { body: { userId: user.id, reason, details } }))} />
          <Btn title="Só bloquear" variant="outline" onPress={() => run(() => api('/blocks', { body: { userId: user.id } }))} />
          <Text style={s.link} onPress={onClose}>Cancelar</Text>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function ProfileModal({ profile, onClose, onBlocked, children }: { profile: Profile; onClose: () => void; onBlocked?: () => void; children?: ReactNode }) {
  const [reporting, setReporting] = useState(false);
  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <ScrollView style={s.screen}>
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
          {profile.photos.map((p) => <Image key={p.id} source={{ uri: media(p.url) }} style={{ width: 400, maxWidth: '100%', aspectRatio: 4 / 5 }} contentFit="cover" />)}
        </ScrollView>
        <Pressable onPress={onClose} style={{ position: 'absolute', top: 50, right: 16, backgroundColor: '#fff', borderRadius: 22, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="chevron-down" size={26} color={C.g2} />
        </Pressable>
        <View style={s.pad}>
          <View style={s.row}><Text style={[s.h1, { marginBottom: 0 }]}>{profile.name}, {profile.age}</Text>{profile.verified && <VerifiedBadge size={24} />}</View>
          <Text style={s.muted}>{GENDER_LABEL[profile.gender]}{profile.city ? ` · ${profile.city}` : ''}{profile.distanceKm != null ? ` · a ${profile.distanceKm} km` : ''}</Text>
          {!!goalLabel(profile.relationshipGoal) && <><Text style={s.h4}>Procurando</Text><Text>{goalLabel(profile.relationshipGoal)!.emoji} {goalLabel(profile.relationshipGoal)!.label}</Text></>}
          {!!profile.job && <Text style={{ marginTop: 8 }}>💼 {profile.job}</Text>}
          {!!profile.school && <Text style={{ marginTop: 4 }}>🎓 {profile.school}</Text>}
          <ProfileModeInfo p={profile} />
          {!!profile.bio && <Text style={{ marginTop: 12, fontSize: 16, lineHeight: 22 }}>{profile.bio}</Text>}
          {!!profile.interests.length && (<><Text style={s.h4}>Interesses</Text><View style={s.chips}>{profile.interests.map((i) => <Chip key={i} label={i} />)}</View></>)}
          {!!profile.note && <Text style={{ marginTop: 12, backgroundColor: C.soft, padding: 12, borderRadius: 14 }}>💬 “{profile.note}”</Text>}
          {(profile.prompts ?? []).map((p) => (
            <View key={p.q} style={{ backgroundColor: C.soft, borderRadius: 16, padding: 14, marginTop: 12 }}>
              <Text style={s.muted}>{p.q}</Text><Text style={{ fontSize: 20, fontWeight: '700', marginTop: 4 }}>{p.a}</Text>
            </View>
          ))}
          {(profile.heightCm || Object.keys(profile.lifestyle ?? {}).length > 0) && (
            <><Text style={s.h4}>Mais sobre mim</Text><View style={s.chips}>
              {!!profile.heightCm && <Chip label={`📏 ${profile.heightCm} cm`} />}
              {Object.values(profile.lifestyle ?? {}).map((v) => <Chip key={v} label={v} />)}
            </View></>
          )}
          {!!profile.anthem && (<><Text style={s.h4}>Meu hino</Text><View style={s.row}>
            {profile.anthem.image ? <Image source={{ uri: profile.anthem.image }} style={{ width: 48, height: 48, borderRadius: 8 }} /> : <Text style={{ fontSize: 28 }}>🎵</Text>}
            <View><Text style={{ fontWeight: '700' }}>{profile.anthem.title}</Text><Text style={s.muted}>{profile.anthem.artist}</Text></View>
          </View></>)}
          {children}
          <Btn title={`Denunciar ou bloquear ${profile.name}`} variant="outline" onPress={() => setReporting(true)} style={{ marginTop: 24 }} />
        </View>
      </ScrollView>
      {reporting && <ReportModal user={profile} onClose={() => setReporting(false)} onDone={() => { setReporting(false); onBlocked?.(); onClose(); }} />}
    </Modal>
  );
}

// Igual ao Tinder: quando o recurso é de outro plano, oferece o plano certo.
export function upsell(err: { code?: string; message: string }) {
  const plan = upgradePlanFor(err.code);
  if (!plan) return false;
  const pack = err.code === 'out_of_superlikes' ? 'superlike' : err.code === 'out_of_boosts' ? 'boost' : null;
  const go = () => router.push(pack ? `/premium?pack=${pack}` : `/premium?plan=${plan}`);
  if (Platform.OS === 'web') { if (window.confirm(`${err.message}\n\nVer o Sintonia ${PLAN_NAME[plan]}?`)) go(); }
  else Alert.alert(pack ? 'Ganhe mais destaque' : `Sintonia ${PLAN_NAME[plan]}`, err.message, [{ text: 'Agora não', style: 'cancel' }, { text: 'Ver opções', onPress: go }]);
  return true;
}

export const VerifiedBadge = ({ size = 20 }: { size?: number }) => <Ionicons name="checkmark-circle" size={size} color="#1d9bf0" accessibilityLabel="Perfil verificado" />;
