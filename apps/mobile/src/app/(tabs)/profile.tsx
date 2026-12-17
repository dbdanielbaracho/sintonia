import { useEffect, useState } from 'react';
import NotificationSettings from '@/components/Notifications';
import { Linking, Modal, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { api, media, PLAN_COLOR, PLAN_NAME, WEB_URL, type Me, type Profile } from '@/lib/api';
import { LinearGradient } from 'expo-linear-gradient';
import EmailVerify from '@/components/EmailVerify';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlockContacts, ExtrasEditor, PassportPicker, VerifyButton, extrasFrom, type Extras } from '@/components/ProfileExtras';
import { useSession } from '@/lib/session';
import { useCatalog } from '@/lib/useCatalog';
import { isOn } from '@/lib/api';
import { SongsEditor } from '@/components/Modes';
import { Btn, PhotoGrid, ProfileForm, ProfileModal, VerifiedBadge, confirmAsync, draftFrom, getLocation, notifyMsg, upsell, type Draft } from '@/components/ui';
import { C, s } from '@/lib/theme';

function Stepper({ label, value, min, max, step = 1, onChange, suffix = '' }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; suffix?: string }) {
  const btn = (d: number) => (
    <Pressable onPress={() => onChange(Math.min(max, Math.max(min, value + d)))} style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: 20, color: C.g2 }}>{d > 0 ? '+' : '−'}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 }}>
      <Text style={{ fontSize: 15 }}>{label}</Text>
      <View style={s.row}>{btn(-step)}<Text style={{ fontWeight: '700', minWidth: 64, textAlign: 'center' }}>{value}{suffix}</Text>{btn(step)}</View>
    </View>
  );
}

