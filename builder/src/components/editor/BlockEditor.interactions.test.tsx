// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BlockEditor from './BlockEditor';
import type { BlockNode, Plugin } from '../../api/client';
import textBlockDefinition from '../../../../core/src/blocks/definitions/text-block.json';

vi.mock('../../i18n', () => ({
  useI18n: () => ({ language: 'en', text: (message: string) => message }),
  getPluginLabel: (_id: string, name: string) => name,
}));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ themeColors: {} }) }));
vi.mock('../form/RichTextEditor', () => ({ default: () => null }));

let host: HTMLDivElement;
let root: Root;
let block: BlockNode;
const plugin = textBlockDefinition as unknown as Plugin;
const onUpdate = vi.fn((data: Record<string, unknown>) => {
  block = { ...block, data };
});
async function render() {
  await act(async () => root.render(<BlockEditor block={block} plugin={plugin} onUpdate={onUpdate} onDelete={() => {}} />));
}
async function clickAlignment(label: string) {
  const button = Array.from(host.querySelectorAll<HTMLButtonElement>('.visual-select-option')).find(button => button.title === label || button.getAttribute('aria-label') === label);
  expect(button, `alignment ${label}`).toBeDefined();
  await act(async () => button!.click());
}

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  block = { type: 'block', id: 'text-1', plugin: 'text-block', data: { content: '', align: 'left', color: '#111111', extension: { enabled: false } } };
  onUpdate.mockClear();
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe('Text Block sidebar and canvas edits', () => {
  it('retains canvas content, formatting, color and unknown fields when changing alignment', async () => {
    await render();
    const content = '<p><strong>New canvas text</strong> <a href="/contact">Contact</a></p>';
    block = { ...block, data: { ...block.data, content, color: '#abcdef', extension: { enabled: true }, newExtension: 'keep' } };
    await render();
    await clickAlignment('Center');
    expect(block.data).toMatchObject({ content, align: 'center', color: '#abcdef', extension: { enabled: true }, newExtension: 'keep' });
    await render();
    await clickAlignment('Right');
    expect(block.data).toMatchObject({ content, align: 'right', color: '#abcdef', newExtension: 'keep' });
    // Reopening the editor with the current block retains content and settings.
    await act(async () => root.unmount());
    root = createRoot(host);
    await render();
    await clickAlignment('Left');
    expect(block.data).toMatchObject({ content, align: 'left', color: '#abcdef', extension: { enabled: true }, newExtension: 'keep' });
  });
});
