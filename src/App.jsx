import { useEffect, useLayoutEffect, useRef } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';

import Ground from './components/Ground';
import { Dock, Header } from './components/Header';
import { useApp } from './context/data';
import { useUi } from './context/ui';
import Assistant from './pages/Assistant';
import Forecast from './pages/insights/Forecast';
import Performance from './pages/insights/Performance';
import Reports from './pages/insights/Reports';
import Overview from './pages/Overview';
import Products from './pages/Products';
import Sales from './pages/Sales';
import DataSettings from './pages/settings/DataSettings';
import GeneralSettings from './pages/settings/GeneralSettings';
import TeamSettings from './pages/settings/TeamSettings';
import SignIn, { JoinShop, Onboarding } from './pages/SignIn';

function sceneOf(pathname, user, hasShop, empty) {
  if (!user || !hasShop || pathname.startsWith('/join/')) return 'sign-in';
  if (pathname === '/') return 'home';
  if (pathname === '/assistant') return 'assistant';
  if (['/insights', '/insights/forecast'].includes(pathname) && !empty) return 'insights';
  return 'list';
}

export default function App() {
  const { user, shops, shop, isManager, isAdmin } = useApp();
  const { closeAll, say } = useUi();
  const { pathname } = useLocation();
  const isJoinRoute = pathname.startsWith('/join/');
  const scene = sceneOf(pathname, user, Boolean(shop), shop?.sales === 0);
  const shownBefore = useRef(null);

  useLayoutEffect(() => {
    document.documentElement.dataset.page = scene;
  }, [scene]);

  useEffect(() => {
    if (shownBefore.current && shownBefore.current !== pathname) {
      closeAll();
      scrollTo(0, 0);
      document.querySelector('main h1')?.focus({ preventScroll: true });
    }
    shownBefore.current = pathname;
  }, [pathname, closeAll]);

  useEffect(() => {
    const offline = () =>
      say("You're offline. Changes stay saved on this device until you reconnect.");
    const online = () => say('Back online.');
    addEventListener('offline', offline);
    addEventListener('online', online);
    return () => {
      removeEventListener('offline', offline);
      removeEventListener('online', online);
    };
  }, [say]);

  if (user === undefined || (user && shops === null)) return null;
  if (isJoinRoute) {
    return (
      <>
        <Ground page="sign-in" />
        <main>
          <JoinShop />
        </main>
      </>
    );
  }
  if (!user) {
    return (
      <>
        <Ground page="sign-in" />
        <main>
          <SignIn />
        </main>
      </>
    );
  }
  if (!shop) {
    return (
      <>
        <Ground page="sign-in" />
        <main>
          <Onboarding />
        </main>
      </>
    );
  }

  return (
    <>
      <Ground page={scene} />
      <Header />
      <main key={shop.id}>
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/products" element={<Products />} />
          <Route path="/sales" element={<Sales />} />
          <Route path="/insights" element={<Performance />} />
          <Route path="/insights/forecast" element={<Forecast />} />
          <Route path="/insights/reports" element={<Reports />} />
          <Route path="/assistant" element={<Assistant />} />
          <Route path="/settings" element={<GeneralSettings />} />
          {isManager && <Route path="/settings/data" element={<DataSettings />} />}
          {isAdmin && <Route path="/settings/team" element={<TeamSettings />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <Dock />
    </>
  );
}
