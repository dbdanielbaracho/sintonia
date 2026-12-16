import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Linking } from 'react-native';
import { api, media, WEB_URL, type Me, type Profile } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Btn, PhotoGrid, ProfileForm, ProfileModal, confirmAsync, draftFrom, getLocation, notifyMsg, type Draft } from '@/components/ui';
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
  const [tab, setTab] = useState<'edit' | 'settings'>('edit');
  const [draft, setDraft] = useState<Draft>(draftFrom(me!));
  const [prefs, setPrefs] = useState({ minAge: me!.minAge, maxAge: me!.maxAge, maxDistanceKm: me!.maxDistanceKm, discoverable: me!.discoverable });
  const [preview, setPreview] = useState(false);
  const [blocked, setBlocked] = useState<Profile[]>([]);
  const [pwd, setPwd] = useState('');

  useEffect(() => { if (tab === 'settings') api<Profile[]>('/blocks').then(setBlocked).catch(() => {}); }, [tab]);
  if (!me) return null;

  const save = async (body: object) => {
    try { setMe(await api<Me>('/me', { method: 'PATCH', body })); notifyMsg('Salvo ✓'); } catch (e: any) { notifyMsg(e.message); }
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.pad}>
      <View style={[s.row, { gap: 16, marginBottom: 16 }]}>
        <Image source={{ uri: media(me.photos[0]?.url) }} style={{ width: 84, height: 84, borderRadius: 42 }} />
        <View style={{ flex: 1 }}>
          <Text style={s.h2}>{me.name}, {me.age}</Text>
          {me.isPremium && <Text style={{ color: '#7a5200', fontWeight: '700' }}>✦ Premium até {new Date(me.premiumUntil!).toLocaleDateString('pt-BR')}</Text>}
          <Text style={[s.link, { textAlign: 'left', paddingHorizontal: 0 }]} onPress={() => setPreview(true)}>Ver como os outros me veem</Text>
        </View>
      </View>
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
          <Btn title="Salvar perfil" onPress={() => save(draft)} />
        </>
      ) : (
        <>
          <Text style={s.h4}>Descoberta</Text>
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

          <Text style={s.h4}>Assinatura</Text>
          <Btn title={me.isPremium ? 'Gerenciar Premium' : 'Conhecer o Premium'} variant="gold" onPress={() => router.push('/premium')} />

          <Text style={s.h4}>Bloqueados</Text>
          {blocked.length === 0 ? <Text style={s.muted}>Ninguém bloqueado.</Text> : blocked.map((b) => (
            <View key={b.id} style={[s.row, { justifyContent: 'space-between' }]}>
              <Text>{b.name}</Text>
              <Text style={s.link} onPress={async () => { await api(`/blocks/${b.id}`, { method: 'DELETE' }); setBlocked(blocked.filter((x) => x.id !== b.id)); }}>Desbloquear</Text>
            </View>
          ))}

          <Text style={s.h4}>Conta</Text>
          <Text style={s.muted}>{me.email}</Text>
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
      {preview && <ProfileModal profile={me} onClose={() => setPreview(false)} />}
    </ScrollView>
  );
}
