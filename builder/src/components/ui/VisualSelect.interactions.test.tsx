// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import VisualSelect, { HORIZONTAL_ALIGN_OPTIONS, VERTICAL_ALIGN_OPTIONS, BUTTON_STYLE_OPTIONS, HEIGHT_OPTIONS, WIDTH_OPTIONS, SIZE_OPTIONS, BORDER_WIDTH_OPTIONS } from './VisualSelect';

const language = vi.hoisted(() => ({ prefix: '' }));
vi.mock('../../i18n', () => ({ useI18n: () => ({ text: (message: string) => `${language.prefix}${message}` }) }));
let host: HTMLDivElement;
let root: Root;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); language.prefix = ''; host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

describe('visual option selection', () => {
  it('reports the stored option value and reflects the controlled selection', () => {
    const onChange = vi.fn(); const options = [{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }];
    act(() => root.render(<VisualSelect label="Alignment" value="left" options={options} onChange={onChange} />));
    const left = host.querySelector<HTMLButtonElement>('[aria-label="Left"]')!, right = host.querySelector<HTMLButtonElement>('[aria-label="Right"]')!;
    expect(left.getAttribute('aria-pressed')).toBe('true'); expect(right.getAttribute('aria-pressed')).toBe('false');
    act(() => right.click()); expect(onChange).toHaveBeenCalledWith('right');
    act(() => root.render(<VisualSelect label="Alignment" value="right" options={options} onChange={onChange} />));
    expect(right.className).toContain('--selected'); expect(left.getAttribute('aria-pressed')).toBe('false');
    expect(right.type).toBe('button'); expect(host.querySelector('.visual-select-label')!.textContent).toBe('Alignment');
  });
  it('localizes accessible and visible labels while preserving technical values', () => {
    language.prefix = 'Translated: '; const onChange = vi.fn();
    act(() => root.render(<VisualSelect label="Layout" value="saved-id" options={[{ value: 'saved-id', label: 'Saved label' }]} onChange={onChange} />));
    const button = host.querySelector<HTMLButtonElement>('button')!;
    expect(button.title).toBe('Translated: Saved label'); expect(button.getAttribute('aria-label')).toBe('Translated: Saved label');
    expect(host.textContent).toContain('Translated: Layout');
    act(() => button.click()); expect(onChange).toHaveBeenCalledWith('saved-id');
  });
  it('handles empty choices and unmatched saved values without inventing a selection', () => {
    act(() => root.render(<VisualSelect value="old-value" options={[]} onChange={vi.fn()} />));
    expect(host.querySelector('label')).toBeNull(); expect(host.querySelectorAll('button')).toHaveLength(0);
    act(() => root.render(<VisualSelect value="old-value" options={[{ value: 'new-value', label: 'New' }]} onChange={vi.fn()} />));
    expect(host.querySelector('button')!.getAttribute('aria-pressed')).toBe('false');
  });
  it.each([
    ['horizontal alignment', HORIZONTAL_ALIGN_OPTIONS, 'left', '.visual-select-icon svg', 3],
    ['vertical alignment', VERTICAL_ALIGN_OPTIONS, 'top', '.visual-select-icon svg', 3],
    ['button style', BUTTON_STYLE_OPTIONS, 'solid', '.btn-preview', 3],
    ['height', HEIGHT_OPTIONS, 'auto', '.visual-select-icon', 3],
    ['width', WIDTH_OPTIONS, 'medium', '.visual-select-text', 4],
    ['size', SIZE_OPTIONS, 'md', '.visual-select-text', 7],
    ['border width', BORDER_WIDTH_OPTIONS, 'normal', '.visual-select-text', 3],
  ] as const)('renders the %s preset and keeps each option selectable', (_label, options, value, previewSelector, count) => {
    const onChange = vi.fn();
    act(() => root.render(<VisualSelect value={value} options={options} onChange={onChange} />));
    expect(host.querySelectorAll(previewSelector)).toHaveLength(count);
    const buttons = host.querySelectorAll<HTMLButtonElement>('button');
    expect(buttons).toHaveLength(options.length);
    for (let index = 0; index < buttons.length; index += 1) {
      act(() => buttons[index].click()); expect(onChange).toHaveBeenLastCalledWith(options[index].value);
    }
  });
  it('renders column counts with a one-column fallback for invalid legacy values', () => {
    const options = [{ value: '1', label: 'One' }, { value: '3', label: 'Three' }, { value: 'bad', label: 'Legacy' }, { value: '0', label: 'Auto' }];
    act(() => root.render(<VisualSelect value="3" options={options} onChange={vi.fn()} visualType="columns" columns={4} />));
    const buttons = host.querySelectorAll('button');
    expect([...buttons].map((button) => button.querySelectorAll('.visual-select-columns-preview-bar').length)).toEqual([1, 3, 1, 1]);
    expect(host.querySelector('.visual-select-options')!.getAttribute('style')).toContain('1.5rem');
    expect(host.querySelector('.visual-select-columns-preview')!.getAttribute('aria-hidden')).toBe('true');
  });
  it.each([
    ['slider-preset', [{ value: 'classic', label: 'Classic' }, { value: 'custom', label: 'Custom' }], '.visual-select-slider-preset', '4.5rem'],
    ['badge-position', [{ value: 'top-left', label: 'Top left' }, { value: 'bottom-right', label: 'Bottom right' }], '.visual-select-badge-position', '3.75rem'],
    ['hover-effect', [{ value: 'none', label: 'No hover' }, { value: 'underline', label: 'Underline' }], '.visual-select-hover-preview', '4.5rem'],
  ] as const)('renders %s previews with accessible options', (visualType, options, selector, minimumWidth) => {
    const onChange = vi.fn();
    act(() => root.render(<VisualSelect value={options[0].value} options={[...options]} onChange={onChange} visualType={visualType} />));
    expect(host.querySelectorAll(selector)).toHaveLength(2);
    expect(host.querySelector('.visual-select-options')!.getAttribute('style')).toContain(minimumWidth);
    const buttons = host.querySelectorAll<HTMLButtonElement>('button');
    expect(buttons[0].getAttribute('aria-label')).toBe(options[0].label);
    act(() => buttons[1].click()); expect(onChange).toHaveBeenCalledWith(options[1].value);
    if (visualType === 'hover-effect') { expect(buttons[0].querySelector('svg')).not.toBeNull(); expect(buttons[1].textContent).toBe('Link'); }
  });
  it('gives a custom preview precedence over its accompanying icon', () => {
    act(() => root.render(<VisualSelect value="custom" options={[{ value: 'custom', label: 'Custom', icon: <span>Icon</span>, preview: <span>Preview</span> }]} onChange={vi.fn()} />));
    expect(host.textContent).toBe('Preview'); expect(host.querySelector('button')!.getAttribute('aria-label')).toBe('Custom');
  });
});
