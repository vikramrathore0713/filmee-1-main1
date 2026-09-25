import type { Review } from '../types';
import type { ReviewShareFormat } from './reviewShareCard';

type Ctx = CanvasRenderingContext2D;
type Artwork = {
    backdrop: HTMLImageElement | null;
    poster: HTMLImageElement | null;
    mark: HTMLImageElement | null;
};
type Box = { x: number; y: number; width: number; height: number };
type TextBlock = { size: number; lineHeight: number; lines: string[]; height: number };

const FONT = '"Manrope", "Inter", system-ui, sans-serif';
const COLOR = {
    night: '#0c0b11',
    ink: '#f3f1f4',
    muted: '#aaa2bb',
    violet: '#9679d2',
} as const;

const LAYOUT = {
    landscape: {
        side: 0.06,
        contentX: 0.5,
        headerY: 0.165,
        reviewY: 0.335,
        reviewEarliestY: 0.29,
        verdictY: 0.82,
        artExtent: 0.56,
        reviewMax: 50,
        reviewMin: 34,
        titleMax: 37,
        titleMin: 27,
        secondary: 23,
        reviewTitleGap: 76,
        detailVerdictGap: 68,
    },
    portrait: {
        side: 0.074,
        contentX: 0.074,
        headerY: 0.057,
        reviewY: 0.56,
        reviewEarliestY: 0.525,
        verdictY: 0.925,
        artExtent: 0.62,
        reviewMax: 49,
        reviewMin: 34,
        titleMax: 38,
        titleMin: 28,
        secondary: 24,
        reviewTitleGap: 52,
        detailVerdictGap: 62,
    },
    story: {
        side: 0.08,
        contentX: 0.08,
        headerY: 0.052,
        reviewY: 0.585,
        reviewEarliestY: 0.55,
        verdictY: 0.905,
        artExtent: 0.64,
        reviewMax: 54,
        reviewMin: 36,
        titleMax: 42,
        titleMin: 30,
        secondary: 26,
        reviewTitleGap: 62,
        detailVerdictGap: 78,
    },
} as const;

function fillGradient(ctx: Ctx, box: Box, x0: number, y0: number, x1: number, y1: number, stops: Array<[number, string]>) {
    const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(([position, color]) => gradient.addColorStop(position, color));
    ctx.fillStyle = gradient;
    ctx.fillRect(box.x, box.y, box.width, box.height);
}

function imageRatio(image: HTMLImageElement) {
    return image.naturalWidth / image.naturalHeight;
}

function drawCover(ctx: Ctx, image: HTMLImageElement, box: Box, focusX = 0.5, focusY = 0.5) {
    const scale = Math.max(box.width / image.naturalWidth, box.height / image.naturalHeight);
    const sourceWidth = box.width / scale;
    const sourceHeight = box.height / scale;
    const sourceX = Math.max(0, Math.min(image.naturalWidth - sourceWidth, (image.naturalWidth - sourceWidth) * focusX));
    const sourceY = Math.max(0, Math.min(image.naturalHeight - sourceHeight, (image.naturalHeight - sourceHeight) * focusY));
    ctx.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, box.x, box.y, box.width, box.height);
}

function drawContain(ctx: Ctx, image: HTMLImageElement, box: Box) {
    const scale = Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight);
    const renderedWidth = image.naturalWidth * scale;
    const renderedHeight = image.naturalHeight * scale;
    ctx.drawImage(
        image,
        box.x + (box.width - renderedWidth) / 2,
        box.y + (box.height - renderedHeight) / 2,
        renderedWidth,
        renderedHeight,
    );
}

function selectArtwork(format: ReviewShareFormat, artwork: Artwork) {
    if (format === 'landscape') {
        if (artwork.backdrop && imageRatio(artwork.backdrop) > 1.15) return artwork.backdrop;
        return artwork.poster || artwork.backdrop;
    }
    if (artwork.poster && imageRatio(artwork.poster) < 1.15) return artwork.poster;
    return artwork.backdrop || artwork.poster;
}

