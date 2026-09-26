export function formatRelativeTime(dateInput: string | Date | number): string {
    const date = new Date(dateInput);
    const now = new Date();
    const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffInSeconds < 60) {
        return "1m"; // "start with numbers a 1 minute ago" -> interpreting as minimum 1m for consistency with "numbers"
    }

    const diffInMinutes = Math.floor(diffInSeconds / 60);
    if (diffInMinutes < 60) {
        return `${diffInMinutes}m`;
    }

    const diffInHours = Math.floor(diffInMinutes / 60);
    if (diffInHours < 24) {
        return `${diffInHours}h`;
    }

    const diffInDays = Math.floor(diffInHours / 24);
    if (diffInDays < 7) {
        return `${diffInDays}d`;
    }

    // Fallback to absolute date
    const options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
    if (date.getFullYear() !== now.getFullYear()) {
        options.year = 'numeric';
    }
    return date.toLocaleDateString('en-US', options);
}

export function isSameDay(date1: Date | string | number, date2: Date | string | number): boolean {
    const d1 = new Date(date1);
    const d2 = new Date(date2);
    return d1.getFullYear() === d2.getFullYear() &&
        d1.getMonth() === d2.getMonth() &&
        d1.getDate() === d2.getDate();
}

const ISO_CALENDAR_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Parses an ISO calendar date without allowing the browser's timezone to move
 * it onto the previous or next day. Returns null for malformed or impossible
 * dates.
 */
export function parseCalendarDate(value?: string | null): Date | null {
    if (!value) return null;

    const match = ISO_CALENDAR_DATE_PATTERN.exec(value);
    if (!match) return null;

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day));

    if (
        parsed.getUTCFullYear() !== year
        || parsed.getUTCMonth() !== month - 1
        || parsed.getUTCDate() !== day
    ) {
        return null;
    }

    return parsed;
}

export function isFutureCalendarDate(value?: string | null, now = new Date()): boolean {
    const parsed = parseCalendarDate(value);
    if (!parsed) return false;

    const localToday = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return parsed.getTime() > localToday;
}

export function formatCalendarDate(
    value?: string | null,
    locale: string | string[] | undefined = 'en-US',
    options: Intl.DateTimeFormatOptions = { month: 'long', day: 'numeric', year: 'numeric' },
): string {
    const parsed = parseCalendarDate(value);
    if (!parsed) return '';

    return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(parsed);
}
