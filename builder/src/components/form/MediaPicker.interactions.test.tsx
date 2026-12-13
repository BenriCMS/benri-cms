// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MediaPicker from './MediaPicker';
import { mediaApi } from '../../api/client';

vi.mock('../../contexts/AdminPreferencesContext', () => ({ useAdminPreferences: () => ({ preferences: { language: 'en' } }) }));
vi.mock('../ui', () => ({ ModalDialog: ({ isOpen, title, children, footer, onOpenChange }: any) => isOpen ? <section role="dialog"><h2>{title}</h2><button onClick={() => onOpenChange(false)}>Close</button>{children}{footer}</section> : null }));
let root: Root;
let container: HTMLDivElement;
const changed = vi.fn();
const images = [{ url: '/one.jpg', filename: 'One' }, { url: '/two.jpg', filename: 'Two' }];
beforeEach(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; container = document.createElement('div'); document.body.append(container); root = createRoot(container); changed.mockReset(); vi.spyOn(mediaApi, 'list').mockResolvedValue(images as any); vi.spyOn(mediaApi, 'upload').mockResolvedValue({ url: '/uploaded.jpg' } as any); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });
function query<T extends Element = HTMLElement>(selector: string): T { const item = container.querySelector<T>(selector); expect(item, selector).not.toBeNull(); return item!; }
function button(text: string) { const item = [...container.querySelectorAll('button')].find((item) => item.textContent?.trim() === text); expect(item, text).toBeDefined(); return item!; }
async function click(item: Element) { await act(async () => item.dispatchEvent(new MouseEvent('click', { bubbles: true }))); }
async function input(item: HTMLInputElement, value: string) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(item, value); await act(async () => { item.dispatchEvent(new Event('input', { bubbles: true })); item.dispatchEvent(new Event('change', { bubbles: true })); }); }
async function mount(multiple = false, initial: string[] = []) { function Harness() { const [values, setValues] = useState(initial); const change = (next: string[]) => { changed(next); setValues(next); }; return multiple ? <MediaPicker multiple label="Images" value={values} onChange={change} /> : <MediaPicker label="Image" value={values[0] || ''} onChange={(next) => { changed(next); setValues(next ? [next] : []); }} />; } await act(async () => root.render(<Harness />)); }
async function upload(files: File[]) { const item = query<HTMLInputElement>('input[type="file"]'); Object.defineProperty(item, 'files', { configurable: true, value: files }); await act(async () => item.dispatchEvent(new Event('change', { bubbles: true }))); }

describe('media picker selection and upload', () => {
  it('selects one library image only after confirmation and supports clearing it', async () => {
    await mount(); await click(query('.media-picker__choose')); await click(button('One')); expect(changed).not.toHaveBeenCalled();
    await click(button('Use selected image')); expect(changed).toHaveBeenLastCalledWith('/one.jpg'); expect(container.querySelector('[role="dialog"]')).toBeNull();
    await click(button('Remove')); expect(changed).toHaveBeenLastCalledWith('');
  });
  it('cancels selection without modifying the saved value', async () => {
    await mount(false, ['/one.jpg']); await click(query('.media-picker__choose')); await click(button('Two')); await click(button('Cancel')); expect(changed).not.toHaveBeenCalled(); expect(query<HTMLImageElement>('.media-picker__preview img').getAttribute('src')).toBe('/one.jpg');
  });
  it('toggles multiple images and deduplicates URL additions', async () => {
    await mount(true, ['/one.jpg']); await click(query('.media-picker__choose')); await click(button('One')); await click(button('Two'));
    await click(button('Insert from URL')); await input(query<HTMLInputElement>('#media-picker-link'), ' /two.jpg '); await click(button('Add URL to selection'));
    expect(query('.media-picker__confirm').textContent).toContain('(1)');
    await input(query<HTMLInputElement>('#media-picker-link'), '/three.jpg'); await click(button('Add URL to selection')); await click(query('.media-picker__confirm'));
    expect(changed).toHaveBeenLastCalledWith(['/two.jpg', '/three.jpg']);
    await click(button('Remove')); expect(changed).toHaveBeenLastCalledWith([]);
  });
  it('accepts a direct URL for a single image', async () => {
    await mount(); await click(query('.media-picker__choose')); await click(button('Insert from URL')); await input(query<HTMLInputElement>('#media-picker-link'), 'https://images.test/a.jpg');
    await click(button('Use selected image')); expect(changed).toHaveBeenLastCalledWith('https://images.test/a.jpg');
  });
  it('uploads files, refreshes the library, and confirms the uploaded image', async () => {
    await mount(); await click(query('.media-picker__choose')); await click(button('Upload files'));
    const file = new File(['image'], 'uploaded.png', { type: 'image/png' }); await upload([file]);
    expect(mediaApi.upload).toHaveBeenCalledWith(file); expect(mediaApi.list).toHaveBeenCalledTimes(2);
    await click(button('Use selected image')); expect(changed).toHaveBeenLastCalledWith('/uploaded.jpg');
  });
  it('merges uploaded files with an existing multiple selection without duplicates', async () => {
    await mount(true, ['/uploaded.jpg']); await click(query('.media-picker__choose')); await upload([new File(['a'], 'first.png'), new File(['b'], 'second.png')]);
    await click(query('.media-picker__confirm')); expect(changed).toHaveBeenLastCalledWith(['/uploaded.jpg']);
  });
  it.each([[405, 'Upload route is not active'], [413, 'File too large'], [500, 'Could not upload this image.']] as const)('shows upload errors for HTTP %s and keeps the dialog open', async (status, message) => {
    vi.mocked(mediaApi.upload).mockRejectedValue({ response: { status, data: status === 413 ? { error: 'File too large' } : {} } });
    await mount(); await click(query('.media-picker__choose')); await upload([new File(['image'], 'upload.png')]);
    expect(query('[role="alert"]').textContent).toContain(message); expect(container.querySelector('[role="dialog"]')).not.toBeNull(); expect(changed).not.toHaveBeenCalled();
  });
  it('shows a load error while keeping URL selection available', async () => {
    vi.mocked(mediaApi.list).mockRejectedValue(new Error('offline')); await mount(); await click(query('.media-picker__choose'));
    expect(query('[role="alert"]').textContent).toContain('Could not load the media library'); await click(button('Insert from URL')); expect(container.querySelector('#media-picker-link')).not.toBeNull();
  });
});
