import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { api, tokens, freshAccessToken, API_URL, type Me, type Profile } from './api';

interface MatchPopup { matchId: string; user: Profile }
interface Session {
  me: Me | null;
  loading: boolean;
  socket: Socket | null;
  unread: number;
  matchPopup: MatchPopup | null;
  setMatchPopup: (m: MatchPopup | null) => void;
  setMe: (m: Me) => void;
  reloadMe: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (data: Record<string, unknown>) => Promise<void>;
  logout: () => Promise<void>;
  social: (provider: 'google' | 'apple' | 'facebook', idToken: string, name?: string) => Promise<{ needsProfile: true; signupToken: string; suggestedName: string | null } | null>;
  completeSocial: (data: Record<string, unknown>) => Promise<void>;
  acceptSession: (d: any) => void;
  refreshUnread: () => void;
}

const Ctx = createContext<Session>(null as any);
export const useSession = () => useContext(Ctx);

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
    if (tokens.access) reloadMe().finally(() => setLoading(false));
    else setLoading(false);
    const onLogout = () => { tokens.clear(); setMe(null); };
    window.addEventListener('auth:logout', onLogout);
    return () => window.removeEventListener('auth:logout', onLogout);
  }, [reloadMe]);

  // Socket em tempo real enquanto logado
  useEffect(() => {
    if (!me?.id) return;
    let cancelled = false;
    (async () => {
      const token = await freshAccessToken();
      if (cancelled || !token) return;
      const s = io(API_URL || undefined, { auth: (cb) => cb({ token: tokens.access }), transports: ['websocket'] });
      s.on('connect_error', async () => { await freshAccessToken(); });
      s.on('match:new', (p: MatchPopup) => { setMatchPopup(p); refreshUnread(); });
      s.on('message:new', () => refreshUnread());
      s.on('account:banned', () => { tokens.clear(); setMe(null); });
      sockRef.current = s;
      setSocket(s);
      refreshUnread();
    })();
    return () => { cancelled = true; sockRef.current?.close(); sockRef.current = null; setSocket(null); };
  }, [me?.id, refreshUnread]);

  const login = async (email: string, password: string) => {
    const d = await api('/auth/login', { body: { email, password } });
    tokens.set(d.accessToken, d.refreshToken);
    setMe(d.user);
  };
  const register = async (data: Record<string, unknown>) => {
    const d = await api('/auth/register', { body: data });
    tokens.set(d.accessToken, d.refreshToken);
    setMe(d.user);
  };
  const acceptSession = (d: any) => { tokens.set(d.accessToken, d.refreshToken); setMe(d.user); };
  const social = async (provider: 'google' | 'apple' | 'facebook', idToken: string, name?: string) => {
    const d = await api(`/auth/${provider}`, { body: provider === 'facebook' ? { accessToken: idToken } : { idToken, name } });
    if (d.needsProfile) return d;
    acceptSession(d);
    return null;
  };
  const completeSocial = async (data: Record<string, unknown>) => acceptSession(await api('/auth/social/complete', { body: data }));
  const logout = async () => {
    await api('/auth/logout', { body: { refreshToken: tokens.refresh } }).catch(() => {});
    tokens.clear();
    setMe(null);
  };

  return (
    <Ctx.Provider value={{ me, loading, socket, unread, matchPopup, setMatchPopup, setMe, reloadMe, login, register, logout, refreshUnread, social, completeSocial, acceptSession }}>
      {children}
    </Ctx.Provider>
  );
}
