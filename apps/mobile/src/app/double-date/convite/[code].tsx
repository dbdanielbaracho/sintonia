// Convite de Double Date aberto pelo link.
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, media } from '@/lib/api';
import { Btn } from '@/components/ui';
import { s } from '@/lib/theme';

export default function DdInvite() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const [inv, setInv] = useState<{ inviter: { name: string; photo: string | null }; own: boolean } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api(`/dd/invite/${code}`).then(setInv).catch((e) => setError(e.message)); }, [code]);
  const accept = async () => {
    setBusy(true); setError('');
    try { await api(`/dd/invite/${code}/accept`, { body: {} }); router.replace('/double-date'); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <SafeAreaView style={[s.screen, { justifyContent: 'center', padding: 24 }]}>
      <View style={{ alignItems: 'center', gap: 8 }}>
        <Text style={{ fontSize: 56 }}>👯</Text>
        {inv && <>
          {!!inv.inviter.photo && <Image source={{ uri: media(inv.inviter.photo) }} style={{ width: 96, height: 96, borderRadius: 48 }} />}
          <Text style={[s.h2, { textAlign: 'center' }]}>{inv.own ? 'Este é o seu convite' : `${inv.inviter.name} te chamou para um Double Date`}</Text>
          <Text style={[s.muted, { textAlign: 'center' }]}>{inv.own ? 'Mande o link para um amigo ou amiga aceitar.' : 'Aceite para formar uma dupla e conhecer outras duplas juntos.'}</Text>
          {!inv.own && <View style={{ alignSelf: 'stretch' }}><Btn title="Aceitar e formar dupla" disabled={busy} onPress={accept} /></View>}
        </>}
        {!!error && <Text style={s.error}>{error}</Text>}
        <Text style={s.link} onPress={() => router.replace('/')}>Voltar</Text>
      </View>
    </SafeAreaView>
  );
}
