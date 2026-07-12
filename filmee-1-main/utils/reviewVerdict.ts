export type ReviewVerdict = {
    label: string;
    className: string;
};

const REVIEW_VERDICTS: Record<number, ReviewVerdict> = {
    1: {
        label: 'Terrible',
        className: 'bg-red-500/[0.12] text-red-400',
    },
    2: {
        label: 'One time watch',
        className: 'bg-yellow-500/[0.12] text-yellow-500',
    },
    3: {
        label: 'Recommended',
        className: 'bg-green-500/[0.12] text-green-500',
    },
    4: {
        label: 'This is cinema',
        className: 'bg-primary/[0.12] text-primary',
    },
};

/**
 * Returns the product's four-level review verdict. Unexpected legacy values are
 * intentionally left unlabeled so old records are never misrepresented.
 */
export function getReviewVerdict(rating: number): ReviewVerdict | null {
    return REVIEW_VERDICTS[rating] ?? null;
}
