import type { User } from '../types';

export const PROFILE_SETUP_ROUTE = '/complete-profile';
export const needsProfileSetup = (user: User | null): boolean =>
  user?.signupProvider === 'google' && user.googleProfileSetupCompleted !== true;

export function safeAuthDestination(value: unknown): string {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')
    && !/^\/(?:login|signup|complete-profile|verify-email|reset-password)(?:[/?#]|$)/.test(value)
    ? value : '/home';
}
