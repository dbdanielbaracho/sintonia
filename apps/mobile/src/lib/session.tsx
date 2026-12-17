import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, Linking, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { io, type Socket } from 'socket.io-client';
import { router } from 'expo-router';
import { api, tokens, API_URL, WEB_URL, setLogoutHandler, type Me, type Profile } from './api';

interface MatchPopup { matchId: string; user: Profile }
interface Session {
  me: Me | null; loading: boolean; socket: Socket | null; unread: number;
  matchPopup: MatchPopup | null; setMatchPopup: (m: MatchPopup | null) => void;
  setMe: (m: Me) => void; reloadMe: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (data: Record<string, unknown>) => Promise<void>;
  logout: () => Promise<void>; refreshUnread: () => void;
  acceptSession: (d: any) => Promise<void>;
}
const Ctx = createContext<Session>(null as any);
export const useSession = () => useContext(Ctx);

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

let myPushToken: string | null = null;

// Registra este celular para receber notificações (match, mensagem, curtidas…). No Android, o canal "default"
// com prioridade máxima faz a notificação aparecer no topo da tela, como no Tinder.
async function registerPush() {
  if (Platform.OS === 'web' || !Device.isDevice) return;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Matches e mensagens',
      // eslint-disable-next-line import/namespace -- AndroidImportance é um enum exportado em runtime (o lint não enxerga)
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 200, 120, 200], lightColor: '#A12ED6',
    }).catch(() => {});
  }
  const { status } = await Notifications.requestPermissionsAsync();
  if (status !== 'granted') return;
  const projectId = (Constants.expoConfig?.extra as any)?.eas?.projectId;
  try {
    const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    myPushToken = data;
    await api('/me/push-token', { method: 'PUT', body: { token: data, platform: Platform.OS === 'ios' ? 'ios' : 'android' } });
  } catch { /* sem projectId do EAS ainda — push fica desativado */ }
}

// Tocar na notificação abre a tela certa (conversa, curtidas, Double Date…).
function openFromNotification(n: Notifications.Notification | undefined) {
  const url = n?.request.content.data?.url;
  if (typeof url !== 'string' || !url.startsWith('/')) return;
  setTimeout(() => router.push(url as any), 300);
  Notifications.clearLastNotificationResponse();
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [unread, setUnread] = useState(0);
  const [matchPopup, setMatchPopup] = useState<MatchPopup | null>(null);
  const sockRef = useRef<Socket | null>(null);

  const reloadMe = useCallback(async () => {
    try { setMe(await api<Me>('/me')); } catch { setMe(null); }
  }, []);
  // Não lidas: conversas normais + chats em grupo do Double Date.
  const refreshUnread = useCallback(() => {
    Promise.all([
      api<{ unread: number }[]>('/matches').catch(() => [] as { unread: number }[]),
      api<{ unread: number }[]>('/dd/matches').catch(() => [] as { unread: number }[]),
    ]).then(([a, b]) => setUnread([...a, ...b].reduce((s, m) => s + m.unread, 0)));
  }, []);

  useEffect(() => {
    setLogoutHandler(() => { tokens.clear(); setMe(null); });
    tokens.load().then(async (has) => { if (has) await reloadMe(); }).finally(() => setLoading(false));
  }, [reloadMe]);

  useEffect(() => {
    if (!me?.id) return;
    let cancelled = false;
    (async () => {
      await api('/me').catch(() => {}); // garante token válido
      if (cancelled) return;
      const s = io(API_URL, { auth: (cb) => cb({ token: tokens.access }), transports: ['websocket'] });
      s.on('connect_error', () => { api('/me').catch(() => {}); });
      s.on('match:new', (p: MatchPopup) => { setMatchPopup(p); refreshUnread(); });
      s.on('message:new', () => refreshUnread());
      s.on('dd:message', () => refreshUnread());
      s.on('dd:match', () => refreshUnread());
      s.on('mm:recommendation', (p: { by: string }) => Platform.OS !== 'web' && Alert.alert('Matchmaker 💘', `${p.by} recomendou alguém para você. O perfil aparece no começo da sua pilha.`));
      s.on('account:banned', () => { tokens.clear(); setMe(null); });
      // Videochamada: roda no site (WebRTC). No app, "Atender" encerra o toque e liga de volta pelo navegador.
      s.on('call:invite', (p: { matchId: string; fromName?: string }) => {
        const reject = () => s.emit('call:reject', { matchId: p.matchId });
        const open = () => { s.emit('call:reject', { matchId: p.matchId, app: true }); Linking.openURL(`${WEB_URL}/chat/${p.matchId}?call=1`); };
        const msg = `${p.fromName ?? 'Seu match'} quer fazer uma videochamada. Ela abre no navegador.`;
        if (Platform.OS === 'web') { if (window.confirm(`${msg} Atender?`)) open(); else reject(); }
        else Alert.alert('Videochamada', msg, [{ text: 'Recusar', style: 'cancel', onPress: reject }, { text: 'Atender no navegador', onPress: open }]);
      });
      sockRef.current = s;
      setSocket(s);
      refreshUnread();
      registerPush();
      if (Platform.OS !== 'web') openFromNotification(Notifications.getLastNotificationResponse()?.notification);
    })();
    const tap = Platform.OS === 'web' ? null : Notifications.addNotificationResponseReceivedListener((r) => openFromNotification(r.notification));
    return () => { cancelled = true; tap?.remove(); sockRef.current?.close(); sockRef.current = null; setSocket(null); };
  }, [me?.id, refreshUnread]);

  const login = async (email: string, password: string) => {
    const d = await api('/auth/login', { body: { email, password } });
    await tokens.set(d.accessToken, d.refreshToken);
    setMe(d.user);
  };
  const register = async (data: Record<string, unknown>) => {
    const d = await api('/auth/register', { body: data });
    await tokens.set(d.accessToken, d.refreshToken);
    setMe(d.user);
  };
  const acceptSession = async (d: any) => { await tokens.set(d.accessToken, d.refreshToken); setMe(d.user); };
  const logout = async () => {
    // Este celular para de receber notificações desta conta (os outros aparelhos continuam).
    await api('/me/push-token', { method: 'PUT', body: myPushToken ? { token: null, previous: myPushToken } : { token: null } }).catch(() => {});
    myPushToken = null;
    await api('/auth/logout', { body: { refreshToken: tokens.refresh } }).catch(() => {});
    await tokens.clear();
    setMe(null);
  };

  return (
    <Ctx.Provider value={{ me, loading, socket, unread, matchPopup, setMatchPopup, setMe, reloadMe, login, register, logout, refreshUnread, acceptSession }}>
      {children}
    </Ctx.Provider>
  );
}
