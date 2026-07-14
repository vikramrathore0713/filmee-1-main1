import React, { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button, Input } from "../components/ui";
import { Logo } from "../components/Logo";
import { mockDb } from "../mockDb";
import { motion } from "framer-motion";
import { ArrowLeft, CheckCircle, AlertCircle, Loader2 } from "lucide-react";
import { AuthShell } from "../components/AuthShell";
import { getUserFacingError } from "../utils/userFacingError";

export default function ResetPassword() {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const oobCode = searchParams.get("oobCode");

    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [error, setError] = useState("");
    const [success, setSuccess] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [verifying, setVerifying] = useState(true);

    useEffect(() => {
        if (!oobCode) {
            setVerifying(false);
            setError("Invalid or missing reset code.");
            return;
        }

        // Verify the code
        const verifyCode = async () => {
            try {
                await mockDb.verifyResetCode(oobCode);
                setVerifying(false);
            } catch (err: any) {
                setVerifying(false);
                setError(getUserFacingError(err, "That reset link is invalid or expired."));
            }
        };

        verifyCode();
    }, [oobCode]);

    const handleReset = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");

        if (newPassword !== confirmPassword) {
            setError("Passwords do not match");
            return;
        }

        if (newPassword.length < 6) {
            setError("Password must be at least 6 characters");
            return;
        }

        setIsLoading(true);

        try {
            if (!oobCode) throw new Error("Missing reset code");
            await mockDb.confirmPasswordReset(oobCode, newPassword);
            setSuccess(true);
            setTimeout(() => {
                navigate("/login");
            }, 3000);
        } catch (err: any) {
            setError(getUserFacingError(err, "We could not reset your password. Please try again."));
        } finally {
            setIsLoading(false);
        }
    };

    if (verifying) {
        return (
            <AuthShell className="flex items-start justify-center px-5 pt-[max(6rem,calc(env(safe-area-inset-top)+4rem))] text-foreground sm:items-center sm:pt-0">
                <div className="w-full max-w-sm border-t border-slate-700/70 pt-6" role="status" aria-live="polite">
                    <Logo size="h-9" className="text-base text-white" />
                    <Loader2 className="mt-10 h-5 w-5 animate-spin text-purple-400" aria-hidden="true" />
                    <p className="mt-4 text-sm text-white/50">Verifying your reset link…</p>
                </div>
            </AuthShell>
        );
    }

    return (
        <AuthShell className="px-5 text-foreground sm:px-8 lg:flex lg:items-center">
            <div className="absolute left-3 top-3 sm:left-5 sm:top-5">
                <Button variant="ghost" onClick={() => navigate('/login')} className="h-9 gap-2 rounded-lg border border-slate-700 !bg-[#0d1628] px-3 text-xs text-slate-300 hover:!bg-[#13203a] hover:text-white" aria-label="Back to login">
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to login
                </Button>
            </div>

            <motion.main
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                className="mx-auto w-full max-w-md pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(5rem,calc(env(safe-area-inset-top)+4rem))] lg:py-20"
            >
                <Logo size="h-8 sm:h-9" className="text-base text-white sm:text-lg" />
                <section className="mt-[clamp(1.25rem,3.5vh,2rem)] border-t border-slate-700/70 pt-[clamp(1.25rem,3.5vh,2rem)]" aria-labelledby="reset-heading">
                    {success ? (
                        <div role="status" aria-live="polite">
                            <CheckCircle className="h-7 w-7 text-green-400" aria-hidden="true" />
                            <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.2em] text-green-300/70 sm:text-[11px]">Complete</p>
                            <h1 id="reset-heading" className="mt-2 text-[clamp(2.25rem,6vw,3.5rem)] font-black leading-none tracking-[-0.05em] text-white">Password updated.</h1>
                            <p className="mt-3 text-sm leading-5 text-slate-400">
                                You can now sign in with your new password. We’ll redirect you shortly.
                            </p>
                            <Button onClick={() => navigate('/login')} className="mt-6 h-11 w-full rounded-xl border border-purple-400/40 !bg-gradient-to-r !from-purple-600 !to-blue-600 text-sm font-bold text-white hover:brightness-110">Continue to sign in</Button>
                        </div>
                    ) : (
                        <>
                            <div className="h-0.5 w-9 bg-purple-500" aria-hidden="true" />
                            <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400 sm:text-[11px]">Account security</p>
                            <h1 id="reset-heading" className="mt-2 text-[clamp(2.25rem,6vw,3.5rem)] font-black leading-none tracking-[-0.05em] text-white">Choose a new password.</h1>
                            <p className="mt-2 text-[13px] leading-5 text-slate-400 sm:mt-3 sm:text-sm">Use at least six characters.</p>

                            <form onSubmit={handleReset} className="mt-5 space-y-4 sm:mt-6">
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <label htmlFor="new-password" className="text-xs font-semibold text-slate-300">New password</label>
                                        <span className="text-[11px] text-slate-500">6+ characters</span>
                                    </div>
                                    <Input id="new-password" type="password" autoComplete="new-password" placeholder="Enter a new password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="h-11 rounded-lg border-slate-700 !bg-[#0d1628] text-base text-white placeholder:text-slate-600" required />
                                </div>
                                <div className="space-y-2">
                                    <label htmlFor="confirm-password" className="block text-xs font-semibold text-slate-300">Confirm password</label>
                                    <Input id="confirm-password" type="password" autoComplete="new-password" placeholder="Enter it again" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="h-11 rounded-lg border-slate-700 !bg-[#0d1628] text-base text-white placeholder:text-slate-600" required />
                                </div>

                                {error && (
                                    <div role="alert" className="flex items-start gap-2.5 border-l-2 border-red-400 bg-red-400/8 px-4 py-3 text-sm text-red-200">
                                        <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
                                        {error}
                                    </div>
                                )}

                                <Button type="submit" className="h-11 w-full rounded-xl border border-purple-400/40 !bg-gradient-to-r !from-purple-600 !to-blue-600 text-sm font-bold text-white hover:brightness-110" disabled={isLoading || !!error && error.includes("Invalid or missing")} aria-busy={isLoading}>
                                    {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                                    {isLoading ? "Updating" : "Update password"}
                                </Button>
                            </form>
                        </>
                    )}
                </section>
            </motion.main>
        </AuthShell>
    );
}
