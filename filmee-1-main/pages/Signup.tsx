import {predictAuthDestination,cancelPredictIntent,confirmPredictAuthentication} from '../utils/predictDraft';
import {interestAuthDestination,cancelInterestIntent,confirmInterestAuthentication} from '../utils/interestIntent';
import { navigateBackOrHome } from '../utils/navigation';
import React, { useState, useRef } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { Button, Input, Textarea } from "../components/ui";
import { Logo } from "../components/Logo";
import { mockDb } from "../mockDb";
import { ImageCropperModal } from "../components/ImageCropperModal";
import { motion } from "framer-motion";
import { ArrowLeft, Camera, Upload, Loader2, CheckCircle, Eye, EyeOff, XCircle } from "lucide-react";
import { AuthShell } from "../components/AuthShell";
import { getUserFacingError } from "../utils/userFacingError";
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { useGoogleSignIn } from '../utils/useGoogleSignIn';

export default function Signup() {
    const navigate = useNavigate();
    const location=useLocation();
    const returnFromSignup=()=>{const target=predictAuthDestination();if(target){cancelPredictIntent();navigate(target,{replace:true});}else {const interestReturn=interestAuthDestination();if(interestReturn){cancelInterestIntent();navigate(interestReturn,{replace:true});}else navigateBackOrHome(navigate,'/');}};
    const [step, setStep] = useState(1);
    const [formData, setFormData] = useState({
        displayName: "",
        username: "",
        email: "",
        password: "",
        bio: "",
        profileImageUrl: ""
    });
    const [previewImage, setPreviewImage] = useState<string>("");
    const [error, setError] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [isCropperOpen, setIsCropperOpen] = useState(false);
    const [selectedImageForCrop, setSelectedImageForCrop] = useState<string | null>(null);
    const [showPassword, setShowPassword] = useState(false);

    // Username validation state
    const [isCheckingUsername, setIsCheckingUsername] = useState(false);
    const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);
    const [usernameMessage, setUsernameMessage] = useState('');

    const fileInputRef = useRef<HTMLInputElement>(null);
    const usernameCheckRequestRef = useRef(0);
    const requestPendingRef = useRef(false);
    const google = useGoogleSignIn(requestPendingRef, setIsLoading, setError);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const value = e.target.name === "username"
            ? e.target.value.toLowerCase().replace(/^@/, "")
            : e.target.value;
        setFormData((current) => ({ ...current, [e.target.name]: value }));
        if (error) setError("");
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            if (file.size > 5 * 1024 * 1024) { // 5MB limit
                setError("Image size should be less than 5MB");
                return;
            }

            const reader = new FileReader();
            reader.onloadend = () => {
                const result = reader.result as string;
                setSelectedImageForCrop(result);
                setIsCropperOpen(true);
                setError("");
            };
            reader.readAsDataURL(file);
        }
        // Reset input
        if (e.target) e.target.value = '';
    };

    const handleCropComplete = async (blob: Blob) => {
        // Convert blob to base64 for preview and upload (mockDb.register handles the upload if we pass a data url or we might need to upload here if register expects a URL)
        // Checking mockDb.register implementation (usually it takes object). 
        // If register expects a generic object, passing the huge base64 might be okay for a mock, but ideally we upload it first? 
        // Wait, looking at handleSignup: await mockDb.register(formData);
        // And looking at Profile.tsx, it uploads first. 
        // Forsignup, typically we might upload after user clicks signup? 
        // The original code was: setFormData(prev => ({ ...prev, profileImageUrl: result })); where result was base64 from FileReader.
        // So I should stick to that pattern for now to avoid touching backend logic as requested.

        const reader = new FileReader();
        reader.onloadend = () => {
            const base64data = reader.result as string;
            setPreviewImage(base64data);
            setFormData(prev => ({ ...prev, profileImageUrl: base64data }));
            setIsCropperOpen(false);
            setSelectedImageForCrop(null);
        };
        reader.readAsDataURL(blob);
    };

    // Debounced username check
    React.useEffect(() => {
        const requestId = ++usernameCheckRequestRef.current;
        let isActive = true;

        const checkUsername = async () => {
            const username = formData.username.trim().toLowerCase();
            if (!username) {
                setIsCheckingUsername(false);
                setUsernameAvailable(null);
                setUsernameMessage('');
                return;
            }

            if (username.length < 3 || !/^[a-zA-Z0-9_]+$/.test(username)) {
                setIsCheckingUsername(false);
                setUsernameAvailable(false);
                setUsernameMessage('Use 3+ letters, numbers, or underscores');
                return;
            }

            try {
                const isTaken = await mockDb.isUsernameTaken(username);
                if (!isActive || requestId !== usernameCheckRequestRef.current) return;
                if (isTaken) {
                    setUsernameAvailable(false);
                    setUsernameMessage('Username is already taken');
                } else {
                    setUsernameAvailable(true);
                    setUsernameMessage('Username is available');
                }
            } catch (err) {
                if (!isActive || requestId !== usernameCheckRequestRef.current) return;
                console.error("Failed to check username", err);
                setUsernameAvailable(null);
                setUsernameMessage('Could not verify this username. Try again.');
            } finally {
                if (isActive && requestId === usernameCheckRequestRef.current) {
                    setIsCheckingUsername(false);
                }
            }
        };

        if (formData.username.trim()) setIsCheckingUsername(true);
        const timeoutId = setTimeout(checkUsername, 500);
        return () => {
            isActive = false;
            clearTimeout(timeoutId);
        };
    }, [formData.username]);

    const handleNext = async (e: React.FormEvent) => {
        e.preventDefault();
        if (requestPendingRef.current) return;
        if (step === 1) {
            const displayName = formData.displayName.trim();
            const email = formData.email.trim().toLowerCase();

            if (!displayName || !email || !formData.password) {
                setError("Please fill in all fields");
                return;
            }
            if (!/^\S+@\S+\.\S+$/.test(email)) {
                setError("Please enter a valid email address");
                return;
            }
            if (formData.password.length < 6) {
                setError("Password must be at least 6 characters");
                return;
            }

            requestPendingRef.current = true;
            setIsLoading(true);
            try {
                // Firebase Auth checks uniqueness when the account is created.
                // A leftover Firestore profile is not an active login account.
                // Auto-generate initial username based on name
                const usernameStem = displayName.toLowerCase().replace(/[^a-z0-9_]/g, '') || 'moviefan';
                const suggestedUsername = `${usernameStem}${Math.floor(100 + Math.random() * 900)}`;
                setFormData(prev => ({
                    ...prev,
                    displayName,
                    email,
                    username: prev.username || suggestedUsername,
                }));
                setError("");
                setStep(2);
            } catch (err) {
                console.error("Error preparing signup", err);
                setError("Failed to validate email. Please try again.");
            } finally {
                requestPendingRef.current = false;
                setIsLoading(false);
            }
        } else {
            await handleSignup();
        }
    };

    const handleSignup = async () => {
        if (requestPendingRef.current) return;
        requestPendingRef.current = true;
        setError("");
        setIsLoading(true);
        try {
            const username = formData.username.trim().toLowerCase();
            if (username.length < 3 || !/^[a-z0-9_]+$/.test(username)) {
                setUsernameAvailable(false);
                setUsernameMessage('Use 3+ letters, numbers, or underscores');
                setError("Choose a valid username before continuing");
                return;
            }

            // register performs the authoritative username lookup. Repeating it
            // here adds another network round trip after the live availability check.
            await mockDb.register({
                ...formData,
                displayName: formData.displayName.trim(),
                email: formData.email.trim().toLowerCase(),
                username,
            });
            confirmPredictAuthentication();
            confirmInterestAuthentication(mockDb.currentUser?.id);
            navigate("/verify-email", { replace: true });
        } catch (err: any) {
            console.error("Signup error:", err);
            if (err.code === 'signup/username-taken') {
                setUsernameAvailable(false);
                setUsernameMessage('Username is already taken');
                setError('That username was just taken. Please choose another.');
            } else if (err.code === 'auth/email-already-in-use') {
                setError("This email is already registered. Please log in instead.");
            } else if (err.code === 'auth/invalid-email') {
                setError("Please enter a valid email address.");
            } else if (err.code === 'auth/weak-password') {
                setError("Password should be at least 6 characters.");
            } else {
                setError(getUserFacingError(err, "We could not create your account. Please try again."));
            }
        } finally {
            requestPendingRef.current = false;
            setIsLoading(false);
        }
    };

    return (
        <AuthShell className="px-5 text-foreground sm:px-8">
            <div className="absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] z-20 sm:left-5 sm:top-[max(1.25rem,env(safe-area-inset-top))]">
                <Button variant="ghost" onClick={() => step === 1 ? returnFromSignup() : setStep(1)} className="h-11 gap-2 rounded-lg border border-slate-700 !bg-[#0d1628] px-3 text-xs text-slate-300 hover:!bg-[#13203a] hover:text-white" aria-label={step === 1 ? "Back to landing page" : "Back to account details"}>
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
                </Button>
            </div>

            <motion.main key={step} initial={false} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8 }} transition={{ duration: 0.3 }} className="mx-auto flex w-full max-w-lg flex-col pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(4rem,calc(env(safe-area-inset-top)+3.5rem))] sm:pb-8 sm:pt-20 lg:min-h-screen lg:min-h-[100svh] lg:justify-center lg:py-20">
                <Logo size="h-8 sm:h-9" className="shrink-0 text-base text-white sm:text-lg" />

                <div className="mt-4 flex flex-1 flex-col border-t border-slate-700/70 pt-4 sm:mt-5 sm:pt-5">
                    <div className="flex shrink-0 items-center justify-between text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400 sm:text-[11px]">
                        <span>{step === 1 ? 'Account' : 'Profile'}</span>
                        <span>{step} / 2</span>
                    </div>
                    <div className="mt-2 h-0.5 shrink-0 bg-white/10"><div className="h-full bg-[#a78bda] transition-all duration-300" style={{ width: step === 1 ? '50%' : '100%' }} /></div>

                    <h1 id="signup-heading" className="mt-5 shrink-0 text-[clamp(2.15rem,6vw,3.25rem)] font-black leading-none tracking-[-0.05em] text-white sm:mt-6">
                        {step === 1 ? 'Create your account.' : 'Make it yours.'}
                    </h1>
                    <p className="mt-2 shrink-0 max-w-md text-[13px] leading-5 text-slate-400 sm:mt-3 sm:text-sm">
                        {step === 1 ? 'Continue with Google or sign up with your email.' : 'Add a name and photo people will recognize.'}
                    </p>

                    <form onSubmit={handleNext} className="mt-5 flex-1 space-y-4 pb-1 sm:mt-6">
                        {step === 1 && (
                            <div className="space-y-4">
                                <GoogleSignInButton onClick={() => void google.signIn()} disabled={isLoading} loading={google.loading} status={google.status} />
                                <div className="space-y-2">
                                    <label htmlFor="signup-display-name" className="block text-xs font-semibold text-slate-300">Full name</label>
                                    <Input id="signup-display-name" name="displayName" type="text" autoComplete="name" placeholder="Your name" value={formData.displayName} onChange={handleChange} className="h-11 rounded-[10px] border-white/10 !bg-[#141316] text-base text-white placeholder:text-white/30" required />
                                </div>
                                <div className="space-y-2">
                                    <label htmlFor="signup-email" className="block text-xs font-semibold text-slate-300">Email address</label>
                                    <Input id="signup-email" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" placeholder="you@example.com" value={formData.email} onChange={handleChange} className="h-11 rounded-[10px] border-white/10 !bg-[#141316] text-base text-white placeholder:text-white/30" required />
                                </div>
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between"><label htmlFor="signup-password" className="text-xs font-semibold text-slate-300">Password</label><span className="text-[11px] text-slate-500">6+ characters</span></div>
                                    <div className="relative">
                                        <Input id="signup-password" name="password" type={showPassword ? "text" : "password"} autoComplete="new-password" placeholder="Create a password" value={formData.password} onChange={handleChange} minLength={6} className="h-11 rounded-[10px] border-white/10 !bg-[#141316] pr-12 text-base text-white placeholder:text-white/30" required />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword((visible) => !visible)}
                                            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-slate-400 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-purple-400"
                                            aria-label={showPassword ? "Hide password" : "Show password"}
                                            aria-pressed={showPassword}
                                        >
                                            {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}

                        {step === 2 && (
                            <div className="space-y-7">
                                <div>
                                    <button type="button" className="group relative block focus-visible:outline-none" onClick={() => fileInputRef.current?.click()} aria-label={previewImage ? "Change profile photo" : "Upload a profile photo"}>
                                        <span className="block h-24 w-24 overflow-hidden rounded-full border border-slate-700 bg-[#0d1628] sm:h-28 sm:w-28">
                                            {previewImage ? <img src={previewImage} alt="Profile preview" className="h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center text-slate-500"><Camera className="h-8 w-8" aria-hidden="true" /></span>}
                                            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-[#080d18]/70 opacity-0 transition-opacity group-hover:opacity-100"><Upload className="h-6 w-6 text-white" aria-hidden="true" /></span>
                                        </span>
                                        <span className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#080d18] bg-purple-600 text-white"><Camera className="h-3.5 w-3.5" aria-hidden="true" /></span>
                                    </button>
                                    <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleFileChange} aria-label="Choose a profile photo" />
                                    <p className="mt-3 text-xs text-white/45">Optional · JPG or PNG, up to 5 MB</p>
                                </div>

                                <div className="space-y-5">
                                    <div className="space-y-2">
                                        <label htmlFor="signup-username" className="block text-xs font-semibold text-slate-300">Username</label>
                                        <div className="relative">
                                            <Input id="signup-username" name="username" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="@username" value={formData.username} onChange={handleChange} aria-describedby={usernameMessage ? "username-status" : undefined} className={`h-11 rounded-lg pr-11 text-base text-white placeholder:text-slate-600 ${usernameAvailable === false ? 'border-red-400/70 !bg-[#0d1628]' : usernameAvailable === true ? 'border-green-400/60 !bg-[#0d1628]' : 'border-slate-700 !bg-[#0d1628]'}`} required />
                                            <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2">{isCheckingUsername ? <Loader2 className="h-4 w-4 animate-spin text-white/45" aria-label="Checking username" /> : usernameAvailable === true ? <CheckCircle className="h-4 w-4 text-green-400" aria-hidden="true" /> : usernameAvailable === false ? <XCircle className="h-4 w-4 text-red-400" aria-hidden="true" /> : null}</span>
                                        </div>
                                        {usernameMessage && <p id="username-status" aria-live="polite" className={`text-xs ${usernameAvailable === false ? 'text-red-300' : usernameAvailable === true ? 'text-green-300' : 'text-white/35'}`}>{usernameMessage}</p>}
                                    </div>
                                    <div className="space-y-2">
                                        <label htmlFor="signup-bio" className="block text-xs font-semibold text-slate-300">Short bio <span className="font-normal text-slate-500">(optional)</span></label>
                                        <Textarea id="signup-bio" name="bio" placeholder="What kind of films do you love?" value={formData.bio} onChange={handleChange} className="rounded-lg border-slate-700 !bg-[#0d1628] text-base text-white placeholder:text-slate-600" rows={3} />
                                    </div>
                                </div>
                            </div>
                        )}

                        {error && <div role="alert" className="border-l-2 border-red-400 bg-red-400/8 px-4 py-3 text-sm text-red-200">{error}</div>}

                        <Button type="submit" className="h-11 w-full rounded-[10px] border border-[#a78bda]/70 !bg-[#8d72c2] text-sm font-bold !text-white shadow-none hover:!bg-[#9b7fd0]" disabled={isLoading || (step === 2 && (usernameAvailable === false || isCheckingUsername))} aria-busy={isLoading}>
                            {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                            {isLoading ? (step === 1 ? 'Checking details' : 'Creating your profile') : (step === 1 ? 'Continue to profile' : 'Create account')}
                        </Button>
                    </form>

                    {step === 1 && <p className="mt-3 flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-t border-white/10 pt-3 text-xs text-white/60 sm:text-sm">Already have an account? <Link to="/login" state={location.state} className="inline-flex min-h-10 items-center rounded-[10px] border border-white/15 bg-white/[0.04] px-3 font-bold text-white transition-colors hover:border-[#b8a4ff]/40 hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b8a4ff]/30">Sign in</Link></p>}
                </div>
            </motion.main>

            {selectedImageForCrop && <ImageCropperModal isOpen={isCropperOpen} onClose={() => { setIsCropperOpen(false); setSelectedImageForCrop(null); }} imageSrc={selectedImageForCrop} onCropComplete={handleCropComplete} />}
        </AuthShell>
    );
}
