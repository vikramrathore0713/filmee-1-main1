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

function isVisible(element: Element): boolean {
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (node.matches('[hidden], [inert], [aria-hidden="true"]')) return false;
    const style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
  }
  return true;
}

/** Suspended auth/settings screens can retain prefilled inputs indefinitely.
 * Protect active forms, attachments, composer drafts and writes during updates. */
export function canApplyBrowserUpdate(root: ParentNode = document) {
  if (hasBlockingUpdateWork(root) || Array.from(root.querySelectorAll('.conversation-composer-surface, [data-review-composer-mode]')).some(isVisible)) return false;
  const active = document.activeElement;
  if (active instanceof Element && isVisible(active) && active.matches('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return false;
  const entries = root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('form input, form textarea');
  return !Array.from(entries).some(entry => (
    isVisible(entry) && !entry.disabled && !entry.readOnly && !['button','submit','reset','hidden','checkbox','radio','range','file','color'].includes(entry.type)
    && entry.value.trim().length > 0
  ));
}

/** Manual updates also protect uploads and attachments; empty composers remain safe to reload on request. */
export function hasBlockingUpdateWork(root: ParentNode = document) {
  const busy = Array.from(root.querySelectorAll('[aria-busy="true"]')).some(element => {
    // Retained screens can suspend a loading indicator indefinitely. Keep
    // protecting submissions and disabled pending actions even off-screen.
    if (element.matches('form, [role="form"], button:disabled, [role="button"][aria-disabled="true"]')) return true;
    return isVisible(element);
  });
  return hasUnsavedComposerWork(root) || busy
    || Array.from(root.querySelectorAll<HTMLInputElement>('input[type="file"]')).some(input => Boolean(input.files?.length));
}

export function reloadPwaPage() {
  window.location.reload();
}
