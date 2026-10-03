import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { BrowserRouter as Router, Navigate, Route, Routes } from 'react-router-dom';
import { AuthenticatedRoute, AuthProvider } from './components/AuthProvider';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NetworkProvider, NetworkStatus } from './components/NetworkProvider';
import {
  PwaProvider,
  StandaloneHistoryFallback,
} from './components/PwaProvider';
import { ThemeProvider } from './components/ThemeContext';
import { TmdbAttribution } from './components/TmdbAttribution';

const Home = lazy(() => import('./pages/Home'));
const Layout = lazy(() => import('./components/Layout').then((module) => ({ default: module.Layout })));
const Landing = lazy(() => import('./pages/Landing'));
const Search = lazy(() => import('./pages/Search'));
const Profile = lazy(() => import('./pages/Profile'));
const Popular = lazy(() => import('./pages/Videos'));
const News = lazy(() => import('./pages/News'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Login = lazy(() => import('./pages/Login'));
const Signup = lazy(() => import('./pages/Signup'));
const Welcome = lazy(() => import('./pages/Welcome'));
const MovieDetails = lazy(() => import('./pages/MovieDetails'));
const PersonDetails = lazy(() => import('./pages/PersonDetails'));
const Compose = lazy(() => import('./pages/Compose'));
const Review = lazy(() => import('./pages/Review'));
const ReviewDetailPage = lazy(() => import('./pages/ReviewDetailPage'));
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
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('filmee:page-ready', { detail: { page: name } }));
  }, [name]);
  return children;
}

function lazyPage(name: string, node: ReactNode, withinShell = false) {
  return (
    <Suspense fallback={<RouteFallback withinShell={withinShell} />}>
      <PageReady name={name}>{node}</PageReady>
    </Suspense>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <NetworkProvider>
          <ThemeProvider>
            <PwaProvider>
              <Router>
                <StandaloneHistoryFallback />
                <Routes>
                  <Route path="/" element={lazyPage('landing', <Landing />)} />
                  <Route path="/welcome" element={lazyPage('welcome', <Welcome />)} />
                  <Route path="/login" element={lazyPage('login', <Login />)} />
                  <Route path="/signup" element={lazyPage('signup', <Signup />)} />
                  <Route path="/reset-password" element={lazyPage('reset-password', <ResetPassword />)} />

                  <Route element={<AuthenticatedRoute />}>
                    <Route path="/theme-selection" element={lazyPage('theme-selection', <ThemeSelection />)} />
                    <Route path="/admin" element={lazyPage('admin', <AdminDashboard />)} />
                  </Route>

                  <Route element={(
                    <Suspense fallback={<RouteFallback withinShell />}>
                      <Layout />
                    </Suspense>
                  )}>
                    {/* Public profiles share the shell, but navigation is only shown to members. */}
                    <Route path="/profile/:username" element={lazyPage('profile', <Profile />, true)} />
                    <Route path="/user/:userId" element={lazyPage('profile', <Profile />, true)} />
                    <Route path="/review/:reviewId" element={lazyPage('review-detail', <ReviewDetailPage />, true)} />
                    <Route path="/movie/:id" element={lazyPage('movie', <MovieDetails />, true)} />
                    <Route path="/movie/:id/experience" element={lazyPage('movie-experience', <MovieExperience />, true)} />
                    <Route path="/tv/:id" element={lazyPage('show', <MovieDetails />, true)} />
                    <Route path="/person/:id" element={lazyPage('person', <PersonDetails />, true)} />
                    <Route path="/search" element={lazyPage('search', <Search />, true)} />

                    <Route element={<AuthenticatedRoute />}>
                      <Route path="/home" element={lazyPage('home', <Home />, true)} />
                      <Route path="/leaderboard" element={lazyPage('leaderboard', <Leaderboard />, true)} />
                      <Route path="/leaderboard/approval" element={lazyPage('leaderboard-approval', <LeaderboardApproval />, true)} />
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
                <NetworkStatus />
                <TmdbAttribution />
              </Router>
            </PwaProvider>
          </ThemeProvider>
        </NetworkProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
