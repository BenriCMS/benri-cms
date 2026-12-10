import { describe, expect, it, vi } from 'vitest';
import { captureFeatureGridEditingSession } from './featureGridEditingSession';

// Model the focus and DOM replacement contract without requiring browser globals.
function fixture() {
  const root = { activeElement: null as any };
  const range = { selectNodeContents: vi.fn(), collapse: vi.fn() };
  const selection = { removeAllRanges: vi.fn(), addRange: vi.fn() };
  const target: any = {
    contentEditable: 'false', textContent: 'Saved title',
    ownerDocument: { getSelection: () => selection, createRange: () => range },
    dispatchEvent: vi.fn(() => { target.contentEditable = 'true'; }),
    focus: vi.fn(() => { root.activeElement = target; }),
  };
  Object.defineProperty(target, 'innerText', {
    get: () => target.textContent,
    set: (value: string) => { target.textContent = value; },
    configurable: true,
  });
  const card: any = { children: [target] };
  const container: any = {
    children: [card],
    getRootNode: () => root,
    contains: (element: any) => element === target,
  };
  target.parentElement = card;
  card.parentElement = container;
  return { root, target, card, container, range, selection };
}

describe('Feature Grid keyboard editing across selection', () => {
  it('resumes the draft on the equivalent node after shadow content is replaced', () => {
    const old = fixture();
    old.target.contentEditable = 'true';
    old.target.textContent = 'Unsavedkeyboard draft';
    Object.defineProperty(old.target, 'innerText', { value: 'Unsaved\nkeyboard draft' });
    old.root.activeElement = old.target;
    const resume = captureFeatureGridEditingSession(old.container);
    expect(resume).not.toBeNull();
    const next = fixture();
    vi.stubGlobal('KeyboardEvent', class { constructor(public type: string, public options: any) {} });
    try {
      resume!(next.container);
      expect(next.target.dispatchEvent).toHaveBeenCalledWith(expect.objectContaining({ type: 'keydown', options: expect.objectContaining({ key: 'F2' }) }));
      expect(next.target.contentEditable).toBe('true');
      expect(next.target.textContent).toBe('Unsaved\nkeyboard draft');
      expect(next.root.activeElement).toBe(next.target);
      expect(next.selection.addRange).toHaveBeenCalledWith(next.range);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('does not resume a completed edit or a focused element outside the block', () => {
    const page = fixture();
    page.root.activeElement = page.target;
    expect(captureFeatureGridEditingSession(page.container)).toBeNull();
    page.root.activeElement = { contentEditable: 'true' };
    expect(captureFeatureGridEditingSession(page.container)).toBeNull();
  });
});
