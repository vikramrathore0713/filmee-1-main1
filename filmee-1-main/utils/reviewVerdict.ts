export type ReviewVerdictValue = 1 | 2 | 3 | 4;

export type ReviewPrompt = {
    label: string;
    starter: string;
};

export type ReviewVerdictIcon = 'frown' | 'minus' | 'heart' | 'star';

export type ReviewVerdict = {
    label: string;
    className: string;
};

export type ReviewVerdictOption = ReviewVerdict & {
    value: ReviewVerdictValue;
    number: string;
    icon: ReviewVerdictIcon;
    description: string;
    selectedClassName: string;
    idleClassName: string;
    accent: string;
    ambientGradient: string;
    prompts: readonly ReviewPrompt[];
};

/**
 * The single source of truth for Filmee's persisted 1–4 review scale and its
 * presentation metadata. Keep `value` stable: it is stored on existing reviews.
 */
export const REVIEW_VERDICT_OPTIONS: readonly ReviewVerdictOption[] = [
    {
        value: 1,
        number: '01',
        icon: 'frown',
        label: 'Terrible',
        description: 'It missed the mark.',
        className: 'bg-red-500/[0.12] text-red-400',
        selectedClassName: 'border-rose-400/80 bg-[linear-gradient(145deg,rgba(127,29,29,0.34),rgba(244,63,94,0.13))] text-rose-50 shadow-[0_0_0_1px_rgba(251,113,133,0.16),0_16px_38px_rgba(244,63,94,0.24)]',
        idleClassName: 'border-rose-400/25 bg-[linear-gradient(145deg,rgba(127,29,29,0.16),rgba(244,63,94,0.045))] text-foreground hover:border-rose-400/50 hover:bg-rose-500/[0.09]',
        accent: '#fb7185',
        ambientGradient: 'radial-gradient(circle at 78% 10%, rgba(244,63,94,0.40), transparent 48%)',
        prompts: [
            { label: 'Where it lost me', starter: 'The point where it lost me was…' },
            { label: 'What held it back', starter: 'What held this back most was…' },
            { label: 'One redeeming detail', starter: 'One detail I still appreciated was…' },
        ],
    },
    {
        value: 2,
        number: '02',
        icon: 'minus',
        label: 'One-time watch',
        description: 'Worth a single sitting.',
        className: 'bg-amber-500/[0.12] text-amber-500',
        selectedClassName: 'border-amber-400/80 bg-[linear-gradient(145deg,rgba(120,53,15,0.34),rgba(245,158,11,0.13))] text-amber-50 shadow-[0_0_0_1px_rgba(251,191,36,0.16),0_16px_38px_rgba(245,158,11,0.22)]',
        idleClassName: 'border-amber-400/25 bg-[linear-gradient(145deg,rgba(120,53,15,0.16),rgba(245,158,11,0.045))] text-foreground hover:border-amber-400/50 hover:bg-amber-500/[0.09]',
        accent: '#fbbf24',
        ambientGradient: 'radial-gradient(circle at 78% 10%, rgba(245,158,11,0.38), transparent 48%)',
        prompts: [
            { label: 'What worked', starter: 'What worked for me was…' },
            { label: 'Why only once', starter: 'I would only watch it once because…' },
            { label: 'Best moment', starter: 'The moment that landed best was…' },
        ],
    },
    {
        value: 3,
        number: '03',
        icon: 'heart',
        label: 'Recommended',
        description: 'Easy to pass along.',
        className: 'bg-emerald-500/[0.12] text-emerald-500',
        selectedClassName: 'border-emerald-300/90 bg-[linear-gradient(145deg,rgba(6,78,59,0.48),rgba(16,185,129,0.18))] text-emerald-50 shadow-[0_0_0_1px_rgba(52,211,153,0.24),0_18px_44px_rgba(16,185,129,0.30)]',
        idleClassName: 'border-emerald-400/25 bg-[linear-gradient(145deg,rgba(6,78,59,0.18),rgba(16,185,129,0.05))] text-foreground hover:border-emerald-400/55 hover:bg-emerald-500/[0.10]',
        accent: '#34d399',
        ambientGradient: 'radial-gradient(circle at 78% 10%, rgba(16,185,129,0.38), transparent 48%)',
        prompts: [
            { label: 'What stayed with me', starter: 'The moment I keep thinking about…' },
            { label: "Who I'd recommend it to", starter: "I'd recommend this to…" },
            { label: 'The strongest part', starter: 'What worked best was…' },
        ],
    },
    {
        value: 4,
        number: '04',
        icon: 'star',
        label: 'This is cinema',
        description: 'An unforgettable watch.',
        className: 'bg-primary/[0.12] text-primary',
        selectedClassName: 'border-cinema-cyan/85 bg-[linear-gradient(145deg,rgba(30,27,75,0.48),rgba(34,211,238,0.16))] text-cyan-50 shadow-[0_0_0_1px_rgba(34,211,238,0.20),0_18px_44px_rgba(34,211,238,0.25)]',
        idleClassName: 'border-cinema-cyan/25 bg-[linear-gradient(145deg,rgba(30,27,75,0.20),rgba(34,211,238,0.05))] text-foreground hover:border-cinema-cyan/55 hover:bg-cinema-cyan/[0.10]',
        accent: '#22d3ee',
        ambientGradient: 'radial-gradient(circle at 78% 10%, rgba(34,211,238,0.42), transparent 48%)',
        prompts: [
            { label: 'The defining scene', starter: 'The scene that defines this film for me is…' },
            { label: 'Why it matters', starter: 'This feels like cinema because…' },
            { label: 'What I felt', starter: 'When the credits rolled, I felt…' },
        ],
    },
] as const;

const REVIEW_VERDICTS = new Map<number, ReviewVerdictOption>(
    REVIEW_VERDICT_OPTIONS.map((verdict) => [verdict.value, verdict]),
);

/**
 * Returns all composer metadata for a valid persisted verdict value.
 */
export function getReviewVerdictOption(rating: number): ReviewVerdictOption | null {
    return REVIEW_VERDICTS.get(rating) ?? null;
}

/**
 * Returns the product's four-level review verdict. Unexpected legacy values are
 * intentionally left unlabeled so old records are never misrepresented.
 */
export function getReviewVerdict(rating: number): ReviewVerdict | null {
    const verdict = getReviewVerdictOption(rating);
    return verdict ? { label: verdict.label, className: verdict.className } : null;
}
