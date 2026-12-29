import { Navigate, Route, Routes } from 'react-router-dom';
import { GuestRoute, ProtectedRoute, SignedInRoute } from '../auth/routes';
import { mobileAppId } from '../lib/mobileApi';
import NotificationsPage from '../pages/NotificationsPage';
import { MobileHome, MobileRun, MobileShell } from './MobileShell';
import { MobileLogin, MobilePick } from './MobileSignIn';
import { t } from '@/i18n';

/**
 * The phone app: one app meta, its screens and notifications,
 * and nothing of the builder. Signing in, then the app's customer, then straight into the app.
 */
export function MobileApp() {
  const appId = mobileAppId();
  if (!appId) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-secondary p-6 text-center">
        <p className="max-w-xs text-sm text-tertiary">{t('This phone app was built without an app to open.')}</p>
      </main>
    );
  }

  return (
    <Routes>
      <Route path="/login" element={<GuestRoute><MobileLogin appId={appId} /></GuestRoute>} />
      <Route path="/start" element={<SignedInRoute><MobilePick appId={appId} /></SignedInRoute>} />
      <Route element={<ProtectedRoute><MobileShell appId={appId} /></ProtectedRoute>}>
        <Route path="/" element={<MobileHome />} />
        <Route path="/run/:id" element={<MobileRun />} />
        <Route path="/notifications" element={<NotificationsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