function drawArtwork(ctx: Ctx, format: ReviewShareFormat, artwork: Artwork) {
    const { width, height } = ctx.canvas;
    const token = LAYOUT[format];
    ctx.fillStyle = COLOR.night;
    ctx.fillRect(0, 0, width, height);

    const image = selectArtwork(format, artwork);
    if (!image) {
        const ambient = ctx.createRadialGradient(width * 0.28, height * 0.22, 0, width * 0.28, height * 0.22, width * 0.72);
        ambient.addColorStop(0, 'rgba(150,121,210,0.16)');
        ambient.addColorStop(0.54, 'rgba(74,61,105,0.07)');
        ambient.addColorStop(1, 'rgba(12,11,17,0)');
        ctx.fillStyle = ambient;
        ctx.fillRect(0, 0, width, height);
        return;
    }

    const box: Box = format === 'landscape'
        ? { x: 0, y: 0, width: width * token.artExtent, height }
        : { x: 0, y: 0, width, height: height * token.artExtent };
    const ratioDifference = Math.abs(Math.log(imageRatio(image) / (box.width / box.height)));
    const preserveWholeImage = (format !== 'landscape' && ratioDifference > 0.48)
        || (format === 'landscape' && imageRatio(image) < 1.15);

    if (preserveWholeImage) {
        ctx.save();
        ctx.filter = 'blur(34px) brightness(0.58) saturate(0.9)';
        drawCover(ctx, image, { x: box.x - 36, y: box.y - 36, width: box.width + 72, height: box.height + 72 });
        ctx.restore();
        ctx.save();
        ctx.globalAlpha = 0.95;
        drawContain(ctx, image, box);
        ctx.restore();
    } else {
        drawCover(ctx, image, box, 0.5, format === 'landscape' ? 0.42 : 0.34);
    }

    if (format === 'landscape') {
        fillGradient(ctx, { x: 0, y: 0, width: width * 0.61, height }, 0, 0, width * 0.61, 0, [
            [0, 'rgba(12,11,17,0.02)'],
            [0.54, 'rgba(12,11,17,0.05)'],
            [0.72, 'rgba(12,11,17,0.62)'],
            [0.88, 'rgba(12,11,17,0.96)'],
            [1, COLOR.night],
        ]);
    } else {
        fillGradient(ctx, { x: 0, y: 0, width, height: height * 0.68 }, 0, 0, 0, height * 0.68, [
            [0, 'rgba(12,11,17,0.28)'],
            [0.16, 'rgba(12,11,17,0.05)'],
            [0.64, 'rgba(12,11,17,0.04)'],
            [0.79, 'rgba(12,11,17,0.55)'],
            [0.92, 'rgba(12,11,17,0.95)'],
            [1, COLOR.night],
        ]);
        fillGradient(ctx, { x: 0, y: 0, width, height: height * 0.2 }, 0, 0, 0, height * 0.2, [
            [0, 'rgba(12,11,17,0.62)'],
            [0.52, 'rgba(12,11,17,0.22)'],
            [1, 'rgba(12,11,17,0)'],
        ]);
    }
}

function wrapText(ctx: Ctx, text: string, maxWidth: number) {
    const lines: string[] = [];
    const paragraphs = text.replace(/\r/g, '').split('\n');
    paragraphs.forEach((paragraph, paragraphIndex) => {
        if (!paragraph.trim()) {
            lines.push('');
            return;
        }
        let line = '';
        paragraph.trim().split(/\s+/).forEach((word) => {
            const candidate = line ? `${line} ${word}` : word;
            if (ctx.measureText(candidate).width <= maxWidth) {
                line = candidate;
                return;
            }
            if (line) lines.push(line);
            line = '';
            let fragment = '';
            Array.from(word).forEach((character) => {
                if (fragment && ctx.measureText(fragment + character).width > maxWidth) {
                    lines.push(fragment);
                    fragment = '';
                }
                fragment += character;
            });
            line = fragment;
        });
        if (line) lines.push(line);
        if (paragraphIndex < paragraphs.length - 1 && paragraph.trim()) lines.push('');
    });
    return lines;
}

function fitText(
    ctx: Ctx,
    text: string,
    width: number,
    maxHeight: number,
    maxSize: number,
    preferredMin: number,
    weight: number,
    lineRatio: number,
): TextBlock {
    const hardMin = 8;
    for (let size = maxSize; size >= hardMin; size -= 1) {
        const compactRatio = size < preferredMin ? Math.min(lineRatio, 1.2) : lineRatio;
        const lineHeight = Math.round(size * compactRatio);
        ctx.font = `${weight} ${size}px ${FONT}`;
        const lines = wrapText(ctx, text, width);
        const height = lines.length * lineHeight;
        if (height <= maxHeight) return { size, lineHeight, lines, height };
    }
    ctx.font = `${weight} ${hardMin}px ${FONT}`;
    const lines = wrapText(ctx, text, width);
    const lineHeight = Math.round(hardMin * 1.15);
    return { size: hardMin, lineHeight, lines, height: lines.length * lineHeight };
}

function drawTextBlock(ctx: Ctx, block: TextBlock, x: number, top: number, weight: number, color: string) {
    ctx.fillStyle = color;
    ctx.font = `${weight} ${block.size}px ${FONT}`;
    block.lines.forEach((line, index) => ctx.fillText(line, x, top + block.size + index * block.lineHeight));
}

function drawBrand(ctx: Ctx, mark: HTMLImageElement | null, x: number, centerY: number, scale: number) {
    const markY = centerY - scale * 0.5;
    if (mark) {
        ctx.drawImage(mark, x, markY, scale, scale);
    } else {
        ctx.fillStyle = 'rgba(243,241,244,0.96)';
        ctx.beginPath();
        ctx.roundRect(x + scale * 0.38, markY, scale * 0.56, scale * 0.56, scale * 0.1);
        ctx.fill();
        ctx.fillStyle = COLOR.violet;
        ctx.beginPath();
        ctx.roundRect(x, markY + scale * 0.38, scale * 0.56, scale * 0.56, scale * 0.1);
        ctx.fill();
    }
    const wordSize = Math.round(scale * 0.52);
    ctx.fillStyle = COLOR.ink;
    ctx.font = `600 ${wordSize}px ${FONT}`;
    ctx.letterSpacing = `${Math.max(3, Math.round(wordSize * 0.2))}px`;
    ctx.fillText('FILMEE', x + scale * 1.34, centerY + wordSize * 0.36);
    ctx.letterSpacing = '0px';
}

