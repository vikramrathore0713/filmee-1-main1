import { useEffect, useState, type MutableRefObject } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { mockDb } from '../mockDb';
import { confirmPredictAuthentication, predictAuthDestination } from './predictDraft';
import { confirmInterestAuthentication, interestAuthDestination } from './interestIntent';
import { getUserFacingError } from './userFacingError';
import { loadGoogleIdentity } from '../services/googleIdentityService';
import { needsProfileSetup, PROFILE_SETUP_ROUTE, safeAuthDestination } from './profileSetup';

export function useGoogleSignIn(requestPending: MutableRefObject<boolean>, setBusy: (busy: boolean) => void, setError: (error: string) => void) {
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => { void loadGoogleIdentity().catch(() => {}); }, []);

  const signIn = async () => {
    if (requestPending.current) return;
    requestPending.current = true;
    setBusy(true);
    setLoading(true);
    setError('');
    try {
      const user = await mockDb.loginWithGoogle();
      const routeState = location.state as { from?: unknown; returnTo?: unknown } | null;
      const requested = routeState?.from ?? routeState?.returnTo ?? predictAuthDestination() ?? interestAuthDestination();
      const destination = safeAuthDestination(requested);
      if (needsProfileSetup(user)) {
        navigate(PROFILE_SETUP_ROUTE, { replace: true, state: { returnTo: destination } });
        return;
      }
      confirmPredictAuthentication();
      confirmInterestAuthentication(user.id);
      navigate(destination, { replace: true });
    } catch (failure) {
      setError(getUserFacingError(failure, 'We could not sign you in with Google. Please try again.'));
    } finally {
      requestPending.current = false;
      setBusy(false);
      setLoading(false);
    }
  };

  return { signIn, loading };
}
