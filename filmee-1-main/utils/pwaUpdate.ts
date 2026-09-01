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
