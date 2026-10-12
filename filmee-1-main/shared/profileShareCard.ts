export interface ProfileCardData {
    username: string;
    displayName: string;
    bio?: string;
    avatar?: string;
    badge?: string | null;
    posts: number | null;
    postsLowerBound?: boolean;
    watched: number | null;
    followers: number | null;
    interests: { title: string; date?: string; poster?: string }[];
}

export const escapeXml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]!));

function wrap(value: string, limit: number, lines: number) {
    const words = value.replace(/\s+/g, ' ').trim().split(' ');
    const result: string[] = [];
    let line = '';
    for (const word of words) {
        // Bound long unbroken words as well as normal sentences.
        const pieces = word.match(new RegExp(`.{1,${limit}}`, 'gu')) || [''];
        for (const piece of pieces) {
            if (line && [...`${line} ${piece}`].length > limit) { result.push(line); line = ''; }
            line = line ? `${line} ${piece}` : piece;
        }
    }
    if (line) result.push(line);
    if (result.length > lines) result[lines - 1] = result[lines - 1].slice(0, limit - 1).trimEnd() + '…';
    return result.slice(0, lines);
}

const count = (value: number | null) => value === null || !Number.isFinite(value) || value < 0
    ? '—' : Math.floor(value).toLocaleString('en-IN');
const rasterData = (value?: string) => value && /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(value) ? value : '';

/** Shared layout for downloaded portrait cards and the crawler's landscape PNG. */
export function profileCardSvg(data: ProfileCardData, landscape = false, fontData = '') {
    const width = 1200, height = landscape ? 630 : 1280;
    const text = (value: unknown, x: number, y: number, size: number, fill = '#f5f5f7', weight = 500, anchor = 'start') =>
        `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" font-weight="${weight}" text-anchor="${anchor}">${escapeXml(value)}</text>`;
    const image = (value: string | undefined, x: number, y: number, w: number, h: number, clip: string) => rasterData(value)
        ? `<image href="${rasterData(value)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clip})"/>` : '';
    const avatarSize = landscape ? 174 : 244;
    const nameY = landscape ? 302 : 422;
    const name = wrap(data.displayName, landscape ? 38 : 26, 1)[0] || data.username;
    const nameSize = landscape ? 52 : 64;
    const nameWidth = Math.min(1030, [...name].length * nameSize * .58);
    const badgeColor = ({ blue: '#38a7ff', gold: '#e8be53', silver: '#bfcbd8', bronze: '#cd946c' } as Record<string, string>)[data.badge || ''];
    const bioLines = wrap(data.bio || '', landscape ? 66 : 45, landscape ? 2 : 3);
    const bioY = landscape ? 407 : 585;
    const followerY = landscape ? 541 : 790;
    const footerY = height - 48;
    const interests = landscape ? [] : data.interests.slice(0, 2);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs><clipPath id="avatar"><circle cx="${56 + avatarSize / 2}" cy="${56 + avatarSize / 2}" r="${avatarSize / 2}"/></clipPath>
    ${interests.map((_, i) => `<clipPath id="poster${i}"><rect x="${76 + i * 560}" y="988" width="92" height="132" rx="12"/></clipPath>`).join('')}</defs>
    ${fontData ? `<style>@font-face{font-family:Manrope;src:url('${fontData}')}</style>` : ''}
    <rect width="1200" height="${height}" fill="#09090b"/>
    <g font-family="Manrope, sans-serif">
    <circle cx="${56 + avatarSize / 2}" cy="${56 + avatarSize / 2}" r="${avatarSize / 2}" fill="#27242f" stroke="#38363e" stroke-width="3"/>
    ${text(data.displayName.trim().slice(0, 1).toUpperCase(), 56 + avatarSize / 2, 56 + avatarSize * .65, avatarSize * .4, '#b49adb', 700, 'middle')}
    ${image(data.avatar, 56, 56, avatarSize, avatarSize, 'avatar')}
    ${text(count(data.posts) + (data.postsLowerBound && data.posts !== null ? '+' : ''), 565, landscape ? 122 : 185, landscape ? 52 : 62, '#f5f5f7', 700, 'middle')}
    ${text('Posts', 565, landscape ? 167 : 239, 30, '#a3a0aa', 500, 'middle')}
    ${text(count(data.watched), 945, landscape ? 122 : 185, landscape ? 52 : 62, '#f5f5f7', 700, 'middle')}
    ${text('Watched', 945, landscape ? 167 : 239, 30, '#a3a0aa', 500, 'middle')}
    ${text(name, 56, nameY, nameSize, '#f5f5f7', 700)}
    ${badgeColor ? `<g transform="translate(${Math.min(1130, 76 + nameWidth)},${nameY - 24})"><circle r="21" fill="${badgeColor}"/><path d="M-9 0l6 6L10-8" fill="none" stroke="white" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></g>` : ''}
    ${text('@' + data.username, 56, nameY + (landscape ? 50 : 70), landscape ? 30 : 38, '#a3a0aa')}
    ${bioLines.map((line, i) => text(line, 56, bioY + i * (landscape ? 40 : 54), landscape ? 29 : 38)).join('')}
    ${data.followers === null ? '' : `<g transform="translate(56,${followerY - 25})" fill="none" stroke="#a3a0aa" stroke-width="3"><circle cx="15" cy="7" r="7"/><path d="M2 33v-5c0-12 26-12 26 0v5M32 1c10 0 10 13 0 13m4 6c9 2 9 9 9 13"/></g>${text(`${count(data.followers)} followers`, 118, followerY + 4, 32, '#a3a0aa')}`}
    ${interests.length ? text('Interested in', 56, 933, 34) : ''}
    ${interests.map((movie, i) => {
        const x = 56 + i * 560;
        const titleLines = wrap(movie.title, 20, 2);
        let date = 'Release date TBA';
        if (movie.date && /^\d{4}-\d{2}-\d{2}$/.test(movie.date)) {
            const parsed = new Date(movie.date + 'T12:00:00Z');
            if (Number.isFinite(parsed.getTime())) date = parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
        }
        return `<rect x="${x}" y="968" width="532" height="172" rx="25" fill="#131315" stroke="#343238" stroke-width="2"/>
        <rect x="${x + 20}" y="988" width="92" height="132" rx="12" fill="#26242a"/>${image(movie.poster, x + 20, 988, 92, 132, 'poster' + i)}
        ${titleLines.map((line, j) => text(line, x + 136, 1025 + j * 37, 30, '#f5f5f7', 600)).join('')}
        ${text(date, x + 136, 1100, 23, '#a3a0aa')}`;
    }).join('')}
    ${text('FILMEE', 56, footerY, 22, '#b49adb', 700)}
    ${text('filmeeweb.com/profile/' + data.username, 1144, footerY, 22, '#a3a0aa', 500, 'end')}
    </g></svg>`;
}