export default function ProfileTab() {
  const { me, setMe, logout } = useSession();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<'edit' | 'settings'>(params.tab === 'settings' ? 'settings' : 'edit');
  const [draft, setDraft] = useState<Draft>(draftFrom(me!));
  const [extras, setExtras] = useState<Extras>(extrasFrom(me!));
  const [prefs, setPrefs] = useState({ minAge: me!.minAge, maxAge: me!.maxAge, maxDistanceKm: me!.maxDistanceKm, discoverable: me!.discoverable });
  const [preview, setPreview] = useState(false);
  const [blocked, setBlocked] = useState<Profile[]>([]);
  const [pwd, setPwd] = useState('');
  const [emailEdit, setEmailEdit] = useState(false);
  const [collegeEdit, setCollegeEdit] = useState(false);
  const [instagram, setInstagram] = useState(me?.instagram ?? '');
  const [songs, setSongs] = useState(me?.songs ?? []);
  const catalog = useCatalog();

  useEffect(() => { if (tab === 'settings') api<Profile[]>('/blocks').then(setBlocked).catch(() => {}); }, [tab]);
  if (!me) return null;

  const save = async (body: object) => {
    try { setMe(await api<Me>('/me', { method: 'PATCH', body })); notifyMsg('Salvo ✓'); } catch (e: any) { if (!upsell(e)) notifyMsg(e.message); }
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad}>
      <View style={[s.row, { gap: 16, marginBottom: 16 }]}>
        <Image source={{ uri: media(me.photos[0]?.url) }} style={{ width: 84, height: 84, borderRadius: 42 }} />
        <View style={{ flex: 1 }}>
          <View style={s.row}><Text style={[s.h2, { marginBottom: 0 }]}>{me.name}, {me.age}</Text>{me.verified && <VerifiedBadge />}</View>
          <VerifyButton />
          <Text style={[s.link, { textAlign: 'left', paddingHorizontal: 0 }]} onPress={() => setPreview(true)}>Ver como os outros me veem</Text>
        </View>
      </View>
      <Pressable onPress={() => router.push('/premium')}>
        <LinearGradient colors={PLAN_COLOR[me.plan]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 16, padding: 14, marginBottom: 12 }}>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 16 }}>{me.plan === 'free' ? 'Sintonia Grátis' : `Sintonia ${PLAN_NAME[me.plan]}`}</Text>
          <Text style={{ color: '#fff' }}>{me.plan === 'free' ? 'Veja quem curtiu você e muito mais →' : me.planUntil ? `Ativo até ${new Date(me.planUntil).toLocaleDateString('pt-BR')}` : 'Ativo'}</Text>
          <Text style={{ color: '#fff', opacity: 0.85, fontSize: 12 }}>⭐ {me.superlikeCredits} Super Likes extras · ⚡ {me.boostCredits} Boosts</Text>
        </LinearGradient>
      </Pressable>
      <View style={{ flexDirection: 'row', backgroundColor: C.soft, borderRadius: 12, padding: 4 }}>
        {(['edit', 'settings'] as const).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} style={{ flex: 1, padding: 9, borderRadius: 9, backgroundColor: tab === t ? '#fff' : 'transparent' }}>
            <Text style={{ textAlign: 'center', fontWeight: '600', color: tab === t ? C.fg : C.muted }}>{t === 'edit' ? 'Editar perfil' : 'Configurações'}</Text>
          </Pressable>
        ))}
      </View>

      {tab === 'edit' ? (
        <>
          <PhotoGrid />
          <ProfileForm draft={draft} onChange={setDraft} />
          <ExtrasEditor value={extras} onChange={setExtras} />
          {isOn(catalog, 'musicMode') && <SongsEditor value={songs} onChange={setSongs} max={catalog?.limits.musicSongsMax ?? 20} />}
          {isOn(catalog, 'instagram') && <>
            <Text style={s.label}>Instagram <Text style={s.muted}>(só quem deu match vê)</Text></Text>
            <TextInput style={s.input} placeholder="@seuinstagram" placeholderTextColor={C.muted} autoCapitalize="none" autoCorrect={false} maxLength={60} value={instagram} onChangeText={setInstagram} />
          </>}
          <Btn title="Salvar perfil" onPress={() => save({
            ...draft, ...extras, prompts: extras.prompts.filter((p) => p.a.trim()),
            ...(isOn(catalog, 'instagram') ? { instagram: instagram.trim() || null } : {}),
            ...(isOn(catalog, 'musicMode') ? { songs } : {}),
          })} />
        </>
      ) : (
        <>
          <Text style={s.h4}>Descoberta</Text>
          <PassportPicker />
          <Stepper label="Distância máxima" value={prefs.maxDistanceKm} min={1} max={300} step={5} suffix=" km" onChange={(v) => setPrefs({ ...prefs, maxDistanceKm: v })} />
          <Stepper label="Idade mínima" value={prefs.minAge} min={18} max={prefs.maxAge} onChange={(v) => setPrefs({ ...prefs, minAge: v })} />
          <Stepper label="Idade máxima" value={prefs.maxAge} min={prefs.minAge} max={99} onChange={(v) => setPrefs({ ...prefs, maxAge: v })} />
          <View style={[s.row, { justifyContent: 'space-between', paddingVertical: 8 }]}>
            <Text style={{ fontSize: 15 }}>Aparecer na descoberta</Text>
            <Switch value={prefs.discoverable} trackColor={{ true: C.g2 }} onValueChange={(v) => setPrefs({ ...prefs, discoverable: v })} />
          </View>
          <Btn title="Salvar preferências" onPress={() => save(prefs)} />
          <Btn title={`Atualizar localização${me.city ? ` (${me.city})` : ''}`} variant="outline" onPress={async () => {
            try { setMe(await api<Me>('/me/location', { method: 'PUT', body: await getLocation() })); notifyMsg('Localização atualizada ✓'); } catch (e: any) { notifyMsg(e.message); }
          }} />

          <Text style={s.h4}>Notificações</Text>
          <NotificationSettings me={me} setMe={setMe} />

          {(isOn(catalog, 'doubleDate') || isOn(catalog, 'astrologyMode') || isOn(catalog, 'collegeMode') || isOn(catalog, 'matchmaker')) && <Text style={s.h4}>Modos</Text>}
          {isOn(catalog, 'doubleDate') && <Btn title="👯 Double Date: minhas duplas" variant="outline" onPress={() => router.push('/double-date')} />}
          {isOn(catalog, 'matchmaker') && <Btn title="💘 Matchmaker: amigos recomendam" variant="outline" onPress={() => router.push('/matchmaker')} />}
          {isOn(catalog, 'astrologyMode') && (
            <View style={[s.row, { justifyContent: 'space-between', paddingVertical: 8 }]}>
              <View style={{ flex: 1 }}><Text style={{ fontSize: 15 }}>✨ Modo Astrologia</Text><Text style={[s.muted, { fontSize: 12 }]}>Mostra seu signo{me.mySign ? ` (${me.mySign.emoji} ${me.mySign.label})` : ''} e a compatibilidade</Text></View>
              <Switch value={me.astroOn} trackColor={{ true: C.g2 }} onValueChange={(v) => save({ astroOn: v })} />
            </View>
          )}
          {isOn(catalog, 'collegeMode') && (me.college ? (
            <View style={[s.row, { justifyContent: 'space-between', paddingVertical: 8 }]}>
              <Text style={{ flex: 1 }}>🎓 Modo Universitário: {me.college}</Text>
              <Text style={{ color: C.nope, fontWeight: '600' }} onPress={async () => { try { setMe(await api<Me>('/me/college', { method: 'DELETE' })); } catch (e: any) { notifyMsg(e.message); } }}>Remover</Text>
            </View>
          ) : <Btn title="🎓 Confirmar e-mail da faculdade" variant="outline" onPress={() => setCollegeEdit(true)} />)}

          <Text style={s.h4}>Privacidade</Text>
          <View style={[s.row, { justifyContent: 'space-between', paddingVertical: 8 }]}>
            <View style={{ flex: 1 }}><Text style={{ fontSize: 15 }}>🕶️ Modo Incógnito</Text><Text style={[s.muted, { fontSize: 12 }]}>Só quem você curtir vê seu perfil (Plus)</Text></View>
            <Switch value={me.incognito} trackColor={{ true: C.g2 }} onValueChange={(v) => save({ incognito: v })} />
          </View>
          <BlockContacts />

          <Text style={s.h4}>Assinatura</Text>
          {me.plan !== 'free' && me.hasSubscription && <Btn title="Gerenciar assinatura" variant="outline" onPress={async () => {
            try { const { url } = await api('/premium/portal', { body: {} }); await Linking.openURL(url); } catch (e: any) { notifyMsg(e.message); }
          }} />}
          <Btn title={me.plan === 'free' ? 'Conhecer Plus, Gold e Platinum' : 'Ver planos'} variant="gold" onPress={() => router.push('/premium')} />

          <Text style={s.h4}>Bloqueados</Text>
          {blocked.length === 0 ? <Text style={s.muted}>Ninguém bloqueado.</Text> : blocked.map((b) => (
            <View key={b.id} style={[s.row, { justifyContent: 'space-between' }]}>
              <Text>{b.name}</Text>
              <Text style={s.link} onPress={async () => { await api(`/blocks/${b.id}`, { method: 'DELETE' }); setBlocked(blocked.filter((x) => x.id !== b.id)); }}>Desbloquear</Text>
            </View>
          ))}

          <Text style={s.h4}>Conta</Text>
          {!!me.phone && <Text style={s.muted}>📱 {me.phone}</Text>}
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Text style={[s.muted, { flex: 1 }]}>✉️ {me.email ? `${me.email}${me.emailVerified ? ' · confirmado' : ''}` : 'Nenhum e-mail'}</Text>
            <Text style={s.link} onPress={() => setEmailEdit(true)}>{me.email ? 'Alterar' : 'Adicionar'}</Text>
          </View>
          <Btn title="Sair" variant="outline" onPress={logout} />
          <Text style={[s.h4, { color: C.nope }]}>Excluir conta</Text>
          <Text style={s.link} onPress={() => Linking.openURL(`${WEB_URL}/termos`)}>Termos de Uso</Text>
          <Text style={s.link} onPress={() => Linking.openURL(`${WEB_URL}/privacidade`)}>Política de Privacidade</Text>
          <TextInput style={s.input} secureTextEntry={me.hasPassword} placeholder={me.hasPassword ? 'Confirme sua senha' : 'Digite EXCLUIR'} placeholderTextColor={C.muted} value={pwd} onChangeText={setPwd} />
          <Btn title="Excluir minha conta" variant="danger" disabled={!pwd} onPress={async () => {
            if (!(await confirmAsync('Excluir conta', 'Fotos, matches e conversas serão apagados para sempre.'))) return;
            try { await api('/me', { method: 'DELETE', body: me.hasPassword ? { password: pwd } : { confirm: pwd } }); await logout(); } catch (e: any) { notifyMsg(e.message); }
          }} />
        </>
      )}
      <Modal visible={emailEdit} animationType="slide" onRequestClose={() => setEmailEdit(false)}>
        <SafeAreaView style={[s.screen, s.pad]}>
          <Text style={[s.link, { textAlign: 'left', paddingHorizontal: 0 }]} onPress={() => setEmailEdit(false)}>← Voltar</Text>
          <EmailVerify title="Seu e-mail" hint="Vamos mandar um código para confirmar. É por ele que você entra num aparelho novo."
            startPath="/me/email/start" verifyPath="/me/email/verify" onDone={(m: Me) => { setMe(m); setEmailEdit(false); notifyMsg('E-mail confirmado ✓'); }} />
        </SafeAreaView>
      </Modal>
      <Modal visible={collegeEdit} animationType="slide" onRequestClose={() => setCollegeEdit(false)}>
        <SafeAreaView style={[s.screen, s.pad]}>
          <Text style={[s.link, { textAlign: 'left', paddingHorizontal: 0 }]} onPress={() => setCollegeEdit(false)}>← Voltar</Text>
          <EmailVerify title="E-mail da faculdade" hint="Para o Modo Universitário. Use o e-mail da faculdade (ex.: voce@usp.br). Ele não aparece no perfil — só o nome da faculdade."
            startPath="/me/college/start" verifyPath="/me/college/verify" onDone={(m: Me) => { setMe(m); setCollegeEdit(false); notifyMsg('Faculdade confirmada ✓'); }} />
        </SafeAreaView>
      </Modal>
      {preview && <ProfileModal profile={me} onClose={() => setPreview(false)} />}
    </ScrollView>
  );
}
