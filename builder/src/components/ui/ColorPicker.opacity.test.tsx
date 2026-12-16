// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ColorPicker from './ColorPicker';

vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ themeColors: { primary: '#123456', secondary: '#ABCDEF' } }) }));
vi.mock('../../contexts/AdminPreferencesContext', () => ({ useAdminPreferences: () => ({ preferences: { language: 'en' } }) }));
let root: Root;
let host: HTMLDivElement;
const changed = vi.fn();
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host); changed.mockReset();
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); delete window.EyeDropper; });
function query<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector); expect(element, selector).not.toBeNull(); return element!;
}
async function click(element: Element) { await act(async () => element.dispatchEvent(new MouseEvent('click', { bubbles: true }))); }
async function input(element: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, value);
  await act(async () => { element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true })); });
}
async function mount(value: string, showAlpha = true) {
  function Harness() {
    const [color, setColor] = useState(value);
    return <ColorPicker value={color} showAlpha={showAlpha} onChange={(next) => { setColor(next); changed(next); }} />;
  }
  await act(async () => root.render(<Harness />));
  await click(query('.color-picker-preview'));
  const custom = document.querySelector('.color-picker-palette-custom');
  if (custom) await click(custom);
}

describe('background color opacity', () => {
  it('does not apply a fallback color when browsing an empty highlight picker', async () => {
    await mount('');
    const hex = query<HTMLInputElement>('[aria-label="Hex color"]');
    await act(async () => hex.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
    await click(query('.color-picker-back'));
    expect(changed).not.toHaveBeenCalled();
  });
  it.each(['var(--theme-primary)', 'rebeccapurple'])('disables opacity for unresolved %s colors until a supported color is chosen', async (value) => {
    await mount(value);
    expect(query<HTMLInputElement>('[aria-label="Opacity"]').disabled).toBe(true);
    expect(query<HTMLInputElement>('[aria-label="Opacity percentage"]').disabled).toBe(true);
    await input(query('[aria-label="Opacity percentage"]'), '50');
    expect(changed).not.toHaveBeenCalled();
    await input(query('[aria-label="Hex color"]'), '123456');
    expect(query<HTMLInputElement>('[aria-label="Opacity percentage"]').disabled).toBe(false);
    await input(query('[aria-label="Opacity percentage"]'), '50');
    expect(changed).toHaveBeenLastCalledWith('#12345680');
  });
  it('retains opacity when choosing suggested site colors and keeps the selected tile', async () => {
    await act(async () => root.render(<ColorPicker value="#12345680" onChange={changed} showAlpha />));
    await click(query('.color-picker-preview'));
    expect(query<HTMLInputElement>('[aria-label="Opacity"]').value).toBe('50');
    expect(query('[aria-label="Primary: #123456"]').getAttribute('aria-pressed')).toBe('true');
    await click(query('[aria-label="Secondary: #ABCDEF"]'));
    expect(changed).toHaveBeenLastCalledWith('#ABCDEF80');
    expect(document.activeElement).toBe(query('.color-picker-preview'));
  });
  it('loads rgba opacity and preserves it when editing RGB or using the screen eyedropper', async () => {
    window.EyeDropper = class { open = async () => ({ sRGBHex: '#abcdef' }); };
    await mount('rgba(18, 52, 86, 0.25)');
    expect(query<HTMLInputElement>('[aria-label="Hex color"]').value).toBe('123456');
    expect(query<HTMLInputElement>('[aria-label="Opacity"]').value).toBe('25');
    await input(query('[aria-label="Hex color"]'), '112233');
    expect(changed).toHaveBeenLastCalledWith('#11223340');
    await click(query('[aria-label="Pick color from screen"]'));
    expect(changed).toHaveBeenLastCalledWith('#ABCDEF40');
  });
  it('edits full hex alpha and saves transparent, partial, and opaque colors', async () => {
    await mount('#12345680');
    expect(query<HTMLInputElement>('[aria-label="Opacity"]').value).toBe('50');
    await input(query('[aria-label="Hex color"]'), 'ABCDEF40');
    expect(changed).toHaveBeenLastCalledWith('#ABCDEF40');
    await input(query('[aria-label="Opacity"]'), '0');
    expect(changed).toHaveBeenLastCalledWith('#ABCDEF00');
    await input(query('[aria-label="Opacity percentage"]'), '50');
    expect(changed).toHaveBeenLastCalledWith('#ABCDEF80');
    await input(query('[aria-label="Opacity"]'), '100');
    expect(changed).toHaveBeenLastCalledWith('#ABCDEF');
  });
  it('keeps opacity during HSV changes and incomplete hex editing', async () => {
    await mount('#12345680');
    const hue = query('.color-picker-hue');
    Object.defineProperty(hue, 'setPointerCapture', { value: vi.fn() });
    vi.spyOn(hue, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 200, height: 100 } as DOMRect);
    await act(async () => hue.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 0, pointerId: 1, bubbles: true })));
    expect(changed.mock.lastCall?.[0]).toMatch(/^#[A-F0-9]{6}80$/);
    changed.mockClear();
    await input(query('[aria-label="Hex color"]'), '12');
    expect(changed).not.toHaveBeenCalled();
    expect(query<HTMLInputElement>('[aria-label="Opacity"]').value).toBe('50');
  });
  it('keeps ordinary palette and consent-style color controls opaque by default', async () => {
    await mount('#123456', false);
    expect(document.querySelector('[aria-label="Opacity"]')).toBeNull();
    await input(query('[aria-label="Hex color"]'), 'ABCDEF');
    expect(changed).toHaveBeenLastCalledWith('#ABCDEF');
  });
});
