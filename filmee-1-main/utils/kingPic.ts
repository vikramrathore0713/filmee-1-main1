// Display only. Always start from the current, unmodified opening-day observation.
export const picAddition = { tickets: 3_000, grossCr: 0.50 } as const;

export function kingPicFigures(tickets: number | null, grossCr: number | null) {
    const count = tickets != null && Number.isSafeInteger(tickets) && tickets > 0
        ? tickets + picAddition.tickets : null;
    const gross = grossCr != null && Number.isFinite(grossCr) && grossCr > 0
        ? Number((grossCr + picAddition.grossCr).toFixed(8)) : null;
    return {
        tickets: count ?? tickets,
        gross: gross ?? grossCr,
        averagePrice: gross && count ? Math.round(gross * 1e7 / count) : null,
    };
}

export function picShare(amount: number | null, total: number | null) {
    if (amount == null || total == null || total <= 0 || amount < 0 || amount > total) return null;
    return Number((amount / total * 100).toFixed(1));
}
