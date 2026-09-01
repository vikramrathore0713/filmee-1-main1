import { afterEach, describe, expect, it } from 'vitest';
import { hasUnsavedComposerWork } from '../utils/pwaUpdate';

describe('PWA update draft guard', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('allows a waiting update on a blank review screen', () => {
    document.body.innerHTML = `
      <main data-review-composer-mode="page">
        <input type="radio" name="verdict" />
        <textarea aria-label="Review text"></textarea>
      </main>
    `;

    expect(hasUnsavedComposerWork()).toBe(false);
  });

  it('keeps a waiting update from discarding a review draft', () => {
    document.body.innerHTML = `
      <main data-review-composer-mode="page">
        <input type="radio" name="verdict" checked />
        <textarea aria-label="Review text">A memorable feature.</textarea>
      </main>
    `;

    expect(hasUnsavedComposerWork()).toBe(true);
  });
});
