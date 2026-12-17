import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { api, tokens, freshAccessToken, API_URL, type Me, type Profile } from './api';
import { syncPush, disablePush } from './push';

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

  // Não lidas: conversas normais + chats em grupo do Double Date.
  const refreshUnread = useCallback(() => {
    Promise.all([
      api<{ unread: number }[]>('/matches').catch(() => []),
      api<{ unread: number }[]>('/dd/matches').catch(() => []),
    ]).then(([a, b]) => setUnread([...a, ...b].reduce((s, m) => s + m.unread, 0)));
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
      s.on('dd:message', () => refreshUnread());
      s.on('dd:match', () => refreshUnread());
      s.on('account:banned', () => { tokens.clear(); setMe(null); });
      s.on('mm:recommendation', () => window.dispatchEvent(new Event('mm:recommendation')));
      sockRef.current = s;
      setSocket(s);
      refreshUnread();
      syncPush().catch(() => {});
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
  const logout = async () => {
    await disablePush().catch(() => {}); // este navegador para de receber notificações da conta
    await api('/auth/logout', { body: { refreshToken: tokens.refresh } }).catch(() => {});
    tokens.clear();
    setMe(null);
    window.history.replaceState(null, '', '/'); // volta para a tela inicial
  };

  return (
    <Ctx.Provider value={{ me, loading, socket, unread, matchPopup, setMatchPopup, setMe, reloadMe, login, register, logout, refreshUnread, acceptSession }}>
      {children}
    </Ctx.Provider>
  );
}
