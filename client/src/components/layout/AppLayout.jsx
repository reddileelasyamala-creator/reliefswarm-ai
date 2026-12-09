import { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar.jsx';
import Header from './Header.jsx';
import { NAVIGATION_ITEMS } from '../../config/navigation.js';
import { useAuth } from '../../context/AuthContext.jsx';
import LoadingState from '../common/LoadingState.jsx';
import SignInPanel from '../auth/SignInPanel.jsx';

export default function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const auth = useAuth();
  const location = useLocation();

  const currentNav =
    NAVIGATION_ITEMS.find((item) => item.path === location.pathname) || NAVIGATION_ITEMS[0];

  const apiStatus = auth?.apiStatus || 'checking';
  const storageMode = auth?.storageMode || 'simulation';
  const authReady = auth ? auth.authReady : true;
  const requiresLogin = Boolean(auth && authReady && !auth.user);

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          title={currentNav.label}
          onOpenMenu={() => setSidebarOpen(true)}
          apiStatus={apiStatus}
          storageMode={storageMode}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">
            {!authReady ? (
              <LoadingState label="Initializing authenticated session..." />
            ) : requiresLogin ? (
              <SignInPanel />
            ) : (
              <Outlet context={{ storageMode, user: auth?.user }} />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
