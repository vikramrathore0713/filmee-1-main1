import React from 'react';
import { FcGoogle } from 'react-icons/fc';
import { Loader2 } from 'lucide-react';

export function GoogleSignInButton({ onClick, disabled, loading, status = 'Connecting to Google…' }: {
  onClick: () => void;
  disabled: boolean;
  loading: boolean;
  status?: string;
}) {
  return (
    <div className="google-signin-block">
      <button type="button" onClick={onClick} disabled={disabled} aria-busy={loading}
        className="flex min-h-11 w-full items-center justify-center gap-3 rounded-[10px] border border-[#747775] bg-white px-4 py-2.5 text-sm font-medium text-[#1f1f1f] transition-colors hover:bg-[#f2f2f2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b8a4ff] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0910] disabled:cursor-wait disabled:opacity-60">
        {loading ? <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <FcGoogle size={20} aria-hidden="true" />}
        {loading ? status : 'Continue with Google'}
      </button>
      <div className="my-4 flex items-center gap-3 text-xs text-slate-400" aria-hidden="true">
        <span className="h-px flex-1 bg-white/15" />or with email<span className="h-px flex-1 bg-white/15" />
      </div>
    </div>
  );
}
