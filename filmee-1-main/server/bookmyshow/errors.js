// Public diagnostics use controlled codes, never upstream messages or URLs
// (TMDB URLs include the server API key).
export class LookupError extends Error {
    constructor(reason) { super(reason); this.reason = reason; }
}

export function stageError(error, stage) {
    if (error instanceof LookupError) return error;
    if(/^(?:source|extractor)_http_\d{3}$/.test(error?.reason || ''))return Object.assign(new LookupError(error.reason),{retryAfterMs:error.retryAfterMs||0});
    return new LookupError(`${stage}_${error?.name === 'AbortError' || error?.name === 'TimeoutError' ? 'timeout' : 'request_failed'}`);
}
