import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { io, type Socket } from 'socket.io-client';
import { api, tokens, API_URL, setLogoutHandler, type Me, type Profile } from './api';

interface MatchPopup { matchId: string; user: Profile }
interface Session {
  me: Me | null; loading: boolean; socket: Socket | null; unread: number;
  matchPopup: MatchPopup | null; setMatchPopup: (m: MatchPopup | null) => void;
  setMe: (m: Me) => void; reloadMe: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (data: Record<string, unknown>) => Promise<void>;
  logout: () => Promise<void>; refreshUnread: () => void;
  social: (provider: 'google' | 'apple' | 'facebook', idToken: string, name?: string | null, kind?: 'access' | 'id') => Promise<{ needsProfile: true; signupToken: string; suggestedName: string | null } | null>;
  completeSocial: (data: Record<string, unknown>) => Promise<void>;
}
const Ctx = createContext<Session>(null as any);
export const useSession = () => useContext(Ctx);

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

async function registerPush() {
  if (Platform.OS === 'web' || !Device.isDevice) return;
  const { status } = await Notifications.requestPermissionsAsync();
  if (status !== 'granted') return;
  const projectId = (Constants.expoConfig?.extra as any)?.eas?.projectId;
  try {
    const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    await api('/me/push-token', { method: 'PUT', body: { token: data } });
  } catch { /* sem projectId do EAS ainda — push fica desativado */ }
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
  const refreshUnread = useCallback(() => {
    api<{ unread: number }[]>('/matches').then((l) => setUnread(l.reduce((s, m) => s + m.unread, 0))).catch(() => {});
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
      s.on('account:banned', () => { tokens.clear(); setMe(null); });
      sockRef.current = s;
      setSocket(s);
      refreshUnread();
      registerPush();
    })();
    return () => { cancelled = true; sockRef.current?.close(); sockRef.current = null; setSocket(null); };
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
  const social = async (provider: 'google' | 'apple' | 'facebook', idToken: string, name?: string | null, kind: 'access' | 'id' = 'id') => {
    const body = provider === 'facebook' && kind === 'access' ? { accessToken: idToken } : { idToken, name };
    const d = await api(`/auth/${provider}`, { body });
    if (d.needsProfile) return d;
    await acceptSession(d);
    return null;
  };
  const completeSocial = async (data: Record<string, unknown>) => acceptSession(await api('/auth/social/complete', { body: data }));
  const logout = async () => {
    await api('/me/push-token', { method: 'PUT', body: { token: null } }).catch(() => {});
    await api('/auth/logout', { body: { refreshToken: tokens.refresh } }).catch(() => {});
    await tokens.clear();
    setMe(null);
  };

  return (
    <Ctx.Provider value={{ me, loading, socket, unread, matchPopup, setMatchPopup, setMe, reloadMe, login, register, logout, refreshUnread, social, completeSocial }}>
      {children}
    </Ctx.Provider>
  );
}
