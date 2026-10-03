/** Measure the active line with the textarea's real wrapping and typography. */
export function getTextareaCaretRect(textarea: HTMLTextAreaElement): DOMRect {
    const style = getComputedStyle(textarea);
    const mirror = document.createElement('div');
    for (const property of [
        'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight',
        'textAlign', 'textIndent', 'textTransform', 'direction', 'tabSize',
        'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
        'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
    ] as const) mirror.style[property] = style[property];
    Object.assign(mirror.style, {
        position: 'fixed', top: '0', left: '0', visibility: 'hidden', pointerEvents: 'none',
        boxSizing: 'border-box', borderStyle: 'solid', whiteSpace: 'pre-wrap', overflowWrap: 'break-word',
        width: `${textarea.clientWidth + parseFloat(style.borderLeftWidth || '0') + parseFloat(style.borderRightWidth || '0')}px`,
    });
    const position = textarea.selectionEnd ?? textarea.value.length;
    mirror.append(document.createTextNode(textarea.value.slice(0, position)));
    const marker = document.createElement('span');
    marker.textContent = textarea.value.slice(position) || '\u200b';
    mirror.append(marker);
    document.body.append(mirror);
    try {
        const line = marker.getClientRects()[0] || marker.getBoundingClientRect();
        const origin = mirror.getBoundingClientRect();
        const rect = textarea.getBoundingClientRect();
        const height = parseFloat(style.lineHeight) || line.height || 24;
        return new DOMRect(rect.left + line.left - origin.left - textarea.scrollLeft,
            rect.top + line.top - origin.top - textarea.scrollTop, 1, height);
    } finally {
        mirror.remove();
    }
}

/** Scroll only as far as needed to keep the selection above the on-screen keyboard. */
export function keepTextareaCaretVisible(textarea: HTMLTextAreaElement, revealField = false): void {
    if (document.activeElement !== textarea || !textarea.isConnected) return;
    const padding = 12;
    const viewport = window.visualViewport;
    const viewportTop = viewport?.offsetTop || 0;
    const viewportBottom = viewportTop + (viewport?.height || window.innerHeight);
    const delta = (rect: DOMRect, top: number, bottom: number) => {
        if (bottom - top < rect.height) return 0;
        if (rect.bottom > bottom) return rect.bottom - bottom;
        if (rect.top < top) return rect.top - top;
        return 0;
    };
    const area = textarea.getBoundingClientRect();
    // Once the field reaches its maximum height, follow the caret inside it first.
    textarea.scrollTop += delta(getTextareaCaretRect(textarea), area.top + 2, area.bottom - 2);

    for (let parent = textarea.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        if (!/(auto|scroll)/.test(getComputedStyle(parent).overflowY) || parent.scrollHeight <= parent.clientHeight) continue;
        let top = viewportTop + padding;
        let bottom = viewportBottom - padding;
        for (let clip: HTMLElement | null = parent; clip && clip !== document.body; clip = clip.parentElement) {
            if (!/(auto|scroll|hidden|clip)/.test(getComputedStyle(clip).overflowY)) continue;
            const rect = clip.getBoundingClientRect();
            top = Math.max(top, rect.top + clip.clientTop + padding);
            bottom = Math.min(bottom, rect.top + clip.clientTop + clip.clientHeight - padding);
        }
        const field = textarea.getBoundingClientRect();
        // On focus/keyboard resize show the writing field, rather than leaving
        // only its first line at the keyboard edge. Long fields follow the caret.
        const target = revealField && field.height <= bottom - top ? field : getTextareaCaretRect(textarea);
        parent.scrollTop += delta(target, top, bottom);
    }
    if (!/(hidden|clip)/.test(getComputedStyle(document.body).overflowY)
        && document.scrollingElement && document.scrollingElement.scrollHeight > window.innerHeight) {
        const movement = delta(getTextareaCaretRect(textarea), viewportTop + padding, viewportBottom - padding);
        if (movement) window.scrollBy(0, movement);
    }
}
