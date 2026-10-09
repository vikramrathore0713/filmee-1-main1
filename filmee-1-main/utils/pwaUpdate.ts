/**
 * Detect real unsaved composer input before applying a waiting service-worker
 * update. Route names are not enough: a blank /review page is safe to reload.
 */
export function hasUnsavedComposerWork(root: ParentNode = document) {
  const hasText = Array.from(root.querySelectorAll<HTMLTextAreaElement>(
    '.conversation-composer-surface textarea, [data-review-composer-mode] textarea, form[id*="compose"] textarea',
  )).some((textarea) => textarea.value.trim().length > 0);

  if (hasText) return true;

  // A review without text is still a recoverable draft when a verdict or the
  // spoiler setting has been changed.
  return Boolean(root.querySelector(
    '[data-review-composer-mode] input[type="radio"]:checked, [data-review-composer-mode] [role="switch"][aria-checked="true"]',
  ));
}

/** Automatic browser refresh must not discard form entries, attachments or in-flight writes. */
export function canApplyBrowserUpdate(root: ParentNode = document) {
  if (hasBlockingUpdateWork(root) || root.querySelector('.conversation-composer-surface, [data-review-composer-mode]')) return false;
  const active = document.activeElement;
  if (active instanceof Element && active.matches('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return false;
  const entries = root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('form input, form textarea');
  return !Array.from(entries).some(entry => (
    !entry.disabled && !entry.readOnly && !['button','submit','reset','hidden','checkbox','radio','range','file','color'].includes(entry.type)
    && entry.value.trim().length > 0
  ));
}

/** Manual updates also protect uploads and attachments; empty composers remain safe to reload on request. */
export function hasBlockingUpdateWork(root: ParentNode = document) {
  return hasUnsavedComposerWork(root) || Boolean(root.querySelector('[aria-busy="true"]'))
    || Array.from(root.querySelectorAll<HTMLInputElement>('input[type="file"]')).some(input => Boolean(input.files?.length));
}
