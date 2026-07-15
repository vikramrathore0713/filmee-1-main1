import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Moon, Sun, Check, Loader2 } from "lucide-react";
import { useTheme } from "../components/ThemeContext";
import { Logo } from "../components/Logo";

export default function ThemeSelection() {
    const navigate = useNavigate();
    const { setTheme } = useTheme();
    const [selectedTheme, setSelectedTheme] = useState<'dark' | 'light' | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [saveError, setSaveError] = useState("");

    const handleThemeSelect = async (theme: 'dark' | 'light') => {
        setSelectedTheme(theme);
        setIsLoading(true);
        setSaveError("");

        try {
            // Update global theme context (handles local storage + backend sync)
            await setTheme(theme);

            navigate("/home", { replace: true });
        } catch (error) {
            console.error("Failed to save theme preference:", error);
            setSaveError("We couldn't save that preference. Please try again.");
            setIsLoading(false);
        }
    };

    const themes = [
        { key: 'dark' as const, title: 'Dark', note: 'Low-light and focused', icon: Moon },
        { key: 'light' as const, title: 'Light', note: 'Bright and clear', icon: Sun },
    ];

    return (
        <div className="dark min-h-screen min-h-[100dvh] overflow-x-hidden overflow-y-auto bg-[#080d18] text-foreground">
            <header className="flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center border-b border-slate-700/70 px-5 pt-[env(safe-area-inset-top)] sm:h-[calc(4rem+env(safe-area-inset-top))] sm:px-8">
                <Logo size="h-8 sm:h-9" className="text-base text-white sm:text-lg" />
            </header>

            <motion.main initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="mx-auto flex min-h-[calc(100dvh-3.5rem-env(safe-area-inset-top))] w-full max-w-5xl flex-col px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[clamp(1rem,3vh,2.5rem)] sm:min-h-[calc(100dvh-4rem-env(safe-area-inset-top))] sm:px-8 sm:pb-[max(2.5rem,env(safe-area-inset-bottom))]">
                <div className="h-0.5 w-9 shrink-0 bg-gradient-to-r from-purple-500 to-cyan-400" aria-hidden="true" />
                <p className="mt-3 shrink-0 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400 sm:mt-4 sm:text-[11px]">Display preference</p>
                <h1 className="mt-2 max-w-3xl shrink-0 text-[clamp(2rem,5.5vw,4rem)] font-black leading-[0.98] tracking-[-0.05em] text-white">
                    Choose how Filmee looks.
                </h1>
                <p className="mt-2 max-w-xl shrink-0 text-xs leading-5 text-slate-400 sm:mt-3 sm:text-sm">You can change this later in profile settings.</p>

                <div className="mt-4 grid shrink-0 grid-cols-2 gap-3 sm:mt-6 sm:gap-5">
                    {themes.map(({ key, title, note, icon: Icon }) => {
                        const selected = selectedTheme === key;
                        const isDarkPreview = key === 'dark';
                        return (
                            <motion.button key={key} type="button" whileTap={isLoading ? undefined : { scale: 0.99 }} onClick={() => handleThemeSelect(key)} disabled={isLoading} aria-pressed={selected} aria-label={`Choose ${title.toLowerCase()} mode`} className={`overflow-hidden rounded-xl border text-left transition-colors focus-visible:outline-none sm:rounded-2xl ${selected ? 'border-purple-500' : 'border-slate-700 hover:border-slate-500'} ${isLoading ? 'cursor-wait opacity-55' : ''}`}>
                                <div className={`aspect-[16/9] p-2 sm:p-4 lg:p-5 ${isDarkPreview ? 'bg-[#0d1628]' : 'bg-[#e8edf7]'}`}>
                                    <div className={`flex h-full flex-col rounded-lg border p-2 sm:rounded-xl sm:p-4 ${isDarkPreview ? 'border-slate-700 bg-[#080d18]' : 'border-slate-300 bg-white'}`}>
                                        <div className={`flex items-center justify-between border-b pb-3 ${isDarkPreview ? 'border-white/10' : 'border-black/10'}`}>
                                            <span className={`h-2.5 w-16 ${isDarkPreview ? 'bg-white/70' : 'bg-black/75'}`} />
                                            <span className="h-2.5 w-2.5 bg-purple-500" />
                                        </div>
                                        <div className="mt-2 grid flex-1 grid-cols-[2.25rem_1fr] gap-2 sm:mt-4 sm:grid-cols-[4.25rem_1fr] sm:gap-4">
                                            <div className="rounded-lg bg-gradient-to-br from-purple-600 via-blue-500 to-cyan-400" />
                                            <div className="space-y-2 pt-1">
                                                <span className={`block h-3 w-4/5 ${isDarkPreview ? 'bg-white/75' : 'bg-black/75'}`} />
                                                <span className={`block h-2 w-2/5 ${isDarkPreview ? 'bg-white/20' : 'bg-black/20'}`} />
                                                <span className={`mt-5 block h-2 w-full ${isDarkPreview ? 'bg-white/10' : 'bg-black/10'}`} />
                                                <span className={`block h-2 w-4/5 ${isDarkPreview ? 'bg-white/10' : 'bg-black/10'}`} />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                                <div className="flex items-center justify-between border-t border-slate-700 bg-[#0d1628] p-3 sm:p-5">
                                    <div className="flex items-center gap-2 sm:gap-3">
                                        <Icon className="h-4 w-4 text-slate-300 sm:h-5 sm:w-5" aria-hidden="true" />
                                        <div><h2 className="text-sm font-bold text-white sm:text-base">{title}</h2><p className="mt-0.5 hidden text-xs text-slate-400 sm:block">{note}</p></div>
                                    </div>
                                    <span className={`flex h-6 w-6 items-center justify-center border ${selected ? 'border-purple-500 bg-purple-600 text-white' : 'border-white/25 text-transparent'}`}><Check className="h-3.5 w-3.5" aria-hidden="true" /></span>
                                </div>
                            </motion.button>
                        );
                    })}
                </div>

                <div className="mt-3 flex min-h-5 shrink-0 items-center gap-2 text-xs text-slate-400 sm:mt-5 sm:text-sm" role="status" aria-live="polite">
                    {!isLoading && saveError && <span className="text-red-300">{saveError}</span>}
                    {isLoading && <><Loader2 className="h-4 w-4 animate-spin text-purple-400" aria-hidden="true" /> Applying theme…</>}
                </div>
                <button
                    type="button"
                    onClick={() => navigate('/home', { replace: true })}
                    disabled={isLoading}
                    className="mt-2 min-h-11 self-start rounded-xl px-3 text-sm font-bold text-slate-300 hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 disabled:opacity-50"
                >
                    Keep current theme
                </button>
            </motion.main>
        </div>
    );
}
