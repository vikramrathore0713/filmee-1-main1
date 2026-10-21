type ErrorWithCode = { code?: unknown };

/** Keep provider and SDK internals out of customer-facing recovery messages. */
export function getUserFacingError(error: unknown, fallback: string): string {
    const code = typeof (error as ErrorWithCode | null)?.code === 'string'
        ? String((error as ErrorWithCode).code).toLowerCase()
        : '';

    if (code === 'media/unsupported-type') return 'Choose a JPG, PNG, WebP or GIF photo.';
    if (code === 'media/too-large') return 'Choose a smaller photo, up to 10 MB.';
    if (code === 'media/hd-too-large') return 'This photo is too large to save clearly. Export a smaller copy and try again.';
    if (code === 'media/invalid-image') return 'We could not read this photo. Choose another image.';

    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return 'Google sign-in was cancelled. Try again when you’re ready.';
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') return 'Allow popups and try again, or open Filmee in your browser to continue with Google.';
    if (code === 'google/password-account' || code === 'auth/account-exists-with-different-credential') return 'This account uses an existing sign-in method. Log in with your Filmee username or email and password.';
    if (code === 'google/sdk-loading') return 'Google sign-in is still loading. Please try Continue with Google again in a moment.';
    if (code === 'google/sdk-unavailable') return 'Google sign-in could not load. Check your connection, then try again.';
    if (code === 'google/authorization-failed') return 'Google could not authorize sign-in. Please try again.';
    if (code === 'google/profile-incomplete') return 'We could not finish setting up your Filmee profile. Check your connection and try Continue with Google again.';
    if (code === 'google/email-missing' || code === 'google/email-permission-required') return 'Filmee needs your Google email to continue. Click Continue with Google again to review permissions, then allow access to your email address.';
    if (code === 'google/account-email-missing') return 'We could not confirm your account’s email address. Please try signing in with Google again.';
    if (code === 'google/email-unverified') return 'Google has not verified this email address. Verify it with Google, then try again.';
    if (code === 'google/identity-incomplete') return 'Google did not return your account details. Please try signing in with Google again.';
    if (code === 'google/deletion-pending') return 'This account is being deleted. Sign in to your existing account to continue.';
    if (code === 'google/account-unavailable') return 'We could not open this account. Try again or contact Filmee support.';
    if (code === 'auth/session-changed') return 'Your sign-in session changed. Please try again.';
    if (code === 'auth/user-mismatch') return 'Choose the same Google account you use for Filmee, then try again.';
    if (code === 'profile/invalid-name') return 'Enter a profile name with 1–60 characters.';
    if (code === 'profile/invalid-username') return 'Choose a username with 3–30 letters, numbers, or underscores.';
    if (code === 'signup/username-taken') return 'That username is taken. Please choose another.';
    if (code === 'auth/operation-not-allowed' || code === 'auth/unauthorized-domain') return 'Google sign-in is not available here yet. Please use your Filmee username or email and password if you already have an account.';

    if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found')) {
        return 'That email or password does not match an account.';
    }
    if (code.includes('email-already-in-use')) return 'An account already uses that email.';
    if (code.includes('invalid-email')) return 'Enter a valid email address.';
    if (code.includes('weak-password')) return 'Choose a stronger password with at least six characters.';
    if (code.includes('too-many-requests')) return 'Too many attempts. Wait a moment, then try again.';
    if (code.includes('network-request-failed') || code.includes('unavailable')) {
        return 'Check your connection, then try again.';
    }
    if (code.includes('unauthenticated')) return 'For security, sign in again before continuing.';
    if ((error as { details?: { reason?: string } } | null)?.details?.reason === 'requires-recent-login') return 'For security, sign in again before continuing.';
    if (code.includes('requires-recent-login')) return 'For security, sign in again before continuing.';
    if (code === 'functions/not-found') return 'Account deletion is temporarily unavailable. Your account has not been deleted. Please try again later.';
    if (code.includes('permission-denied') || code.includes('unauthorized')) {
        return 'Your account does not have permission to do that.';
    }

    return fallback;
}
