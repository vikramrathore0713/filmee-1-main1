import type { SavedPrediction } from '../types/predict';
import { formatPrediction, predictionPath, PREDICT_VERDICTS, validOpening, validPredictMovieId } from './predict.js';
import { loadImage, loadShareFonts } from './reviewShareCard';
import { drawBrand, wrapReviewShareText } from './reviewShareLayout';

export const PREDICTION_SHARE_FORMATS = {
    portrait: { label: 'Portrait', detail: '3:4', width: 1080, height: 1440 },
    story: { label: 'Story', detail: '9:16', width: 1080, height: 1920 },
} as const;
export type PredictionShareFormat = keyof typeof PREDICTION_SHARE_FORMATS;
export interface PredictionShareSnapshot { prediction: SavedPrediction; username: string }
export const predictionShareUrl = (movieId: string) => `https://www.filmeeweb.com${predictionPath(movieId)}`;
export const predictionShareUsername = (username: string) => `@${username.trim().replace(/^@+/, '')}`;
export const predictionShareText = ({ prediction, username }: PredictionShareSnapshot) =>
    `${predictionShareUsername(username)}’s opening-day prediction for ${prediction.movie.title}: ${formatPrediction(prediction.openingLakh)} India net · ${prediction.verdict} after its theatrical run.\n\nMake your call on FILMEE Predict.`;
export const predictionShareFileName = (prediction: SavedPrediction, format: PredictionShareFormat) =>
    `filmee-prediction-${prediction.movieId}-v${prediction.version}-${format}.png`;

const FONT = '"Manrope", sans-serif';
const INK = '#f6f2fc', LAVENDER = '#c5a2f2', MUTED = '#b4aabb';
const VERDICT_COLORS = { FLOP: '#e4a1ac', AVERAGE: '#e7c88e', HIT: '#99d6bc', 'SUPER HIT': '#9fd8ce', BLOCKBUSTER: '#c6a6f3', ATBB: '#e4cc8c' };
type Ctx = CanvasRenderingContext2D;
function rounded(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
}
function text(ctx: Ctx, value: string, x: number, y: number, size: number, color: string | CanvasGradient, weight = 500) {
    ctx.font = `${weight} ${size}px ${FONT}`; ctx.fillStyle = color; ctx.fillText(value, x, y);
}
function fittedSize(ctx: Ctx, value: string, max: number, width: number, weight: number) {
    let size = max;
    ctx.font = `${weight} ${size}px ${FONT}`;
    while (ctx.measureText(value).width > width && size > 12) { size--; ctx.font = `${weight} ${size}px ${FONT}`; }
    return size;
}
function tracked(ctx: Ctx, value: string, x: number, y: number, size: number, tracking: number, color: string, align: 'left' | 'center' | 'right' = 'left') {
    ctx.font = `800 ${size}px ${FONT}`;
    const letters = Array.from(value), width = letters.reduce((sum, letter) => sum + ctx.measureText(letter).width, 0) + (letters.length - 1) * tracking;
    let cursor = x - (align === 'center' ? width / 2 : align === 'right' ? width : 0);
    ctx.save(); ctx.textAlign = 'left'; ctx.fillStyle = color;
    for (const letter of letters) { ctx.fillText(letter, cursor, y); cursor += ctx.measureText(letter).width + tracking; }
    ctx.restore();
}
function panel(ctx: Ctx, y: number, height: number, primary = false) {
    rounded(ctx, 38, y, 1004, height, 28);
    const fill = ctx.createLinearGradient(38, y, 1042, y + height);
    fill.addColorStop(0, primary ? 'rgba(14,10,22,.96)' : 'rgba(28,22,35,.94)');
    fill.addColorStop(1, 'rgba(12,10,18,.94)');
    ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = primary ? '#b88aeb' : '#78608d'; ctx.lineWidth = primary ? 2 : 1.6; ctx.stroke();
}
function drawCover(ctx: Ctx, image: HTMLImageElement, height: number) {
    const scale = Math.max(1080 / image.naturalWidth, height / image.naturalHeight);
    const width = 1080 / scale, sourceHeight = height / scale;
    ctx.drawImage(image, (image.naturalWidth - width) / 2, (image.naturalHeight - sourceHeight) * .15,
        width, sourceHeight, 0, 0, 1080, height);
}

/** Same bounded artwork proxy, local fonts, canvas PNG and native file flow as review cards.
 * Only the saved personal pick is accepted: no community aggregate or local edit is exported. */
