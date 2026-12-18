import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ClockProvider } from './context/ClockContext';
import { ToastProvider } from './context/ToastContext';
import { PlannerProvider } from './context/PlannerContext';
import { ErrorBoundary } from './components/ui/misc';
import { AppLayout } from './components/layout/AppLayout';
import Dashboard from './pages/Dashboard';
import Tasks from './pages/Tasks';
import SignIn from './pages/SignIn';
import ClaimData from './pages/ClaimData';
import { useSyncState } from './components/sync/SyncPanel';

// The dashboard and task list load first; the rest (including the rich-text editor) load on demand.
import { PremiumGate } from './premium/PremiumUI';
const Notes = lazy(() => import('./pages/Notes'));
const Meetings = lazy(() => import('./pages/Meetings'));
const Modules = lazy(() => import('./pages/Modules'));
const Reminders = lazy(() => import('./pages/Reminders'));
const Tickets = lazy(() => import('./pages/Tickets'));
const Calendar = lazy(() => import('./pages/Calendar'));
const History = lazy(() => import('./pages/History'));
const Settings = lazy(() => import('./pages/Settings'));
const Passwords = lazy(() => import('./pages/Passwords'));
const Admin = lazy(() => import('./premium/AdminPage'));
const loading = <div className="page page--loading" aria-busy="true" />;
const later = (element) => <Suspense fallback={loading}>{element}</Suspense>;

/** Onedesk needs an account: until someone signs in, the sign-in page stands in for the whole app. */
function AccountGate({ children }) {
  const sync = useSyncState();
  if (!sync.configured) return children;
  if (!sync.ready) return loading;
  if (sync.claim) return <ClaimData claim={sync.claim} />;
  return sync.user ? children : <SignIn />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ClockProvider>
        <ToastProvider>
          <PlannerProvider>
            <AccountGate>
            <Routes>
              <Route element={<AppLayout />}>
                <Route index element={<Dashboard />} />
                <Route path="tasks" element={<Tasks />} />
                <Route path="notes" element={later(<Notes />)} />
                <Route path="meetings" element={later(<PremiumGate feature="meetings"><Meetings /></PremiumGate>)} />
                <Route path="modules" element={later(<Modules />)} />
                <Route path="passwords" element={later(<Passwords />)} />
                <Route path="calendar" element={later(<Calendar />)} />
                <Route path="reminders" element={later(<Reminders />)} />
                <Route path="tickets" element={later(<PremiumGate feature="tickets"><Tickets /></PremiumGate>)} />
                <Route path="history" element={later(<History />)} />
                <Route path="settings" element={later(<Settings />)} />
                <Route path="admin" element={later(<Admin />)} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
            </AccountGate>
          </PlannerProvider>
        </ToastProvider>
      </ClockProvider>
    </ErrorBoundary>
  );
}
