import { ReviewSaveStatus } from './components/ReviewSaveStatus';
import { lazy, useEffect, type ReactNode } from 'react';
import { BrowserRouter as Router, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthenticatedRoute, AuthProvider, EmailVerificationBoundary } from './components/AuthProvider';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NetworkProvider, NetworkStatus } from './components/NetworkProvider';
import {
  PwaProvider,
  StandaloneHistoryFallback,
} from './components/PwaProvider';
import { ThemeProvider } from './components/ThemeContext';
import { PublicEntryFooter } from './components/PublicEntryFooter';
import { PosterPressFeedback } from './components/PosterPressFeedback';

// Review entry is prepared with the shell, so tapping never suspends the outgoing feed.
import ReviewDetailPage from './pages/ReviewDetailPage';
import { ReviewRouteStack } from './components/ReviewRouteStack';
import { RetainedRouteOutlet } from './components/RetainedRouteOutlet';
import { Layout } from './components/Layout';
import { useAuth } from './components/AuthProvider';
import { useRouteVisible } from './components/RouteVisibility';
import { ScrollDiagnosticRouter, useScrollDiagnosticState } from './components/ScrollDiagnostics';
import { MemberLandingBoundary } from './components/MemberLandingBoundary';

const Home = lazy(() => import('./pages/Home'));
const Landing = lazy(() => import('./pages/Landing'));
const Search = lazy(() => import('./pages/Search'));
const Profile = lazy(() => import('./pages/Profile'));
const Popular = lazy(() => import('./pages/Videos'));
const News = lazy(() => import('./pages/News'));
const Notifications = lazy(() => import('./pages/Notifications'));
const VerifyEmail = lazy(() => import('./pages/VerifyEmail'));
const Login = lazy(() => import('./pages/Login'));
const Signup = lazy(() => import('./pages/Signup'));
const CompleteProfile = lazy(() => import('./pages/CompleteProfile'));
const Welcome = lazy(() => import('./pages/Welcome'));
const Predict = lazy(() => import('./pages/Predict'));
const BoxOffice = lazy(() => import('./pages/BoxOffice'));
const BmsTracker = lazy(() => import('./pages/BmsTracker'));
const MovieDetails = lazy(() => import('./pages/MovieDetails'));
const PersonDetails = lazy(() => import('./pages/PersonDetails'));
const Compose = lazy(() => import('./pages/Compose'));
const Review = lazy(() => import('./pages/Review'));
const Reply = lazy(() => import('./pages/Reply'));
const ThemeSelection = lazy(() => import('./pages/ThemeSelection'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const Experience = lazy(() => import('./pages/Experience'));
const MovieExperience = lazy(() => import('./pages/MovieExperience'));
const CinephileLibrary = lazy(() => import('./pages/CinephileLibrary'));
const Leaderboard = lazy(() => import('./pages/Leaderboard'));
const LeaderboardApproval = lazy(() => import('./pages/LeaderboardApproval'));

function RouteFallback({ withinShell = false }: { withinShell?: boolean }) {
  if (withinShell) {
    return (
      <div className="app-route-skeleton app-content-inset mx-auto w-full max-w-3xl px-4 pt-[max(1rem,env(safe-area-inset-top))]" role="status" aria-live="polite">
        <span className="sr-only">Loading Filmee</span>
        <div className="h-9 w-32 animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />
        <div className="mt-6 space-y-4">
          {[0, 1, 2].map((item) => (
            <div key={item} className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 animate-pulse rounded-full bg-muted motion-reduce:animate-none" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="h-3 w-2/5 animate-pulse rounded-full bg-muted motion-reduce:animate-none" />
                  <div className="h-2.5 w-1/4 animate-pulse rounded-full bg-muted/70 motion-reduce:animate-none" />
                </div>
              </div>
              <div className="mt-4 h-16 animate-pulse rounded-xl bg-muted/70 motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-foreground" role="status" aria-live="polite">
      <div className="flex items-center gap-3 text-sm font-semibold text-muted-foreground">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-primary/25 border-t-primary motion-reduce:animate-none" aria-hidden="true" />
        Loading Filmee
      </div>
    </div>
  );
}

function PageReady({ name, children }: { name: string; children: ReactNode }) {
  const visible = useRouteVisible();
  useEffect(() => {
    if (!visible) return;
    window.dispatchEvent(new CustomEvent('filmee:page-ready', { detail: { page: name } }));
  }, [name, visible]);
  return children;
}

function lazyPage(name: string, node: ReactNode, withinShell = false) {
  return <PageReady name={name}>{node}</PageReady>;
}

function PublicFlow() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  useEffect(() => {
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const prepareNextStep = () => {
      if (pathname === '/login' || pathname === '/signup') {
        void import('./pages/Home').catch(() => undefined);
      } else {
        void Promise.allSettled([import('./pages/Login'), import('./pages/Signup')]);
      }
    };
    const idleWindow = window as Window & { requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number; cancelIdleCallback?: (id: number) => void };
    const timer = idleWindow.requestIdleCallback
      ? idleWindow.requestIdleCallback(prepareNextStep, { timeout: 2500 })
      : window.setTimeout(prepareNextStep, 1000);
    return () => {
      if (idleWindow.requestIdleCallback && idleWindow.cancelIdleCallback) idleWindow.cancelIdleCallback(timer);
      else window.clearTimeout(timer);
    };
  }, [pathname]);
  return <RetainedRouteOutlet key={user?.id ?? 'guest'} publicFlow fallback={<RouteFallback />} />;
}

function AppRoutes() {
  const { user } = useAuth();
  useScrollDiagnosticState('AppRoutes', () => ({ accountKey: user?.id ?? 'guest', reviewStackKey: user?.id ?? 'guest', pathname: window.location.pathname }));
  return <EmailVerificationBoundary><ReviewRouteStack key={user?.id ?? 'guest'}>{background => <MemberLandingBoundary location={background}>{location => (
    <Routes location={location}>
      <Route element={<PublicFlow />}>
      <Route path="/" element={lazyPage('landing', <Landing />)} />
      <Route path="/welcome" element={lazyPage('welcome', <Welcome />)} />
      <Route path="/login" element={lazyPage('login', <Login />)} />
      <Route path="/signup" element={lazyPage('signup', <Signup />)} />
      <Route path="/complete-profile" element={lazyPage('complete-profile', <CompleteProfile />)} />
      <Route path="/verify-email" element={lazyPage('verify-email', <VerifyEmail />)} />
      <Route path="/reset-password" element={lazyPage('reset-password', <ResetPassword />)} />
      </Route>

      <Route element={<AuthenticatedRoute />}>
        <Route element={<RetainedRouteOutlet key={user?.id ?? 'guest'} fallback={<RouteFallback />} />}>
        <Route path="/theme-selection" element={lazyPage('theme-selection', <ThemeSelection />)} />
        <Route path="/admin" element={lazyPage('admin', <AdminDashboard />)} />
        </Route>
      </Route>

      <Route element={<Layout />}>
        {/* Public profiles share the shell, but navigation is only shown to members. */}
        <Route path="/profile/:username" element={lazyPage('profile', <Profile />, true)} />
        <Route path="/user/:userId" element={lazyPage('profile', <Profile />, true)} />
        <Route path="/review/:reviewId" element={lazyPage('review-detail', <ReviewDetailPage />, true)} />
        <Route path="/box-office" element={lazyPage('box-office', <BoxOffice />, true)} />
        <Route path="/leaderboard" element={lazyPage('leaderboard', <Leaderboard />, true)} />
        <Route path="/leaderboard/approval" element={lazyPage('leaderboard-approval', <LeaderboardApproval />, true)} />
        <Route path="/bms-tracker" element={lazyPage('bms-tracker', <BmsTracker />, true)} />
        <Route path="/box-office/predict/mine" element={lazyPage('predict-mine', <Predict />, true)} />
        <Route path="/box-office/predict/manage" element={lazyPage('predict-manage', <Predict />, true)} />
        <Route path="/box-office/predict/:movieId" element={lazyPage('predict-film', <Predict />, true)} />
        <Route path="/box-office/:sourceId" element={lazyPage('box-office-detail', <BoxOffice />, true)} />
        <Route path="/movie/:id" element={lazyPage('movie', <MovieDetails />, true)} />
        <Route path="/movie/:id/experience" element={lazyPage('movie-experience', <MovieExperience />, true)} />
        <Route path="/tv/:id" element={lazyPage('show', <MovieDetails />, true)} />
        <Route path="/person/:id" element={lazyPage('person', <PersonDetails />, true)} />
        <Route path="/search" element={lazyPage('search', <Search />, true)} />

        <Route element={<AuthenticatedRoute />}>
          <Route path="/home" element={lazyPage('home', <Home />, true)} />
          <Route path="/experience" element={lazyPage('experience', <Experience />, true)} />
          <Route path="/experience/library" element={lazyPage('cinephile-library', <CinephileLibrary />, true)} />
          <Route path="/notifications" element={lazyPage('notifications', <Notifications />, true)} />
          <Route path="/profile" element={lazyPage('profile', <Profile />, true)} />
          <Route path="/popular" element={lazyPage('popular', <Popular />, true)} />
          <Route path="/videos" element={<Navigate to="/popular" replace />} />
          <Route path="/news" element={lazyPage('news', <News />, true)} />
          <Route path="/compose" element={lazyPage('compose', <Compose />, true)} />
          <Route path="/review" element={lazyPage('review', <Review />, true)} />
          {/* Backward-compatible entry point; new conversations open in-place. */}
          <Route path="/reply" element={lazyPage('reply', <Reply />, true)} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
  )}</MemberLandingBoundary>}</ReviewRouteStack></EmailVerificationBoundary>;
}

function App() {
  useScrollDiagnosticState('App', () => ({}));
  return (
    <ErrorBoundary>
      <AuthProvider>
        <NetworkProvider>
          <ThemeProvider>
            <PwaProvider>
              <Router>
                <ScrollDiagnosticRouter />
                <PosterPressFeedback />
                <StandaloneHistoryFallback />
                <AppRoutes />
                <NetworkStatus />
                <ReviewSaveStatus />
                <PublicEntryFooter />
              </Router>
            </PwaProvider>
          </ThemeProvider>
        </NetworkProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