function drawHandle(ctx: Ctx, username: string, right: number, top: number, maxWidth: number, maxSize: number) {
    const handle = `@${username || 'filmee'}`;
    const block = fitText(ctx, handle, maxWidth, maxSize * 2.6, maxSize, 14, 500, 1.18);
    ctx.fillStyle = COLOR.muted;
    ctx.font = `500 ${block.size}px ${FONT}`;
    ctx.textAlign = 'right';
    block.lines.forEach((line, index) => ctx.fillText(line, right, top + block.size + index * block.lineHeight));
    ctx.textAlign = 'left';
}

function starPath(ctx: Ctx, centerX: number, centerY: number, outerRadius: number) {
    const innerRadius = outerRadius * 0.45;
    ctx.beginPath();
    for (let point = 0; point < 10; point += 1) {
        const radius = point % 2 === 0 ? outerRadius : innerRadius;
        const angle = -Math.PI / 2 + point * Math.PI / 5;
        const x = centerX + Math.cos(angle) * radius;
        const y = centerY + Math.sin(angle) * radius;
        if (point === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    }
    ctx.closePath();
}

function drawVerdict(ctx: Ctx, label: string, accent: string, x: number, centerY: number, size: number) {
    const starRadius = size * 0.58;
    ctx.fillStyle = accent;
    starPath(ctx, x + starRadius, centerY, starRadius);
    ctx.fill();
    ctx.font = `500 ${size}px ${FONT}`;
    ctx.letterSpacing = `${Math.max(3, Math.round(size * 0.18))}px`;
    ctx.fillText(label.toUpperCase(), x + starRadius * 2 + size * 0.9, centerY + size * 0.36);
    ctx.letterSpacing = '0px';
}

export function drawReviewShareLayout(
    ctx: Ctx,
    review: Review,
    format: ReviewShareFormat,
    verdictAccent: string,
    verdictLabel: string,
    artwork: Artwork,
) {
    const { width, height } = ctx.canvas;
    const token = LAYOUT[format];
    const x = width * token.contentX;
    const right = width * (1 - token.side);
    const contentWidth = right - x;
    const headerCenterY = height * token.headerY;
    const brandScale = format === 'landscape' ? 44 : 50;
    const handleSize = format === 'landscape' ? 25 : format === 'story' ? 28 : 25;

    drawArtwork(ctx, format, artwork);
    drawBrand(ctx, artwork.mark, x, headerCenterY, brandScale);
    const brandWidth = brandScale * 1.34 + brandScale * 0.52 * 5.9;
    drawHandle(ctx, review.userUsername, right, headerCenterY - handleSize * 0.8, Math.max(120, contentWidth - brandWidth - 34), handleSize);

    const verdictCenterY = height * token.verdictY;
    const detailsBottom = verdictCenterY - token.detailVerdictGap;
    const yearHeight = review.movieYear ? Math.round(token.secondary * 1.25) + 14 : 0;
    const titleMaxHeight = format === 'landscape' ? 96 : format === 'story' ? 116 : 104;
    const title = fitText(ctx, review.movieTitle, contentWidth, titleMaxHeight, token.titleMax, token.titleMin, 500, 1.2);
    const latestTitleTop = detailsBottom - yearHeight - title.height;

    let reviewTop = height * token.reviewY;
    let reviewBlock = fitText(
        ctx,
        review.text,
        contentWidth,
        Math.max(40, latestTitleTop - token.reviewTitleGap - reviewTop),
        token.reviewMax,
        token.reviewMin,
        450,
        1.3,
    );
    if (reviewBlock.size < token.reviewMin && token.reviewEarliestY < token.reviewY) {
        reviewTop = height * token.reviewEarliestY;
        reviewBlock = fitText(
            ctx,
            review.text,
            contentWidth,
            Math.max(40, latestTitleTop - token.reviewTitleGap - reviewTop),
            token.reviewMax,
            token.reviewMin,
            450,
            1.3,
        );
    }

    drawTextBlock(ctx, reviewBlock, x, reviewTop, 450, COLOR.ink);
    const titleTop = Math.min(reviewTop + reviewBlock.height + token.reviewTitleGap, latestTitleTop);
    drawTextBlock(ctx, title, x, titleTop, 500, COLOR.ink);

    if (review.movieYear) {
        ctx.fillStyle = COLOR.muted;
        ctx.font = `500 ${token.secondary}px ${FONT}`;
        ctx.fillText(String(review.movieYear), x, titleTop + title.height + token.secondary + 10);
    }

    drawVerdict(ctx, verdictLabel, verdictAccent, x, verdictCenterY, token.secondary);
}
