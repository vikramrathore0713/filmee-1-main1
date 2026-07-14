import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../components/ui";
import { Logo } from "../components/Logo";
import { motion } from "framer-motion";
import { TermsModal } from "../components/TermsModal";
import { PrivacyModal } from "../components/PrivacyModal";
import { ArrowRight } from "lucide-react";
import { getCurrentMovieShowcase } from "../services/movieCatalogService";

const getResponsiveTmdbArtwork = (url: string) =>
    url.replace(/\/t\/p\/(?:w\d+|original)\//, "/t/p/w1280/");

export default function Welcome() {
    const navigate = useNavigate();
    const [showTerms, setShowTerms] = useState(false);
    const [showPrivacy, setShowPrivacy] = useState(false);
    const [artworkUrl, setArtworkUrl] = useState("");

    useEffect(() => {
        const controller = new AbortController();

        getCurrentMovieShowcase({ signal: controller.signal })
            .then((movies) => {
                const currentBackdrop = movies.find((movie) => movie.backdrop)?.backdrop;
                if (currentBackdrop) setArtworkUrl(getResponsiveTmdbArtwork(currentBackdrop));
            })
            .catch(() => {
                // The owned gradient below remains usable when live artwork is unavailable.
            });

        return () => controller.abort();
    }, []);

    return (
        <div className="dark flex min-h-dvh flex-col overflow-x-hidden bg-[#080d18] text-foreground md:flex-row">
            {/* Left Side - Banner Image (Desktop) */}
            <section className="relative flex h-[28dvh] min-h-40 shrink-0 overflow-hidden bg-[#080d18] md:sticky md:top-0 md:h-dvh md:min-h-dvh md:w-[55%]" aria-label="Filmee introduction">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_24%_24%,rgba(124,92,246,0.3),transparent_38%),linear-gradient(145deg,#111a2c,#080d18_72%)]" />
                {artworkUrl ? (
                    <img
                        src={artworkUrl}
                        alt=""
                        width="1280"
                        height="720"
                        decoding="async"
                        fetchPriority="high"
                        className="absolute inset-0 h-full w-full object-cover object-center"
                        aria-hidden="true"
                    />
                ) : null}
                <div className="absolute inset-0 bg-gradient-to-b from-[#080d18]/20 via-[#080d18]/10 to-[#080d18] md:bg-gradient-to-r md:from-[#080d18]/15 md:via-[#080d18]/10 md:to-[#080d18]/80" />

                <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                    className="relative z-10 flex w-full flex-col justify-between p-[clamp(1.25rem,4vw,3rem)] text-white"
                >
                    <Logo size="h-8 sm:h-10" className="text-base text-white sm:text-lg" />

                    <div className="hidden max-w-xl md:block">
                        <div className="mb-6 h-0.5 w-10 bg-gradient-to-r from-purple-500 to-cyan-400" />
                        <h2 className="text-4xl font-bold leading-[1.06] tracking-[-0.045em] lg:text-6xl">
                            Your film life, in good company.
                        </h2>
                        <p className="mt-5 max-w-md text-base leading-7 text-white/65">
                            Keep track of what you watch. Say what you think. Find people worth listening to.
                        </p>
                    </div>
                </motion.div>
            </section>

            {/* Right Side - Actions */}
            <main className="flex min-h-0 flex-1 items-center border-t border-slate-700/70 bg-[#080d18] px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[clamp(1.25rem,3vh,3rem)] sm:px-9 md:min-h-dvh md:border-l md:border-t-0 md:px-12 lg:px-16">
                <motion.div
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.45, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
                    className="mx-auto w-full max-w-md"
                >
                    <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400 sm:text-[11px]">Start here</p>
                    <h1 className="mt-2 text-[clamp(2.1rem,5vw,3.5rem)] font-bold leading-[1.03] tracking-[-0.045em] text-white sm:mt-3">
                        Make your watching count.
                    </h1>
                    <p className="mt-3 text-[clamp(0.8rem,1.4vw,1rem)] leading-5 text-slate-400 sm:mt-4 sm:leading-6">
                        Create a record of the films you love, dislike, recommend, and keep thinking about.
                    </p>

                    <ol className="mt-6 border-y border-slate-700/70 text-sm text-slate-300 [@media(max-height:720px)]:hidden md:mt-7">
                        {['Log what you watch', 'Write honest reviews', 'Follow people with good taste'].map((item, index) => (
                            <li key={item} className="flex items-center gap-4 border-b border-slate-700/70 py-2.5 last:border-b-0 md:py-3">
                                <span className="w-5 text-xs tabular-nums text-slate-500">0{index + 1}</span>
                                {item}
                            </li>
                        ))}
                    </ol>

                    <div className="mt-5 space-y-2.5 md:mt-7">
                        <Button onClick={() => navigate('/signup')} className="group h-11 w-full rounded-xl border border-purple-400/40 !bg-gradient-to-r !from-purple-600 !to-blue-600 text-sm font-bold text-white hover:brightness-110 md:h-12">
                            Create an account
                            <ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                        </Button>
                        <button
                            type="button"
                            onClick={() => navigate('/login')}
                            className="pressable inline-flex h-11 w-full items-center justify-center rounded-xl border border-slate-500/80 bg-[#17243c] text-sm font-bold text-white shadow-[0_10px_30px_rgba(3,8,20,0.32)] transition-colors hover:border-blue-300/70 hover:bg-[#213354] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-400/25 md:h-12"
                        >
                            Sign in
                        </button>
                    </div>

                    <p className="mt-4 text-[10px] leading-4 text-slate-500 sm:text-[11px] sm:leading-5 md:mt-5">
                        By creating an account, you agree to our{' '}
                        <button type="button" onClick={() => setShowTerms(true)} className="text-slate-300 underline underline-offset-4 hover:text-white" aria-haspopup="dialog">Terms</button>{' '}
                        and{' '}
                        <button type="button" onClick={() => setShowPrivacy(true)} className="text-slate-300 underline underline-offset-4 hover:text-white" aria-haspopup="dialog">Privacy Policy</button>.
                    </p>
                </motion.div>
            </main>

            <TermsModal isOpen={showTerms} onClose={() => setShowTerms(false)} />
            <PrivacyModal isOpen={showPrivacy} onClose={() => setShowPrivacy(false)} />
        </div>
    );
}
