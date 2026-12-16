// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ColorPicker from './ColorPicker';
import GradientPicker from './GradientPicker';

const palette = vi.hoisted(() => ({ colors: { primary: '#123456', secondary: '#ABCDEF' } as Record<string, string> }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ themeColors: palette.colors }) }));
vi.mock('../../contexts/AdminPreferencesContext', () => ({ useAdminPreferences: () => ({ preferences: { language: 'en' } }) }));
let root: Root;
let container: HTMLDivElement;
const changed = vi.fn();
beforeEach(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; container = document.createElement('div'); document.body.append(container); root = createRoot(container); changed.mockReset(); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); delete window.EyeDropper; });
function query<T extends Element = HTMLElement>(selector: string): T { const item = document.querySelector<T>(selector); expect(item, selector).not.toBeNull(); return item!; }
async function click(element: Element) { await act(async () => element.dispatchEvent(new MouseEvent('click', { bubbles: true }))); }
async function input(element: HTMLInputElement, value: string) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, value); await act(async () => { element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true })); }); }
async function color(value = '#FF0000', defaultColor = '#FFFFFF', custom = true) { function Harness() { const [draft, setDraft] = useState(value); return <ColorPicker value={draft} defaultColor={defaultColor} onChange={(next) => { changed(next); setDraft(next); }} label="Primary" />; } await act(async () => root.render(<Harness />)); await click(query('.color-picker-preview')); if (custom) await click(query('[aria-label="Choose a custom color"]')); }
async function gradient(value = '') { function Harness() { const [draft, setDraft] = useState(value); return <GradientPicker value={draft} label="Gradient" themeColors={{ primary: '#123456', secondary: '#ABCDEF' }} onChange={(next) => { changed(next); setDraft(next); }} />; } await act(async () => root.render(<Harness />)); }

