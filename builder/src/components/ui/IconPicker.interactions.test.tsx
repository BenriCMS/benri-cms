// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import IconPicker, { IconPreview } from './IconPicker';
vi.mock('../../i18n', () => ({ useI18n: () => ({ text: (s: string, values?: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, key) => values?.[key] || key) }) }));
// Keep the third-party icon catalogue small; exercise the real picker, filtering and SVG serialization.
vi.mock('react-icons/pi', () => ({ PiHouse: () => <svg viewBox="0 0 24 24"><path d="M0 0" /></svg>, PiArrowRight: () => <svg><path d="M1 1" /></svg>, PiHouseBold: () => <svg />, NotAnIcon: 'invalid' }));
let root: Root; let host: HTMLDivElement;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
async function mount(props: Partial<React.ComponentProps<typeof IconPicker>> = {}) { const change = vi.fn(); await act(async () => root.render(<IconPicker label="Choose a symbol" value="" onChange={change} {...props} />)); return change; }
async function click(selector: string) { const element = document.querySelector<HTMLElement>(selector); expect(element, selector).toBeTruthy(); await act(async () => element!.click()); }
async function filter(value: string) { const element = document.querySelector<HTMLInputElement>('.icon-picker-search')!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, value); await act(async () => element.dispatchEvent(new Event('input', { bubbles: true }))); }
async function tab(name: string) { const element = [...document.querySelectorAll<HTMLButtonElement>('.icon-picker-tabs button')].find(e => e.textContent === name)!; await act(async () => element.click()); }
it('filters names and selects the stored icon identifier', async () => {
 const change = await mount({ description: 'Choose a saved icon' }); await click('.icon-picker-trigger'); await filter(' HOUSE '); expect(document.querySelectorAll('.icon-picker-option')).toHaveLength(1);
 await click('.icon-picker-option'); expect(change).toHaveBeenCalledWith('house'); expect(document.querySelector('.icon-picker-popover')).toBeNull();
});
for (const combined of [true, false]) {
 it(`serializes rich icons with ${combined ? 'a combined' : 'separate'} value and type callbacks`, async () => {
  const type = vi.fn(); const combinedChange = vi.fn(); const change = await mount({ mode: 'rich', onChangeWithType: combined ? combinedChange : undefined, onChangeType: type }); await click('.icon-picker-trigger'); await click('[aria-label=House]');
  const svg = (combined ? combinedChange : change).mock.calls[0][0]; expect(svg).toContain('<svg'); expect(svg).toContain('data-phosphor-icon="house"');
  if (combined) { expect(combinedChange).toHaveBeenCalledWith(svg, 'svg'); expect(change).not.toHaveBeenCalled(); } else expect(type).toHaveBeenCalledWith('svg');
 });
}
for (const combined of [true, false]) {
 it(`selects emoji and its type through ${combined ? 'a combined callback' : 'separate callbacks'}`, async () => {
  const type = vi.fn(); const valueAndType = vi.fn(); const change = await mount({ value: '🌟', onChangeWithType: combined ? valueAndType : undefined, onChangeType: type }); await click('.icon-picker-trigger'); await filter('🌟');
  const option = document.querySelector<HTMLButtonElement>('.icon-picker-option')!; expect(option.textContent).toBe('🌟'); await act(async () => option.click());
  if (combined) { expect(valueAndType).toHaveBeenCalledWith('🌟', 'emoji'); expect(change).not.toHaveBeenCalled(); } else { expect(change).toHaveBeenCalledWith('🌟'); expect(type).toHaveBeenCalledWith('emoji'); }
 });
}
it('switches tabs, explains image uploads and removes the current icon', async () => {
 const change = await mount({ value: 'house' }); await click('.icon-picker-trigger'); await tab('Upload'); expect(document.body.textContent).toContain('Paste an image URL'); await tab('Emoji'); await filter('no-such-emoji-identifier'); expect(document.querySelectorAll('.icon-picker-option')).toHaveLength(0); await tab('Icons'); await tab('Remove'); expect(change).toHaveBeenCalledWith(''); expect(document.querySelector('.icon-picker-popover')).toBeNull();
});
it('hides upload when disabled and closes only for clicks outside the trigger and popover', async () => {
 await mount({ allowUpload: false }); await click('.icon-picker-trigger'); expect([...document.querySelectorAll('.icon-picker-tabs button')].some(e => e.textContent === 'Upload')).toBe(false);
 await act(async () => document.querySelector('.icon-picker-search')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))); expect(document.querySelector('.icon-picker-popover')).not.toBeNull();
 await act(async () => host.querySelector('.icon-picker-trigger')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))); expect(document.querySelector('.icon-picker-popover')).not.toBeNull();
 await act(async () => document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))); expect(document.querySelector('.icon-picker-popover')).toBeNull();
});
it('keeps the popover inside the viewport above a low trigger and repositions on resize and scroll', async () => {
 await mount(); vi.spyOn(host.querySelector('.icon-picker-trigger')!, 'getBoundingClientRect').mockReturnValue({ x: 900, left: 900, right: 1000, top: 700, bottom: 740, width: 100, height: 40, y: 700, toJSON: () => ({}) });
 await click('.icon-picker-trigger'); const popover = document.querySelector<HTMLElement>('.icon-picker-popover')!; expect(parseFloat(popover.style.top)).toBeLessThan(700); expect(parseFloat(popover.style.left)).toBeLessThan(900);
 await act(async () => { window.dispatchEvent(new Event('resize')); window.dispatchEvent(new Event('scroll')); }); expect(popover.style.width).toBe('300px');
});
for (const [value, selector] of [['', '.icon-picker-empty'], ['not-an-icon', '.icon-picker-empty'], ['star', 'svg'], ['🌟', '.icon-picker-emoji-preview'], ['<svg data-custom="yes"></svg>', '[data-custom=yes]'], ['house', 'svg']]) {
 it(`renders the saved symbol format ${value || 'empty'}`, async () => { await act(async () => root.render(<IconPreview name={value} />)); expect(host.querySelector(selector)).not.toBeNull(); });
}
it('recognizes saved serialized SVGs as the selected catalogue icon', async () => {
 await mount({ value: '<svg data-phosphor-icon="house"></svg>' }); expect(host.querySelector('button')!.getAttribute('aria-label')).toBe('Selected icon: House'); await click('.icon-picker-trigger'); expect(document.querySelector('.icon-picker-option--selected')!.getAttribute('aria-label')).toBe('House');
});
