// Configurações → Notificações (como no Tinder): permissão do celular e quais avisos receber.
import { useEffect, useState } from 'react';
import { AppState, Linking, Platform, Switch, Text, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { api, isOn, type FeatureKey, type Me, type NotifKind } from '../lib/api';
import { useCatalog } from '../lib/useCatalog';
import { C, s } from '../lib/theme';
import { Btn } from './ui';

const LABELS: [NotifKind, string, FeatureKey?][] = [
  ['matches', 'Novos matches'],
  ['messages', 'Mensagens'],
  ['likes', 'Curtidas recebidas'],
  ['superlikes', 'Super Likes', 'superlike'],
  ['doubleDate', 'Double Date', 'doubleDate'],
  ['matchmaker', 'Matchmaker: recomendações dos amigos', 'matchmaker'],
];

export default function NotificationSettings({ me, setMe }: { me: Me; setMe: (m: Me) => void }) {
  const catalog = useCatalog();
  const [perm, setPerm] = useState<string | null>(null);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const check = () => Notifications.getPermissionsAsync().then((p) => setPerm(p.status)).catch(() => {});
    check();
    const sub = AppState.addEventListener('change', (st) => st === 'active' && check());
    return () => sub.remove();
  }, []);
  const toggle = async (k: NotifKind, v: boolean) => setMe(await api<Me>('/me/notifications', { method: 'PUT', body: { [k]: v } }));
  return (
    <>
      {perm === 'denied' && (
        <>
          <Text style={s.muted}>🔕 As notificações do Sintonia estão desligadas neste celular.</Text>
          <Btn title="Abrir ajustes do celular" variant="outline" onPress={() => Linking.openSettings()} />
        </>
      )}
      {perm === 'undetermined' && (
        <Btn title="🔔 Ativar notificações" onPress={async () => setPerm((await Notifications.requestPermissionsAsync()).status)} />
      )}
      {LABELS.filter(([, , f]) => !f || isOn(catalog, f)).map(([k, label]) => (
        <View key={k} style={[s.row, { justifyContent: 'space-between', paddingVertical: 6 }]}>
          <Text style={{ fontSize: 15, flex: 1 }}>{label}</Text>
          <Switch accessibilityLabel={label} value={me.notifications?.[k] !== false} trackColor={{ true: C.g2 }} onValueChange={(v) => toggle(k, v)} />
        </View>
      ))}
    </>
  );
}
