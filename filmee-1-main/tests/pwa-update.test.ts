import { afterEach, describe, expect, it } from 'vitest';
import { hasUnsavedComposerWork, hasBlockingUpdateWork } from '../utils/pwaUpdate';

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


describe('retained screen update guards', () => {
  afterEach(() => { document.body.innerHTML = ''; });
  it.each(['hidden', 'inert', 'aria-hidden="true"', 'style="display:none"'])(
    'ignores read-only loading indicators on a cached %s screen', attribute => {
      document.body.innerHTML = `<section ${attribute}><div aria-busy="true">Loading</div><button aria-busy="true">Loading stats</button></section><main>Current screen</main>`;
      expect(hasBlockingUpdateWork()).toBe(false);
    },
  );
  it('still blocks a visible loading indicator', () => {
    document.body.innerHTML = '<section aria-busy="true">Loading</section>';
    expect(hasBlockingUpdateWork()).toBe(true);
  });
  it.each(['<form aria-busy="true">Uploading</form>', '<button disabled aria-busy="true">Saving</button>'])(
    'protects pending writes even on cached screens: %s', content => {
      document.body.innerHTML = `<section hidden>${content}</section>`;
      expect(hasBlockingUpdateWork()).toBe(true);
    },
  );
  it('keeps protecting a hidden unsaved review', () => {
    document.body.innerHTML = '<section hidden data-review-composer-mode="page"><textarea>Keep my draft</textarea></section>';
    expect(hasBlockingUpdateWork()).toBe(true);
  });
});
