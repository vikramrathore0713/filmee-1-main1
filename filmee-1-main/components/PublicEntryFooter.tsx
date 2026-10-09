import React from 'react';
import { useLocation } from 'react-router-dom';
import { PrivacyModal } from './PrivacyModal';
import { TermsModal } from './TermsModal';

export function PublicEntryFooter() {
  const location = useLocation();
  const [showPrivacy, setShowPrivacy] = React.useState(false);
  const [showTerms, setShowTerms] = React.useState(false);
  const showsLegal = location.pathname === '/' || location.pathname === '/login';

  if (!showsLegal) return null;

  return (
    <footer
      className="public-entry-footer dark relative z-10 bg-[#0b0a0f] px-4 pb-[env(safe-area-inset-bottom)] pt-0.5 text-center"
      aria-label="Legal information"
    >
      <div className="public-entry-footer__content mx-auto flex max-w-3xl flex-wrap items-center justify-center gap-x-3 text-[10px] leading-4 text-slate-500 sm:text-[11px]">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setShowPrivacy(true)} aria-haspopup="dialog" className="inline-flex min-h-11 shrink-0 items-center rounded-full px-2 text-[11px] font-medium text-slate-400 transition-colors hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400">
            Privacy Policy
          </button>
          {location.pathname === '/login' && <span className="public-entry-footer__separator" aria-hidden="true">|</span>}
          <button type="button" onClick={() => setShowTerms(true)} aria-haspopup="dialog" className="inline-flex min-h-11 shrink-0 items-center rounded-full px-2 text-[11px] font-medium text-slate-400 transition-colors hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400">
            Terms of Service
          </button>
        </div>
      </div>
      <PrivacyModal isOpen={showPrivacy} onClose={() => setShowPrivacy(false)} />
      <TermsModal isOpen={showTerms} onClose={() => setShowTerms(false)} />
    </footer>
  );
}
