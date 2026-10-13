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
