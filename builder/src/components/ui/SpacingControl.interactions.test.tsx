// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import SpacingControl, { valueToPixels, pixelsToSpacing } from './SpacingControl';
import SliderControl from './SliderControl';
vi.mock('../../i18n', () => ({ useI18n: () => ({ text: (s: string) => s }) }));
let root: Root; let host: HTMLDivElement;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
for (const [value, expected] of [['', 32], [18, 18], ['none', 0], ['xs', 4], ['sm', 8], ['md', 16], ['lg', 24], ['xl', 32], ['2xl', 48], ['3xl', 64], ['1.5rem', 24], ['2em', 32], ['17px', 17], ['25%', 25], ['30', 30], ['unknown', 32]] as const) {
 it(`maps saved spacing ${JSON.stringify(value)} to its slider position`, () => { expect(valueToPixels(value)).toBe(expected); expect(pixelsToSpacing(expected)).toBe(`${expected}px`); });
}
it('synchronizes changed spacing props and emits pixel values from keyboard adjustments', async () => {
 const change = vi.fn(); await act(async () => root.render(<SpacingControl label="Gap" value="md" onChange={change} />));
 expect(host.querySelector('output')!.textContent).toBe('16px');
 const input = host.querySelector<HTMLInputElement>('input[type=range]')!; expect(host.querySelector('[aria-label=Gap]')).not.toBeNull();
 await act(async () => { input.focus(); input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true })); });
 expect(change).toHaveBeenLastCalledWith('17px');
 await act(async () => root.render(<SpacingControl label="Gap" value="3rem" onChange={change} />)); expect(host.querySelector('output')!.textContent).toBe('48px');
});
it('provides an accessible fallback label and preserves non-text display values', async () => {
 await act(async () => root.render(<SliderControl value={3} min={0} max={10} step={1} displayValue={<strong>Three</strong>} onChange={vi.fn()} />)); expect(host.querySelector('output strong')!.textContent).toBe('Three'); expect(host.querySelector('[aria-label=Value]')).not.toBeNull();
});
