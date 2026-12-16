// Partes do perfil do Tinder no app: perguntas, "Mais sobre mim", altura, hino, Passaporte,
// verificação por selfie e bloqueio de contatos da agenda.
import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Contact, ContactField, requestPermissionsAsync } from 'expo-contacts';
import * as Crypto from 'expo-crypto';
import { api, canUse, isOn, planFor, PLAN_NAME, type Anthem, type Me } from '../lib/api';
import { useCatalog } from '../lib/useCatalog';
import { useSession } from '../lib/session';
import { Btn, notifyMsg, upsell } from './ui';
import { C, s } from '../lib/theme';

export interface Extras { prompts: { q: string; a: string }[]; lifestyle: Record<string, string>; heightCm: number | null; anthem: Anthem | null }
export const extrasFrom = (me: Me): Extras => ({ prompts: me.prompts ?? [], lifestyle: me.lifestyle ?? {}, heightCm: me.heightCm, anthem: me.anthem });

export { useCatalog };

function Picker({ title, options, onPick, onClose }: { title: string; options: string[]; onPick: (v: string) => void; onClose: () => void }) {
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(20,10,30,.55)', justifyContent: 'flex-end' }} onPress={onClose}>
        <Pressable style={{ backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, maxHeight: '70%' }} onPress={() => {}}>
          <Text style={s.h2}>{title}</Text>
          <ScrollView>
            {options.map((o) => (
              <Pressable key={o} onPress={() => onPick(o)} style={{ paddingVertical: 14, borderBottomWidth: 1, borderColor: C.line }}>
                <Text style={{ fontSize: 16 }}>{o}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function ExtrasEditor({ value, onChange }: { value: Extras; onChange: (v: Extras) => void }) {
  const catalog = useCatalog();
  const [pick, setPick] = useState<{ title: string; options: string[]; apply: (v: string) => void } | null>(null);
  const [q, setQ] = useState('');
  const [songs, setSongs] = useState<Anthem[]>([]);
  const [manual, setManual] = useState({ title: '', artist: '' });

  useEffect(() => {
    if (!catalog?.features.songs || q.trim().length < 2) return;
    const t = setTimeout(() => api<Anthem[]>(`/music?q=${encodeURIComponent(q)}`).then(setSongs).catch(() => {}), 350);
    return () => clearTimeout(t);
  }, [q, catalog?.features.songs]);

  if (!catalog) return null;
  const { prompts, lifestyle } = value;
  const choosePrompt = (i: number) => setPick({
    title: 'Escolha uma pergunta',
    options: catalog.prompts.filter((x) => !prompts.some((p, j) => p.q === x && j !== i)),
    apply: (qq) => { const next = [...prompts]; next[i] = { q: qq, a: prompts[i]?.a ?? '' }; onChange({ ...value, prompts: next }); },
  });

  return (
    <View>
      <Text style={s.label}>Perguntas <Text style={s.muted}>(até 3)</Text></Text>
      {prompts.map((p, i) => (
        <View key={i} style={{ borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 10, marginBottom: 8, gap: 6 }}>
          <Text style={{ color: C.g1, fontWeight: '600' }} onPress={() => choosePrompt(i)}>{p.q} ▾</Text>
          <TextInput style={s.input} multiline maxLength={150} placeholder="Sua resposta" placeholderTextColor={C.muted} value={p.a}
            onChangeText={(a) => onChange({ ...value, prompts: prompts.map((x, j) => (j === i ? { ...x, a } : x)) })} />
          <Text style={{ color: C.nope }} onPress={() => onChange({ ...value, prompts: prompts.filter((_, j) => j !== i) })}>Remover</Text>
        </View>
      ))}
      {prompts.length < 3 && (
        <Pressable onPress={() => choosePrompt(prompts.length)} style={{ borderWidth: 2, borderStyle: 'dashed', borderColor: C.line, borderRadius: 14, padding: 14 }}>
          <Text style={[s.muted, { textAlign: 'center', fontWeight: '600' }]}>+ Escolher uma pergunta</Text>
        </Pressable>
      )}

      <Text style={s.label}>Mais sobre mim</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Pressable style={chip(!!value.heightCm)} onPress={() => setPick({
          title: 'Altura', options: ['Remover', ...Array.from({ length: 81 }, (_, i) => `${140 + i} cm`)],
          apply: (v) => onChange({ ...value, heightCm: v === 'Remover' ? null : parseInt(v, 10) }),
        })}><Text>📏 {value.heightCm ? `${value.heightCm} cm` : 'Altura'}</Text></Pressable>
        {Object.entries(catalog.lifestyle).map(([k, def]) => (
          <Pressable key={k} style={chip(!!lifestyle[k])} onPress={() => setPick({
            title: def.label, options: ['Remover', ...def.options],
            apply: (v) => { const next = { ...lifestyle }; if (v === 'Remover') delete next[k]; else next[k] = v; onChange({ ...value, lifestyle: next }); },
          })}><Text>{lifestyle[k] ?? def.label}</Text></Pressable>
        ))}
      </View>

      <Text style={s.label}>Meu hino</Text>
      {value.anthem ? (
        <View style={[s.row, { padding: 8, borderWidth: 1, borderColor: C.line, borderRadius: 12 }]}>
          {value.anthem.image ? <Image source={{ uri: value.anthem.image }} style={{ width: 44, height: 44, borderRadius: 8 }} /> : <Text style={{ fontSize: 26 }}>🎵</Text>}
          <View style={{ flex: 1 }}><Text style={{ fontWeight: '700' }}>{value.anthem.title}</Text><Text style={s.muted}>{value.anthem.artist}</Text></View>
          <Text style={{ color: C.nope }} onPress={() => onChange({ ...value, anthem: null })}>Remover</Text>
        </View>
      ) : catalog.features.songs ? (
        <>
          <TextInput style={s.input} placeholder="Buscar música" placeholderTextColor={C.muted} value={q} onChangeText={setQ} />
          {q.trim().length >= 2 && songs.map((r) => (
            <Pressable key={r.spotifyId ?? r.appleId ?? r.title} style={[s.row, { paddingVertical: 8 }]} onPress={() => { onChange({ ...value, anthem: r }); setQ(''); setSongs([]); }}>
              {r.image ? <Image source={{ uri: r.image }} style={{ width: 40, height: 40, borderRadius: 6 }} /> : <Text>🎵</Text>}
              <View><Text style={{ fontWeight: '600' }}>{r.title}</Text><Text style={s.muted}>{r.artist}</Text></View>
            </Pressable>
          ))}
        </>
      ) : (
        <View style={{ gap: 6 }}>
          <TextInput style={s.input} placeholder="Música" placeholderTextColor={C.muted} value={manual.title} onChangeText={(t) => setManual({ ...manual, title: t })} />
          <TextInput style={s.input} placeholder="Artista" placeholderTextColor={C.muted} value={manual.artist} onChangeText={(t) => setManual({ ...manual, artist: t })} />
          <Btn title="Definir hino" variant="outline" disabled={!manual.title.trim()} onPress={() => onChange({ ...value, anthem: { title: manual.title.trim(), artist: manual.artist.trim() } })} />
        </View>
      )}
      {pick && <Picker title={pick.title} options={pick.options} onClose={() => setPick(null)} onPick={(v) => { pick.apply(v); setPick(null); }} />}
    </View>
  );
}
const chip = (on: boolean) => ({ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99, borderWidth: 1.5, borderColor: on ? C.g2 : C.line, backgroundColor: on ? '#fdeefa' : '#fff' });

// ---------- Passaporte (Plus) ----------
export function PassportPicker() {
  const { me, setMe } = useSession();
  const catalog = useCatalog();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<{ city: string; lat: number; lng: number }[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) return;
    const t = setTimeout(() => api(`/places?q=${encodeURIComponent(q)}`).then(setResults).catch(() => {}), 350);
    return () => clearTimeout(t);
  }, [q]);
  if (!me || !isOn(catalog, 'passport')) return null;
  const choose = async (c: { city: string; lat: number; lng: number }) => {
    try { setMe(await api<Me>('/me/passport', { method: 'PUT', body: c })); setQ(''); setResults([]); notifyMsg(`✈️ Agora você está em ${c.city}`); }
    catch (e: any) { if (!upsell(e)) notifyMsg(e.message); }
  };
  return (
    <View style={{ gap: 6 }}>
      <Pressable style={chip(!me.passport)} onPress={async () => setMe(await api<Me>('/me/passport', { method: 'DELETE' }))}>
        <Text>📍 Minha localização atual{me.city ? ` · ${me.city}` : ''}</Text>
      </Pressable>
      {me.passport && <View style={chip(true)}><Text>✈️ {me.passport.city}</Text></View>}
      <TextInput style={s.input} placeholderTextColor={C.muted} value={q}
        placeholder={canUse(me, catalog, 'passport') ? '✈️ Passaporte: buscar outra cidade' : `✈️ Passaporte (${PLAN_NAME[planFor(catalog, 'passport')]}): buscar outra cidade`}
        onFocus={() => { if (!canUse(me, catalog, 'passport')) upsell({ code: `upgrade_${planFor(catalog, 'passport')}`, message: 'Com o Passaporte você conversa com gente de qualquer cidade antes de viajar.' }); }}
        onChangeText={setQ} />
      {q.trim().length >= 2 && results.map((c) => <Text key={`${c.lat},${c.lng}`} style={{ paddingVertical: 10, fontSize: 15 }} onPress={() => choose(c)}>{c.city}</Text>)}
    </View>
  );
}

// ---------- Verificação por selfie (selo azul) ----------
export function VerifyButton() {
  const { me, setMe } = useSession();
  const catalog = useCatalog();
  const [v, setV] = useState<{ id: string; pose: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!me || me.verified || !isOn(catalog, 'verification')) return null;
  if (me.verificationPending) return <Text style={[s.muted, { marginTop: 4 }]}>🛡️ Verificação em análise</Text>;
  const start = async () => {
    try { setV(await api('/me/verification/start', { body: {} })); } catch (e: any) { notifyMsg(e.message); }
  };
  const shoot = async () => {
    if (!v) return;
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return notifyMsg('Permita o acesso à câmera para tirar a selfie.');
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], cameraType: ImagePicker.CameraType.front, quality: 0.8 });
    if (r.canceled) return;
    setBusy(true);
    try {
      const form = new FormData();
      if (Platform.OS === 'web') form.append('selfie', await (await fetch(r.assets[0].uri)).blob(), 'selfie.jpg');
      else form.append('selfie', { uri: r.assets[0].uri, name: 'selfie.jpg', type: r.assets[0].mimeType ?? 'image/jpeg' } as any);
      setMe(await api<Me>(`/me/verification/${v.id}/selfie`, { form }));
      setV(null);
    } catch (e: any) { notifyMsg(e.message); } finally { setBusy(false); }
  };
  return (
    <>
      <Text style={{ color: C.g1, fontWeight: '600', marginTop: 4 }} onPress={start}>🛡️ Verificar meu perfil</Text>
      <Modal visible={!!v} transparent animationType="slide" onRequestClose={() => setV(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(20,10,30,.55)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 22, paddingBottom: 36, alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 48 }}>🛡️</Text>
            <Text style={s.h2}>Verifique seu perfil</Text>
            <Text style={[s.muted, { textAlign: 'center' }]}>Tire uma selfie fazendo a pose abaixo. Vamos comparar com suas fotos e, se for você, seu perfil ganha o selo azul. A selfie não aparece no seu perfil.</Text>
            <Text style={{ fontSize: 18, fontWeight: '700', backgroundColor: C.soft, padding: 12, borderRadius: 14, overflow: 'hidden' }}>{v?.pose}</Text>
            <Btn title={busy ? 'Enviando…' : 'Tirar selfie'} disabled={busy} onPress={shoot} style={{ alignSelf: 'stretch' }} />
            <Text style={s.link} onPress={() => setV(null)}>Agora não</Text>
          </View>
        </View>
      </Modal>
    </>
  );
}

