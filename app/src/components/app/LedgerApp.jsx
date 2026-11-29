import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import BookOpeningLoader from '../common/BookOpeningLoader';
import Nav from '../navigation/Nav';
import { useData } from '../../contexts/data';
import {
  useComicTouchFeedback,
  useMobileNavigationGestures,
} from '../../hooks/useComicInteractions';
import { useNativeAppNavigation, useNativeLongPressGuard } from '../../hooks/useNativeApp';
import { useNetworkNotice } from '../../hooks/useNetworkNotice';

const Activity = lazy(() => import('../../pages/Activity'));
const Dashboard = lazy(() => import('../../pages/Dashboard'));
const FundDetail = lazy(() => import('../../pages/FundDetail'));
const Funds = lazy(() => import('../../pages/Funds'));
const Profile = lazy(() => import('../../pages/Profile'));
const Recurring = lazy(() => import('../../pages/Recurring'));
const QuickAdd = lazy(() => import('../forms/QuickAdd'));
const Summary = lazy(() => import('../../pages/Summary'));

export default function LedgerApp() {
  const data = useData();
  const [quickAction, setQuickAction] = useState(null);
  const networkNotice = useNetworkNotice();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [location.pathname]);

  useComicTouchFeedback();
  useNativeLongPressGuard();
  useMobileNavigationGestures();
  useNativeAppNavigation({ location, navigate, quickAction, setQuickAction });

  useEffect(() => {
    const closeDetails = (event) => {
      const summary = event.target.closest('summary');
      const details = summary?.parentElement;
      if (
        !details?.open ||
        details.tagName !== 'DETAILS' ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        return;
      event.preventDefault();
      if (details.dataset.closing) return;
      details.dataset.closing = 'true';
      const content = [...details.children].filter((child) => child !== summary);
      const animations = content.map((child) =>
        child.animate(
          [
            { opacity: 1, transform: 'translateY(0)' },
            { opacity: 0, transform: 'translateY(-6px)' },
          ],
          { duration: 180, easing: 'ease-in', fill: 'forwards' },
        ),
      );
      Promise.all(animations.map((animation) => animation.finished.catch(() => {}))).then(() => {
        details.open = false;
        delete details.dataset.closing;
        animations.forEach((animation) => animation.cancel());
      });
    };
    document.addEventListener('click', closeDetails);
    return () => document.removeEventListener('click', closeDetails);
  }, []);

  useEffect(() => {
    if (data.loading || !performance.getEntriesByName('hk-app-start').length) return;
    performance.mark('hk-ledger-ready');
    performance.measure('hk-ledger-startup', 'hk-app-start', 'hk-ledger-ready');
    performance.clearMarks('hk-app-start');
  }, [data.loading]);

  if (data.loading) return <BookOpeningLoader />;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        SKIP TO CONTENT
      </a>
      {networkNotice && <NetworkBanner state={networkNotice} />}
      <Nav onQuick={() => setQuickAction('menu')} />
      <main
        className={`content ${location.pathname === '/' ? 'content-home' : ''}`}
        id="main-content"
        tabIndex={-1}
      >
        {data.error && <DataError message={data.error} onRetry={data.refresh} />}
        <Suspense fallback={<div className="route-loading">INKING THE NEXT PAGE…</div>}>
          <AnimatedRoutes>
            <Route path="/" element={<Dashboard onAction={setQuickAction} />} />
            <Route path="/funds" element={<Funds />} />
            <Route path="/funds/:id" element={<FundDetail />} />
            <Route path="/activity" element={<Activity />} />
            <Route path="/summary" element={<Summary />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/profile/recurring" element={<Recurring />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </AnimatedRoutes>
        </Suspense>
      </main>
      {quickAction && (
        <Suspense fallback={null}>
          <QuickAdd initial={quickAction} onClose={() => setQuickAction(null)} />
        </Suspense>
      )}
      {data.toast && (
        <div className={`toast ${data.toast.type}`} role="status">
          {data.toast.message}
        </div>
      )}
    </div>
  );
}

function AnimatedRoutes({ children }) {
  const location = useLocation();
  return (
    <div className="route-enter" key={location.pathname}>
      <Routes location={location}>{children}</Routes>
    </div>
  );
}

function NetworkBanner({ state }) {
  const offline = state === 'offline';
  return (
    <div className={`network-banner ${state}`} role="status">
      <b>{offline ? 'NO SIGNAL. STILL COUNTING.' : 'SIGNAL’S BACK!'}</b>
      <span>
        {offline
          ? 'Changes save here now and sync when the internet returns.'
          : 'Your queued changes are heading to the ledger.'}
      </span>
    </div>
  );
}

function DataError({ message, onRetry }) {
  return (
    <div className="error-banner" role="alert">
      <strong>FIRESTORE NEEDS ATTENTION.</strong>
      <span>{message}</span>
      <button onClick={onRetry}>RETRY</button>
    </div>
  );
}
