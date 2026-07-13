import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthenticatedRoute, AuthProvider } from './components/AuthProvider';
import { ThemeProvider } from './components/ThemeContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { TmdbAttribution } from './components/TmdbAttribution';

const Home = lazy(() => import('./pages/Home'));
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
const Reply = lazy(() => import('./pages/Reply'));
const ThemeSelection = lazy(() => import('./pages/ThemeSelection'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));

function RouteFallback() {
  return (
    <div
      className="grid min-h-dvh place-items-center bg-background px-6 text-foreground"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-3 text-sm font-semibold text-muted-foreground">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-primary/25 border-t-primary motion-reduce:animate-none" aria-hidden="true" />
        Loading Filmee
      </div>
    </div>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ThemeProvider>
          <Router>
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                <Route path="/" element={<Landing />} />
                <Route path="/welcome" element={<Welcome />} />
                <Route path="/login" element={<Login />} />
                <Route path="/signup" element={<Signup />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route path="/admin" element={<AdminDashboard />} />

                <Route element={<AuthenticatedRoute />}>
                  <Route path="/theme-selection" element={<ThemeSelection />} />
                </Route>

                <Route element={<Layout />}>
                  {/* Public profiles share the shell, but navigation is only shown to members. */}
                  <Route path="/profile/:username" element={<Profile />} />

                  <Route element={<AuthenticatedRoute />}>
                    <Route path="/home" element={<Home />} />
                    <Route path="/search" element={<Search />} />
                    <Route path="/notifications" element={<Notifications />} />
                    <Route path="/profile" element={<Profile />} />
                    <Route path="/popular" element={<Popular />} />
                    <Route path="/videos" element={<Navigate to="/popular" replace />} />
                    <Route path="/news" element={<News />} />
                    <Route path="/compose" element={<Compose />} />
                    <Route path="/review" element={<Review />} />
                    {/* Backward-compatible entry point; new conversations open in-place. */}
                    <Route path="/reply" element={<Reply />} />
                  </Route>
                </Route>

                <Route path="/movie/:id" element={<MovieDetails />} />
                <Route path="/tv/:id" element={<MovieDetails />} />
                <Route path="/person/:id" element={<PersonDetails />} />
                <Route path="*" element={<Navigate to="/" />} />
              </Routes>
            </Suspense>
            <TmdbAttribution />
          </Router>
        </ThemeProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
