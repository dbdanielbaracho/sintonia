import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/lib/session';
import { api, type Me } from '@/lib/api';
import { Btn, PhotoGrid, ProfileForm, draftFrom, getLocation, type Draft } from '@/components/ui';
import { C, s } from '@/lib/theme';

export default function Onboarding() {
  const { me, setMe, logout } = useSession();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(me ? draftFrom(me) : null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!me || !draft) return null;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={s.pad}>
        <View style={{ flexDirection: 'row', gap: 6, marginBottom: 20 }}>
          {[0, 1, 2].map((i) => <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= step ? C.g2 : C.line }} />)}
        </View>
        {step === 0 && (
          <>
            <Text style={s.h1}>Adicione suas fotos</Text>
            <Text style={s.muted}>Pelo menos 1 foto. Perfis com 3 ou mais recebem bem mais matches.</Text>
            <PhotoGrid />
            <Btn title="Continuar" disabled={!me.photos.length} onPress={() => setStep(1)} />
          </>
        )}
        {step === 1 && (
          <>
            <Text style={s.h1}>Sobre você</Text>
            <ProfileForm draft={draft} onChange={setDraft} />
            {!!error && <Text style={s.error}>{error}</Text>}
            <Btn title="Continuar" disabled={busy} onPress={() => run(async () => { setMe(await api<Me>('/me', { method: 'PATCH', body: draft })); setStep(2); })} />
            <Text style={s.link} onPress={() => setStep(0)}>Voltar</Text>
          </>
        )}
        {step === 2 && (
          <>
            <Text style={s.h1}>Onde você está?</Text>
            <Text style={s.muted}>Usamos sua localização só para mostrar pessoas próximas. Os outros veem apenas a distância aproximada.</Text>
            {!!error && <Text style={s.error}>{error}</Text>}
            <Btn title="Permitir localização" disabled={busy} onPress={() => run(async () => setMe(await api<Me>('/me/location', { method: 'PUT', body: await getLocation() })))} />
            <Text style={s.link} onPress={() => setStep(1)}>Voltar</Text>
          </>
        )}
        <Text style={[s.link, { color: C.muted }]} onPress={logout}>Sair</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
