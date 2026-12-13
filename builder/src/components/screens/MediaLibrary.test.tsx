// @vitest-environment happy-dom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import MediaLibrary from './MediaLibrary';
import { mediaApi, type MediaItem } from '../../api/client';
vi.mock('../../i18n', () => ({ useI18n: () => ({ text: (s: string, values?: Record<string, unknown>) => s.replace(/\{(\w+)\}/g, (_, key) => String(values?.[key])) }) }));
vi.mock('../../api/client', () => ({ mediaApi: { list: vi.fn(), upload: vi.fn(), delete: vi.fn() } }));
// Keep focus trapping and portal placement outside this screen's API/state contract.
vi.mock('../ui/ModalDialog', () => ({ default: ({ isOpen, children, onOpenChange }: { isOpen: boolean; children: ReactNode; onOpenChange: (open: boolean) => void }) => isOpen ? <div role="dialog"><button onClick={() => onOpenChange(false)}>Close details</button>{children}</div> : null }));
let root: Root; let host: HTMLDivElement;
const image: MediaItem = { url: '/uploads/image.png', filename: 'image.png', content_type: 'image/png', size: 1024, usage: [] };
beforeEach(() => {
 vi.resetAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
 host = document.createElement('div'); document.body.append(host); root = createRoot(host);
 vi.mocked(mediaApi.list).mockResolvedValue([{ ...image }]);
 vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
async function mount() { await act(async () => root.render(<MediaLibrary />)); }
async function click(label: string) { const b = [...host.querySelectorAll('button')].find(x => x.textContent === label); expect(b, label).toBeTruthy(); await act(async () => b!.click()); }
async function upload(files: File[]) {
 const input = host.querySelector('input[type=file]') as HTMLInputElement; Object.defineProperty(input, 'files', { configurable: true, value: files });
 await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
}
it('reports load failures and an empty media library', async () => {
 vi.mocked(mediaApi.list).mockRejectedValue(new Error('offline')); await mount(); expect(host.querySelector('[role=alert]')?.textContent).toBe('Could not load the media library.');
 await act(async () => root.render(<div />)); vi.mocked(mediaApi.list).mockResolvedValue([]); await mount(); expect(host.textContent).toContain('No images yet');
});
it.each([[123, '123 B'], [2048, '2 KB'], [1572864, '1.5 MB']])('formats %i bytes as %s without inventing usage locations', async (size, label) => {
 vi.mocked(mediaApi.list).mockResolvedValue([{ ...image, size: Number(size) }]); await mount(); expect(host.textContent).toContain(label); expect(host.textContent).not.toContain('Usage locations');
 await click('View details'); expect(host.querySelector('[role=dialog]')).toBeTruthy(); expect(host.textContent).not.toContain('Website usage'); await click('Close details'); expect(host.querySelector('[role=dialog]')).toBeNull();
});
it('copies a URL independently of opening details', async () => {
 await mount(); await click('Copy URL'); expect(navigator.clipboard.writeText).toHaveBeenCalledWith(image.url); expect(host.textContent).toContain('Copied'); expect(host.querySelector('[role=dialog]')).toBeNull();
});
it('uploads all selected files then refreshes and clears the file input', async () => {
 await mount(); const files = [new File(['a'], 'a.png'), new File(['b'], 'b.png')]; await upload(files);
 expect(mediaApi.upload).toHaveBeenCalledTimes(2); expect(mediaApi.upload).toHaveBeenNthCalledWith(1, files[0]); expect(mediaApi.upload).toHaveBeenNthCalledWith(2, files[1]); expect(mediaApi.list).toHaveBeenCalledTimes(2); expect(host.querySelector('input')?.value).toBe('');
});
it.each([undefined, 'Unsupported image format'])('reports upload failures with the server message when supplied', async message => {
 await mount(); vi.mocked(mediaApi.upload).mockRejectedValue({ response: { data: { error: message } } }); await upload([new File(['a'], 'a.png')]);
 expect(host.querySelector('[role=alert]')?.textContent).toBe(message || 'Could not upload the image.');
 expect([...host.querySelectorAll('button')].find(b => b.textContent === 'Upload images')?.disabled).toBe(false);
});
it('requires confirmation to delete and removes successful deletions from the grid', async () => {
 await mount(); await click('View details'); await click('Delete image'); await click('Cancel'); expect(mediaApi.delete).not.toHaveBeenCalled();
 await click('Delete image'); await click('Delete permanently'); expect(mediaApi.delete).toHaveBeenCalledWith('image.png'); expect(host.querySelector('[role=dialog]')).toBeNull(); expect(host.textContent).toContain('No images yet');
});
it.each([undefined, [{ kind: 'page', id: 'home', title: 'Homepage', status: 'draft' }]])('disables deletion when usage is unknown or present', async usage => {
 vi.mocked(mediaApi.list).mockResolvedValue([{ ...image, usage }]); await mount(); await click('View details'); expect([...host.querySelectorAll('button')].find(b => b.textContent === 'Delete image')?.disabled).toBe(true);
 if (usage) { expect(host.textContent).toContain('Homepage'); expect(host.textContent).toContain('page · draft'); }
});
it('refreshes usage after a deletion conflict and keeps the image visible', async () => {
 await mount(); await click('View details'); vi.mocked(mediaApi.delete).mockRejectedValue({ response: { status: 409 } }); vi.mocked(mediaApi.list).mockResolvedValue([{ ...image, usage: [{ kind: 'page', id: 'home', title: 'Homepage' }] }]);
 await click('Delete image'); await click('Delete permanently'); expect(host.textContent).toContain('This image is in use.'); expect(host.textContent).toContain('Homepage'); expect(host.querySelector('[role=dialog]')).toBeTruthy();
});
it('keeps delete failures visible when refreshing usage also fails', async () => {
 await mount(); await click('View details'); vi.mocked(mediaApi.delete).mockRejectedValue({ response: { status: 409 } }); vi.mocked(mediaApi.list).mockRejectedValue(new Error('offline'));
 await click('Delete image'); await click('Delete permanently'); expect(host.querySelector('[role=alert]')?.textContent).toContain('This image is in use.');
});
it('supports retrying a failed deletion', async () => {
 await mount(); await click('View details'); vi.mocked(mediaApi.delete).mockRejectedValueOnce(new Error('offline'));
 await click('Delete image'); await click('Delete permanently'); expect(host.textContent).toContain('Could not delete the image.'); await click('Delete permanently'); expect(host.querySelector('[role=dialog]')).toBeNull();
});