// ---------- Bloquear contatos (só o hash do número sai do celular) ----------
const toE164 = (raw: string) => {
  const d = raw.replace(/[^\d+]/g, '');
  if (d.startsWith('+')) return d;
  const n = d.replace(/^0+/, '');
  if (n.length === 10 || n.length === 11) return `+55${n}`; // número brasileiro sem DDI
  if (n.startsWith('55') && (n.length === 12 || n.length === 13)) return `+${n}`;
  return null;
};

export function BlockContacts() {
  const catalog = useCatalog();
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/me/blocked-contacts').then((r) => setCount(r.count)).catch(() => {}); }, []);
  if (!isOn(catalog, 'contactsBlock')) return null;
  if (Platform.OS === 'web') return <Text style={s.muted}>📵 Bloquear contatos: disponível no app para celular.</Text>;
  const sync = async () => {
    const perm = await requestPermissionsAsync();
    if (!perm.granted) return notifyMsg('Permita o acesso aos contatos para escolher quem bloquear.');
    setBusy(true);
    try {
      const list = await Contact.getAllDetails([ContactField.PHONES]);
      const nums = new Set<string>();
      for (const c of list) for (const p of c.phones ?? []) { const e = p.number && toE164(p.number); if (e) nums.add(e); }
      const hashes = await Promise.all([...nums].slice(0, 5000).map((n) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, n)));
      const r = await api('/me/blocked-contacts', { method: 'PUT', body: { hashes } });
      setCount(r.count);
      notifyMsg(`${r.count} contatos bloqueados. Vocês não vão aparecer um para o outro.`);
    } catch (e: any) { notifyMsg(e.message); } finally { setBusy(false); }
  };
  const clear = async () => { const r = await api('/me/blocked-contacts', { method: 'PUT', body: { hashes: [] } }); setCount(r.count); };
  return (
    <View>
      <Text style={s.muted}>Esconda seu perfil de quem está na sua agenda. Os números não são guardados — só um código irreversível.</Text>
      <Btn title={busy ? 'Lendo contatos…' : count ? `Atualizar (${count} bloqueados)` : 'Bloquear contatos da agenda'} variant="outline" disabled={busy} onPress={sync} />
      {!!count && <Text style={s.link} onPress={clear}>Desbloquear todos</Text>}
    </View>
  );
}