export async function createPredictionShareImage(snapshot: PredictionShareSnapshot, format: PredictionShareFormat): Promise<Blob> {
    const { prediction, username } = snapshot;
    if (!validPredictMovieId(prediction.movieId) || !validOpening(prediction.openingLakh)
        || !PREDICT_VERDICTS.includes(prediction.verdict) || !username.trim().replace(/^@+/, '')) {
        throw new Error('Your saved prediction and public username must load before sharing.');
    }
    await loadShareFonts();
    const [poster, mark] = await Promise.all([
        loadImage(prediction.movie.posterPath || undefined, { tmdbArtwork: true, tmdbSize: 'w1280' }),
        loadImage('/filmee-mark.svg'),
    ]);
    try {
        if (prediction.movie.posterPath && !poster) throw new Error('The movie poster could not load. Check your connection and retry.');
        const { width, height } = PREDICTION_SHARE_FORMATS[format];
        const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Image sharing is unavailable in this browser.');
        ctx.fillStyle = '#0b090f'; ctx.fillRect(0, 0, width, height);
        if (poster) drawCover(ctx, poster.image, height);
        else {
            // Real films with no artwork get an honest typography-only card.
            const background = ctx.createLinearGradient(0, 0, width, height);
            background.addColorStop(0, '#302335'); background.addColorStop(.55, '#15101d'); background.addColorStop(1, '#09080d');
            ctx.fillStyle = background; ctx.fillRect(0, 0, width, height);
        }
        const topShade = ctx.createLinearGradient(0, 0, 0, 280);
        topShade.addColorStop(0, 'rgba(0,0,0,.7)'); topShade.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = topShade; ctx.fillRect(0, 0, width, 280);
        const mainY = height - 600;
        const shade = ctx.createLinearGradient(0, mainY - 230, 0, height);
        shade.addColorStop(0, 'rgba(9,7,13,0)'); shade.addColorStop(.34, 'rgba(9,7,13,.8)'); shade.addColorStop(1, '#09080d');
        ctx.fillStyle = shade; ctx.fillRect(0, mainY - 230, width, height - mainY + 230);
        drawBrand(ctx, { mark: mark?.image || null, poster: null, avatar: null }, 52, 38, 70, 'dark');
        tracked(ctx, 'SOCIAL CINEMA', 138, 104, 12, 2.6, '#e7dfef');
        tracked(ctx, 'FILMEE PREDICT', 1028, 69, 23, 5.5, LAVENDER, 'right');
        ctx.strokeStyle = LAVENDER; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(752, 86); ctx.lineTo(1028, 86); ctx.stroke();

        // The canonical title remains readable even on textless or unfamiliar posters.
        ctx.textAlign = 'center';
        let titleSize = 42, titleLines: string[] = [];
        do {
            ctx.font = `800 ${titleSize}px ${FONT}`;
            titleLines = wrapReviewShareText(ctx, prediction.movie.title, 952);
            if (titleLines.length <= 2 || titleSize <= 16) break;
            titleSize -= 2;
        } while (true);
        titleLines.forEach((line, index) => text(ctx, line, 540, mainY - 30 - (titleLines.length - 1 - index) * (titleSize + 8), titleSize, INK, 800));

        panel(ctx, mainY, 274, true);
        tracked(ctx, 'MY PREDICTION', 540, mainY + 42, 26, 5, '#e5d7f8', 'center');
        const amount = formatPrediction(prediction.openingLakh);
        const amountSize = fittedSize(ctx, amount, 196, 930, 900);
        const gradient = ctx.createLinearGradient(0, mainY + 72, 0, mainY + 220);
        gradient.addColorStop(0, '#f3e9ff'); gradient.addColorStop(.45, '#d8c1fb'); gradient.addColorStop(1, '#ac7be8');
        text(ctx, amount, 540, mainY + 205, amountSize, gradient, 900);
        tracked(ctx, 'OPENING DAY · INDIA NET', 540, mainY + 248, 22, 4.3, '#ddd1e9', 'center');

        const identityY = mainY + 300;
        panel(ctx, identityY, 180);
        tracked(ctx, 'PREDICTED BY', 285, identityY + 42, 19, 3.5, LAVENDER, 'center');
        const handle = predictionShareUsername(username);
        text(ctx, handle, 285, identityY + 96, fittedSize(ctx, handle, 40, 430, 800), INK, 800);
        text(ctx, 'Saved on Filmee', 285, identityY + 139, 24, MUTED);
        ctx.strokeStyle = '#9b73c3'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(540, identityY + 36); ctx.lineTo(540, identityY + 144); ctx.stroke();
        const accent = VERDICT_COLORS[prediction.verdict];
        const badgeSize = fittedSize(ctx, prediction.verdict, 27, 350, 800);
        ctx.font = `800 ${badgeSize}px ${FONT}`;
        const badgeWidth = Math.max(144, ctx.measureText(prediction.verdict).width + 58);
        rounded(ctx, 791 - badgeWidth / 2, identityY + 33, badgeWidth, 62, 31);
        ctx.fillStyle = accent + '10'; ctx.fill(); ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.stroke();
        text(ctx, prediction.verdict, 791, identityY + 73, badgeSize, accent, 800);
        text(ctx, 'Final box-office verdict', 791, identityY + 139, 23, MUTED);

        ctx.textAlign = 'left';
        tracked(ctx, 'FILMEEWEB.COM', 52, height - 65, 18, 4, INK);
        tracked(ctx, 'PREDICT · DISCUSS · FOLLOW CINEMA', 1028, height - 65, 12, 3.2, '#c5becb', 'right');
        text(ctx, predictionShareUrl(prediction.movieId).replace('https://www.', ''), 52, height - 29, 18, MUTED);
        return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('The prediction image could not be created.')), 'image/png'));
    } finally { poster?.release(); mark?.release(); }
}
