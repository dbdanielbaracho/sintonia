import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { SessionProvider, useSession } from './session';
import Auth, { ResetPassword } from './pages/Auth';
import { Terms, Privacy, DataDeletion } from './pages/Legal';
import Onboarding from './pages/Onboarding';
import Discover from './pages/Discover';
import Likes from './pages/Likes';
import Matches from './pages/Matches';
import Chat from './pages/Chat';
import ProfilePage from './pages/Profile';
import Premium from './pages/Premium';
import Admin from './pages/Admin';
import DoubleDate, { DdInvite } from './pages/DoubleDate';
import DdChat from './pages/DdChat';
import MatchModal from './components/MatchModal';
import PaywallModal from './components/Paywall';
import VideoCall from './components/VideoCall';
import { PLAN_NAME } from './api';
import { Icon } from './components/Icon';
import { registerSW } from './push';
import ShareDatePage from './pages/ShareDate';
import { MatchmakerGuest, MatchmakerPage } from './pages/Matchmaker';
import './styles.css';

registerSW();

function Shell() {
  const { me, loading, unread } = useSession();
  const loc = useLocation();
  if (loc.pathname === '/termos') return <Terms />;
  if (loc.pathname === '/privacidade') return <Privacy />;
  if (loc.pathname === '/excluir-dados') return <DataDeletion />;
  if (loc.pathname === '/redefinir-senha') return <ResetPassword />;
  // Páginas abertas por link, que funcionam sem conta (como no Tinder): encontro compartilhado e Matchmaker.
  if (loc.pathname.startsWith('/encontro/')) return <ShareDatePage />;
  if (loc.pathname.startsWith('/cupido/') && !loading) return <MatchmakerGuest />;
  if (loading) return <div className="center-screen"><div className="logo-pulse">💞</div></div>;
  if (!me) return <Auth />;
  if (!me.onboarded) return <Onboarding />;
  const inChat = loc.pathname.startsWith('/chat/') || loc.pathname.startsWith('/double-date/chat/');

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">sintonia{me.plan !== 'free' && <sup className={`plan-tag plan-${me.plan}`}>{PLAN_NAME[me.plan]}</sup>}</span>
        {me.plan === 'free' && <NavLink to="/premium?plan=gold" className="premium-pill">Gold ✦</NavLink>}
      </header>
      <main className={inChat ? 'main main-chat' : 'main'}>
        <Routes>
          <Route path="/" element={<Discover />} />
          <Route path="/likes" element={<Likes />} />
          <Route path="/matches" element={<Matches />} />
          <Route path="/chat/:matchId" element={<Chat />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/premium" element={<Premium />} />
          <Route path="/double-date" element={<DoubleDate />} />
          <Route path="/double-date/convite/:code" element={<DdInvite />} />
          <Route path="/double-date/chat/:matchId" element={<DdChat />} />
          <Route path="/matchmaker" element={<MatchmakerPage />} />
          <Route path="/admin" element={me.isAdmin ? <Admin /> : <Navigate to="/" />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
      {!inChat && (
        <nav className="tabbar">
          <NavLink to="/" end><Icon name="flame" /><span>Descobrir</span></NavLink>
          <NavLink to="/likes"><Icon name="star" /><span>Curtidas</span></NavLink>
          <NavLink to="/matches"><Icon name="chat" /><span>Conversas</span>{unread > 0 && <b className="badge">{unread}</b>}</NavLink>
          <NavLink to="/profile"><Icon name="user" /><span>Perfil</span></NavLink>
        </nav>
      )}
      <MatchModal />
      <PaywallModal />
      <VideoCall />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <SessionProvider>
        <Shell />
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
);
