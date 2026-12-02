import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Smartphone, Monitor } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WorldProvider } from './context/WorldContext';
import { BottomNav } from './components/BottomNav';
import { FloatingVoiceBar } from './components/FloatingVoiceBar';
import { CreateRoomModal } from './components/CreateRoomModal';
import { exitAndroidApp, isNativeAndroidApp, setKeepScreenOn } from './lib/nativeBridge';

const AuthPage = lazy(() => import('./pages/AuthPage').then((m) => ({ default: m.AuthPage })));
const HomePage = lazy(() => import('./pages/HomePage').then((m) => ({ default: m.HomePage })));
const VoiceRoomPage = lazy(() => import('./pages/VoiceRoomPage').then((m) => ({ default: m.VoiceRoomPage })));
const VideoRoomPage = lazy(() => import('./pages/VideoRoomPage').then((m) => ({ default: m.VideoRoomPage })));
const GamesPage = lazy(() => import('./pages/GamesPage').then((m) => ({ default: m.GamesPage })));
const RpsArcadeGame = lazy(() =>
  import('./components/RpsArcadeGame').then((m) => ({ default: m.RpsArcadeGame }))
);
const ShopPage = lazy(() => import('./pages/ShopPage').then((m) => ({ default: m.ShopPage })));
const SocialPage = lazy(() => import('./pages/SocialPage').then((m) => ({ default: m.SocialPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const GovernanceSuitePage = lazy(() =>
  import('./pages/GovernanceSuitePage').then((m) => ({ default: m.GovernanceSuitePage }))
);
const StaffRolePanelPage = lazy(() =>
  import('./pages/StaffRolePanelPage').then((m) => ({ default: m.StaffRolePanelPage }))
);

const PageLoader: React.FC = () => (
  <div className="min-h-[60vh] flex flex-col items-center justify-center gap-2.5">
    <img src="/icon.svg" alt="ZoraLive" className="w-10 h-10 rounded-2xl animate-pulse" />
    <span className="text-[11px] font-bold text-slate-500">Yuklanmoqda...</span>
  </div>
);

const AppShell: React.FC = () => {
  const { user, loading, toast } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [createOpen, setCreateOpen] = useState(false);
  const [wideMode, setWideMode] = useState(false);
  const lastBackPressRef = useRef<number>(0);

  const isAdminRoute = location.pathname.startsWith('/admin');
  const isAuthRoute = location.pathname === '/login' || location.pathname === '/auth';
  const isRoomRoute =
    location.pathname.startsWith('/voice/') ||
    location.pathname.startsWith('/video/') ||
    location.pathname.startsWith('/games/play');

  // Keep phone screen awake during live Voice / Video rooms
  useEffect(() => {
    setKeepScreenOn(isRoomRoute);
    return () => setKeepScreenOn(false);
  }, [isRoomRoute]);

  // Wire Android hardware/gesture Back button seamlessly into React Router
  useEffect(() => {
    const onAndroidBack = () => {
      if (createOpen) {
        setCreateOpen(false);
        return;
      }
      if (location.pathname !== '/' && location.pathname !== '/login') {
        navigate(-1);
        return;
      }
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        exitAndroidApp();
      } else {
        lastBackPressRef.current = now;
        toast('Chiqish uchun yana bir marta bosing', 'info');
      }
    };
    window.addEventListener('zoralive:android-back', onAndroidBack);
    return () => window.removeEventListener('zoralive:android-back', onAndroidBack);
  }, [createOpen, location.pathname, navigate, toast]);

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center gap-3">
        <img src="/icon.svg" alt="ZoraLive" className="w-12 h-12 rounded-2xl animate-pulse" />
      </div>
    );
  }

  if (isAdminRoute) {
    return (
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/admin" element={<GovernanceSuitePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    );
  }

  if (!user && !isAuthRoute) {
    return <Navigate to="/login" replace />;
  }

  if (user && isAuthRoute && !location.search.includes('switch=1')) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="min-h-screen flex justify-center relative overflow-x-clip">
      {/* Global Aurora Crystal Orbs sitting outside phone shell so sticky & fixed modals never break */}
      <div className="pointer-events-none select-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute -top-24 left-1/2 -translate-x-[240px] w-80 h-80 rounded-full bg-rose-400/24 blur-3xl" />
        <div className="absolute top-1/3 left-1/2 translate-x-[40px] w-80 h-80 rounded-full bg-sky-400/26 blur-3xl" />
        <div className="absolute bottom-[-80px] left-1/2 -translate-x-[160px] w-80 h-80 rounded-full bg-violet-400/22 blur-3xl" />
      </div>

      {/* Desktop Mobile/Wide Switch - Subtle desktop-only helper outside phone frame */}
      {!isAuthRoute && (
        <div className="hidden lg:flex fixed top-3 right-3 z-50 items-center">
          <button
            onClick={() => setWideMode((v) => !v)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/55 backdrop-blur-xl border-2 border-white/90 shadow-md text-[11px] font-black text-slate-900 hover:bg-white/80 active:scale-95 transition cursor-pointer"
          >
            {wideMode ? <Smartphone className="w-3.5 h-3.5" /> : <Monitor className="w-3.5 h-3.5" />}
            <span>{wideMode ? 'Mobil' : 'Keng'}</span>
          </button>
        </div>
      )}

      <div
        className={`w-full min-h-screen bg-white/15 flex flex-col relative z-10 shadow-[0_0_60px_rgba(15,23,42,0.12)] ${
          isNativeAndroidApp()
            ? 'max-w-none'
            : wideMode
            ? 'max-w-3xl'
            : 'max-w-[430px] md:border-x-2 md:border-white/75'
        }`}
      >
        {/* Persistent Voice Room Bar across World / Jang / Market / Profile (Section 8) */}
        {!isAuthRoute && <FloatingVoiceBar />}

        <main className="flex-1">
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<HomePage onGoLive={() => setCreateOpen(true)} />} />
              <Route path="/login" element={<AuthPage />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/voice/:id" element={<VoiceRoomPage />} />
              <Route path="/video/:id" element={<VideoRoomPage />} />
              <Route path="/games" element={<GamesPage />} />
              <Route path="/games/play/:gameId" element={<RpsArcadeGame />} />
              <Route path="/shop" element={<ShopPage />} />
              <Route path="/social" element={<SocialPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/staff-panel" element={<StaffRolePanelPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </main>

        {!isRoomRoute && !isAuthRoute && Boolean(user) && <BottomNav onGoLive={() => setCreateOpen(true)} />}

        <CreateRoomModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          onCreated={(room) => {
            if (room.type === 'VIDEO') navigate(`/video/${room.id}`);
            else navigate(`/voice/${room.id}`);
          }}
        />
      </div>
    </div>
  );
};

const ApkOAuthBounce: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isApkReturn =
    typeof window !== 'undefined' &&
    !isNativeAndroidApp() &&
    window.location.search.includes('apk_return=1') &&
    (window.location.hash.includes('access_token=') || window.location.search.includes('code='));

  const deepLink =
    typeof window !== 'undefined'
      ? `uz.zoralive.social://auth-callback${window.location.search}${window.location.hash}`
      : '';

  useEffect(() => {
    if (isApkReturn && deepLink) {
      window.location.replace(deepLink);
    }
  }, [isApkReturn, deepLink]);

  if (isApkReturn) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-5">
        <div className="w-full max-w-xs bg-slate-900/85 border border-white/15 rounded-3xl p-6 text-center space-y-4 shadow-2xl">
          <img src="/icon.svg" alt="ZoraLive" className="w-14 h-14 mx-auto rounded-2xl shadow-lg" />
          <div className="space-y-1">
            <h1 className="text-lg font-black">Google kirish tasdiqlandi</h1>
            <p className="text-xs text-slate-300">ZoraLive ilovasiga avtomatik qaytilmoqda...</p>
          </div>
          <a
            href={deepLink}
            className="block w-full py-3 rounded-full btn-brand text-sm font-black shadow-lg"
          >
            📱 Ilovaga qaytish
          </a>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

export default function App() {
  return (
    <ApkOAuthBounce>
      <BrowserRouter>
        <AuthProvider>
          <WorldProvider>
            <AppShell />
          </WorldProvider>
        </AuthProvider>
      </BrowserRouter>
    </ApkOAuthBounce>
  );
}
