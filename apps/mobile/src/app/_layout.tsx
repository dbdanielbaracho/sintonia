import { useEffect } from 'react';
import { ActivityIndicator, Modal, Pressable, Text, View } from 'react-native';
import { Stack, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider, useSession } from '@/lib/session';
import { media } from '@/lib/api';
import { C, s } from "@/lib/theme";

function Gate() {
  const { me, loading } = useSession();
  const seg = useSegments();
  useEffect(() => {
    if (loading) return;
    const at = seg[0] as string | undefined;
    if (!me && at !== 'auth') router.replace('/auth');
    else if (me && !me.onboarded && at !== 'onboarding') router.replace('/onboarding');
    else if (me?.onboarded && (at === 'auth' || at === 'onboarding')) router.replace('/');
  }, [me, loading, seg]);

  if (loading)
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator size="large" color={C.g2} /></View>;
  return (
    <>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="auth" />
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="chat/[id]" />
        <Stack.Screen name="double-date/index" />
        <Stack.Screen name="double-date/convite/[code]" />
        <Stack.Screen name="double-date/chat/[id]" />
        <Stack.Screen name="matchmaker" />
        <Stack.Screen name="premium" options={{ presentation: 'modal' }} />
      </Stack>
      <MatchModal />
    </>
  );
}

function MatchModal() {
  const { matchPopup, setMatchPopup, me } = useSession();
  if (!matchPopup || !me) return null;
  const close = () => setMatchPopup(null);
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <LinearGradient colors={['rgba(123,47,247,.97)', 'rgba(241,7,163,.97)']} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 }}>
        <Text style={{ color: '#fff', fontSize: 50, fontWeight: '900', fontStyle: 'italic' }}>Deu match!</Text>
        <Text style={{ color: '#fff', fontSize: 16 }}>Você e {matchPopup.user.name} se curtiram.</Text>
        <View style={{ flexDirection: 'row', marginVertical: 28 }}>
          <Image source={{ uri: media(me.photos[0]?.url) }} style={{ width: 130, height: 130, borderRadius: 65, borderWidth: 4, borderColor: '#fff' }} />
          <Image source={{ uri: media(matchPopup.user.photos[0]?.url) }} style={{ width: 130, height: 130, borderRadius: 65, borderWidth: 4, borderColor: '#fff', marginLeft: -20 }} />
        </View>
        <Pressable style={[s.btn, { backgroundColor: '#fff', alignSelf: 'stretch' }]} onPress={() => { close(); router.push(`/chat/${matchPopup.matchId}`); }}>
          <Text style={[s.btnText, { color: C.g2 }]}>Enviar mensagem</Text>
        </Pressable>
        <Pressable style={[s.btn, { borderWidth: 2, borderColor: '#fff', alignSelf: 'stretch' }]} onPress={close}>
          <Text style={s.btnText}>Continuar deslizando</Text>
        </Pressable>
      </LinearGradient>
    </Modal>
  );
}

export default function Root() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="dark" />
        <Gate />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
