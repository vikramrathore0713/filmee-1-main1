/** Retrying a deterministic notification ID cannot create duplicate alerts. */
export async function deliverActivity(write: () => Promise<unknown>, isCurrentSender: () => boolean) {
    const delays = [300, 900];
    for (let attempt = 0; ; attempt++) {
        if (!isCurrentSender()) return;
        try { await write(); return; } catch (error) {
            const code = (error as { code?: string }).code?.replace(/^firestore\//, '');
            if (!['unavailable', 'deadline-exceeded', 'aborted'].includes(code || '') || attempt >= delays.length) throw error;
            await new Promise(resolve => setTimeout(resolve, delays[attempt]));
        }
    }
}
