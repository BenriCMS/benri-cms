// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Quill from 'quill';
import RichTextEditor from './RichTextEditor';
import { parseSolidColor } from '../../utils/solidColor';

vi.mock('../../utils/fontCatalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/fontCatalog')>()),
  installFontCatalogLink: vi.fn(),
}));
vi.mock('../../contexts/AdminPreferencesContext', () => ({
  useAdminPreferences: () => ({ preferences: { language: 'en' } }),
}));
let root: Root;
let host: HTMLDivElement;
let saved = '';
function Harness({
  initial,
  editorKey = 'initial',
}: {
  initial: string;
  editorKey?: string;
}) {
  const [value, setValue] = useState(initial);
  return (
    <RichTextEditor
      key={editorKey}
      value={value}
      onChange={(next) => {
        saved = next;
        setValue(next);
      }}
    />
  );
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  saved = '';
  if (!Range.prototype.getBoundingClientRect)
    Range.prototype.getBoundingClientRect = () => ({
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
      width: 0,
      height: 0,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
  if (!Range.prototype.getClientRects)
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
async function click(element: Element) {
  await act(async () => (element as HTMLElement).click());
}
async function input(element: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value'
  )!.set!.call(element, value);
  await act(async () =>
    element.dispatchEvent(new Event('input', { bubbles: true }))
  );
}
it('applies partial highlight opacity to the retained selection and preserves it on reopen', async () => {
  const initial = '<p><strong>Keep</strong> <a href="/about">link</a></p>';
  await act(async () => root.render(<Harness initial={initial} />));
  const quill = Quill.find(host.querySelector('.ql-container')!) as Quill;
  await act(async () => {
    quill.focus();
    quill.setSelection(0, 4, 'api');
  });
  await click(
    host.querySelector('.rich-text-highlight-picker .color-picker-preview')!
  );
  const custom = document.querySelector('.color-picker-palette-custom');
  if (custom) await click(custom);
  await input(document.querySelector('[aria-label="Hex color"]')!, 'FFDD00');
  await input(
    document.querySelector('[aria-label="Opacity percentage"]')!,
    '40'
  );
  const background = quill.getFormat(0, 4).background as string;
  expect(parseSolidColor(background)?.hex).toBe('#FFDD00');
  expect(parseSolidColor(background)?.alpha).toBeCloseTo(0.4, 2);
  expect(saved).toContain('<strong');
  expect(saved).toContain('href="/about"');
  expect(quill.getText()).toBe('Keep link\n');
  await act(async () => root.unmount());
  root = createRoot(host);
  await act(async () =>
    root.render(<Harness initial={saved} editorKey="reopened" />)
  );
  const reopened = Quill.find(host.querySelector('.ql-container')!) as Quill;
  expect(
    parseSolidColor(reopened.getFormat(0, 4).background as string)?.alpha
  ).toBeCloseTo(0.4, 2);
  expect(reopened.getText()).toBe('Keep link\n');
});

it('uses silent cursor updates instead of highlighting the previously selected text', async () => {
  await act(async () => root.render(<Harness initial="<p>Keep link</p>" />));
  const quill = Quill.find(host.querySelector('.ql-container')!) as Quill;
  await act(async () => {
    quill.focus();
    quill.setSelection(0, 4, 'api');
    quill.deleteText(0, 4, 'user');
    quill.insertText(0, 'X', 'user');
    quill.setSelection(1, 0, 'silent');
  });
  await click(host.querySelector('.rich-text-highlight-picker .color-picker-preview')!);
  await click(document.querySelector('.color-picker-palette-custom')!);
  await input(document.querySelector('[aria-label="Hex color"]')!, 'FFDD00');
  expect(quill.getText()).toBe('X link\n');
  expect(quill.getContents().ops.every((op) => !op.attributes?.background)).toBe(true);
});
