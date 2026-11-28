import { useCallback, useEffect, useState } from 'react';
import { AmbientBackground } from './components/AmbientBackground.tsx';
import { Footer } from './components/Footer.tsx';
import { Navbar, type AppRoute } from './components/Navbar.tsx';
import { AboutFaqPage } from './pages/AboutFaqPage.tsx';
import { CompilerPage } from './pages/CompilerPage.tsx';
import { ConverterPage } from './pages/ConverterPage.tsx';
import { HistoryPage } from './pages/HistoryPage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { HowItWorksPage } from './pages/HowItWorksPage.tsx';
import { VersionsPage } from './pages/VersionsPage.tsx';
import type { MinecraftVersionInfo } from './types/mod.ts';

const VALID_ROUTES: ReadonlySet<string> = new Set([
  '/',
  '/converter',
  '/compiler',
  '/versions',
  '/how-it-works',
  '/history',
  '/about'
]);

function normalizePath(pathname: string): AppRoute {
  const cleaned = pathname.replace(/\/+$/, '') || '/';
  return VALID_ROUTES.has(cleaned) ? (cleaned as AppRoute) : '/';
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => normalizePath(window.location.pathname));
  const [versions, setVersions] = useState<MinecraftVersionInfo[]>([]);
  const [versionsError, setVersionsError] = useState<string | null>(null);
  const [historyTick, setHistoryTick] = useState(0);

  useEffect(() => {
    const onPopState = () => {
      setRoute(normalizePath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/versions')
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to load version catalogue');
        return res.json();
      })
      .then((data) => {
        if (!cancelled && Array.isArray(data.versions)) {
          setVersions(data.versions);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setVersionsError('Unable to reach backend version catalogue API.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const navigate = useCallback((nextRoute: AppRoute) => {
    if (nextRoute !== normalizePath(window.location.pathname)) {
      window.history.pushState({}, '', nextRoute);
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <div className="relative flex min-h-screen flex-col text-slate-100">
      <AmbientBackground />
      <Navbar currentRoute={route} onNavigate={navigate} />

      {versionsError && (
        <div
          role="alert"
          className="mx-auto mt-4 w-full max-w-6xl rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs text-rose-200"
        >
          {versionsError}
        </div>
      )}

      <div className="flex-1">
        {route === '/' && <HomePage onNavigate={navigate} />}
        {route === '/converter' && (
          <ConverterPage
            versions={versions}
            onHistoryUpdated={() => setHistoryTick((t) => t + 1)}
          />
        )}
        {route === '/compiler' && <CompilerPage versions={versions} />}
        {route === '/versions' && (
          <VersionsPage versions={versions} onNavigate={navigate} />
        )}
        {route === '/how-it-works' && <HowItWorksPage onNavigate={navigate} />}
        {route === '/history' && (
          <HistoryPage key={historyTick} onNavigate={navigate} refreshTrigger={historyTick} />
        )}
        {route === '/about' && <AboutFaqPage onNavigate={navigate} />}
      </div>

      <Footer onNavigate={navigate} />
    </div>
  );
}