describe('solid color selection', () => {
  it('keeps focus on usable controls when switching views, selecting a palette color, and dismissing', async () => {
    await color('#FF0000', '#FFFFFF', false);
    expect(document.activeElement).toBe(query('.color-picker-palette-tile'));
    const custom = query<HTMLButtonElement>('[aria-label="Choose a custom color"]');
    await act(async () => custom.focus());
    await click(custom);
    expect(document.activeElement).toBe(query('[aria-label="Hex color"]'));
    expect(changed).not.toHaveBeenCalled();
    const back = query<HTMLButtonElement>('.color-picker-back');
    await act(async () => back.focus());
    await click(back);
    expect(document.activeElement).toBe(query('[aria-label="Choose a custom color"]'));
    const swatch = query<HTMLButtonElement>('[aria-label="Secondary: #ABCDEF"]');
    await act(async () => swatch.focus());
    await click(swatch);
    expect(changed).toHaveBeenLastCalledWith('#ABCDEF');
    expect(document.activeElement).toBe(query('.color-picker-preview'));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await click(query('.color-picker-preview'));
    expect(document.activeElement).toBe(query('[aria-label="Secondary: #ABCDEF"]'));
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(document.activeElement).toBe(query('.color-picker-preview'));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
  it('opens the saved site palette first, applies a suggested color, and resets to palette on reopen', async () => {
    await color('#FF0000', '#FFFFFF', false);
    expect(document.querySelector('.color-picker-saturation')).toBeNull();
    expect(document.querySelectorAll('.color-picker-palette-tile')).toHaveLength(3);
    await click(query('[aria-label="Secondary: #ABCDEF"]'));
    expect(changed).toHaveBeenLastCalledWith('#ABCDEF');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await click(query('.color-picker-preview'));
    expect(query('[aria-label="Secondary: #ABCDEF"]').getAttribute('aria-pressed')).toBe('true');
    await click(query('[aria-label="Choose a custom color"]'));
    expect(document.querySelector('.color-picker-saturation')).not.toBeNull();
    await click(query('.color-picker-back'));
    expect(document.querySelector('.color-picker-saturation')).toBeNull();
  });
  it('keeps focus inside the picker when entering and leaving custom colors', async () => {
    await color('#FF0000', '#FFFFFF', false);
    const custom = query<HTMLButtonElement>('[aria-label="Choose a custom color"]');
    custom.focus();
    await click(custom);
    expect(document.activeElement).toBe(query('[aria-label="Hex color"]'));
    await click(query('.color-picker-back'));
    expect(document.activeElement).toBe(query('[aria-label="Choose a custom color"]'));
  });
  it('returns focus to the trigger after a palette selection', async () => {
    await color('#FF0000', '#FFFFFF', false);
    const tile = query<HTMLButtonElement>('[aria-label="Secondary: #ABCDEF"]');
    tile.focus();
    await click(tile);
    expect(document.activeElement).toBe(query('.color-picker-preview'));
    await click(query('.color-picker-preview'));
    await click(query('[aria-label="Choose a custom color"]'));
    expect(query<HTMLInputElement>('[aria-label="Hex color"]').value).toBe('ABCDEF');
  });
  it.each(['rgb(12, 34, 56)', 'rebeccapurple'])('does not replace a selected %s palette color with an unchanged stale hex draft', async (cssColor) => {
    const saved = palette.colors;
    palette.colors = { primary: cssColor };
    try {
      await color('#FF0000', '#FFFFFF', false);
      await click(query(`[aria-label="Primary: ${cssColor}"]`));
      expect(changed).toHaveBeenLastCalledWith(cssColor);
      await click(query('.color-picker-preview'));
      await click(query('[aria-label="Choose a custom color"]'));
      const hex = query<HTMLInputElement>('[aria-label="Hex color"]');
      expect(hex.value).not.toBe('FF0000');
      changed.mockClear();
      await act(async () => hex.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
      await act(async () => hex.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
      expect(changed).not.toHaveBeenCalled();
      await input(hex, '12abef');
      expect(changed).toHaveBeenLastCalledWith('#12ABEF');
    } finally { palette.colors = saved; }
  });
  it('retains the custom picker when no palette is available and closes on Escape', async () => {
    const saved = palette.colors; palette.colors = {};
    try {
      await color('#FF0000', '#FFFFFF', false);
      expect(document.querySelectorAll('.color-picker-palette-tile')).toHaveLength(1);
      await click(query('[aria-label="Choose a custom color"]'));
      expect(document.querySelector('[aria-label="Hex color"]')).not.toBeNull();
      await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      expect(document.activeElement).toBe(query('.color-picker-preview'));
    } finally { palette.colors = saved; }
  });
  it('normalizes typed hex values and commits on Enter without accepting incomplete input', async () => {
    await color(); await input(query<HTMLInputElement>('[aria-label="Hex color"]'), '12abef'); expect(changed).toHaveBeenLastCalledWith('#12ABEF');
    const hex = query<HTMLInputElement>('[aria-label="Hex color"]');
    await act(async () => hex.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(hex.value).toBe('12ABEF');
    changed.mockClear(); await input(hex, '12');
    await act(async () => hex.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
    expect(changed).not.toHaveBeenCalled(); expect(hex.value).toBe('12ABEF');
  });
  it('does not resubmit an unchanged hex color when focus leaves the custom controls', async () => {
    await color('#12ABEF');
    const hex = query<HTMLInputElement>('[aria-label="Hex color"]');
    changed.mockClear();
    await act(async () => hex.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    await act(async () => hex.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
    expect(changed).not.toHaveBeenCalled();
    expect(hex.value).toBe('12ABEF');
  });
  it('restores a default and clears the selected color while closing its popup', async () => {
    await color(); await click([...document.querySelectorAll('button')].find((item) => item.textContent === 'Reset')!);
    expect(changed).toHaveBeenLastCalledWith('#FFFFFF');
    await click([...document.querySelectorAll('button')].find((item) => item.textContent === 'Clear color')!);
    expect(changed).toHaveBeenLastCalledWith(''); expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(query('.color-picker-preview'));
  });
  it('closes on an outside click but keeps the picker open during internal interaction', async () => {
    await color(); await act(async () => query('[role="dialog"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))); expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    await act(async () => document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))); expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
  it('updates saturation and hue using pointer coordinates, clamping outside the picker', async () => {
    await color();
    for (const [selector, x, y] of [['.color-picker-saturation', 100, 50], ['.color-picker-hue', 100, 0]] as const) {
      const picker = query(selector); Object.defineProperty(picker, 'setPointerCapture', { value: vi.fn() });
      vi.spyOn(picker, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 200, height: 100 } as DOMRect);
      await act(async () => picker.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, pointerId: 1, bubbles: true })));
      expect(changed).toHaveBeenCalled();
      await act(async () => picker.dispatchEvent(new PointerEvent('pointermove', { clientX: 300, clientY: -10, buttons: 1, pointerId: 1, bubbles: true })));
    }
    expect(changed.mock.calls.every(([value]) => /^#[0-9A-F]{6}$/.test(value))).toBe(true);
    await act(async () => { window.dispatchEvent(new Event('resize')); window.dispatchEvent(new Event('scroll')); });
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });
  it('accepts a screen eyedropper selection and safely handles cancellation', async () => {
    const open = vi.fn().mockResolvedValueOnce({ sRGBHex: '#123456' }).mockRejectedValueOnce(new Error('cancelled'));
    window.EyeDropper = class { open = open; };
    await color(); await click(query('[aria-label="Pick color from screen"]')); expect(changed).toHaveBeenLastCalledWith('#123456');
    changed.mockClear(); await click(query('[aria-label="Pick color from screen"]')); expect(changed).not.toHaveBeenCalled();
  });
});

describe('gradient selection', () => {
  it('emits theme-based presets and switches between presets and custom settings', async () => {
    await gradient(); await click(query('[title="Primary to Secondary"]')); expect(changed).toHaveBeenLastCalledWith('linear-gradient(135deg, #123456 0%, #ABCDEF 100%)');
    await click(query('.gradient-picker-tabs button:last-child')); expect(document.querySelector('.gradient-picker-custom')).not.toBeNull();
    await click(query('.gradient-picker-tabs button:first-child')); expect(document.querySelectorAll('.gradient-preset')).toHaveLength(8);
  });
  it('parses saved stops, edits direction and stop colors/positions, and bounds stop counts', async () => {
    await gradient('linear-gradient(90deg, #FF0000 20%, #0000FF 80%)'); await click(query('.gradient-picker-tabs button:last-child'));
    expect(query<HTMLInputElement>('.gradient-stop-position').value).toBe('20');
    await click(query('[title="Vertical"]')); expect(changed.mock.calls[changed.mock.calls.length - 1][0]).toContain('180deg');
    await input(query<HTMLInputElement>('.gradient-stop-color-input'), '#00ff00'); expect(changed.mock.calls[changed.mock.calls.length - 1][0]).toContain('#00ff00 20%');
    await input(query<HTMLInputElement>('.gradient-stop-position'), '45'); expect(changed.mock.calls[changed.mock.calls.length - 1][0]).toContain('45%');
    for (let count = 2; count < 5; count++) await click(query('.gradient-add-stop'));
    expect(document.querySelectorAll('.gradient-stop')).toHaveLength(5); expect(document.querySelector('.gradient-add-stop')).toBeNull();
    for (let count = 5; count > 2; count--) await click(query('.gradient-stop-remove'));
    expect(document.querySelectorAll('.gradient-stop')).toHaveLength(2); expect(document.querySelector('.gradient-stop-remove')).toBeNull();
  });
});
