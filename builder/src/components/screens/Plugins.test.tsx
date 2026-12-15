// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Plugins from './Plugins';
import { pluginsApi, type Plugin } from '../../api/client';
vi.mock('../../i18n', () => ({ useI18n: () => ({ language: 'en', text: (s: string, values?: Record<string, unknown>) => s.replace(/\{(\w+)\}/g, (_, key) => String(values?.[key])) }), getPluginLabel: (_: string, name: string) => name }));
vi.mock('../../api/client', () => ({ pluginsApi: { list: vi.fn(), install: vi.fn(), uninstall: vi.fn(), enable: vi.fn(), disable: vi.fn(), update: vi.fn() } }));
let root: Root; let host: HTMLDivElement;
const plugin = { id: 'seo', name: 'SEO', version: '2', installed_version: '1', optional: true, installed: true, enabled: true, status: 'enabled', update_available: true, schema: {}, ui_config: {}, metadata: { settings_path: '/plugins/seo' } } as Plugin;
beforeEach(() => {
 vi.resetAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.spyOn(window, 'confirm').mockReturnValue(true);
 host = document.createElement('div'); document.body.append(host); root = createRoot(host);
 vi.mocked(pluginsApi.list).mockResolvedValue([{ ...plugin }, { ...plugin, id: 'native', name: 'Native', optional: false }]);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
async function mount() { await act(async () => root.render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Plugins /></MemoryRouter>)); }
async function click(label: string) { const b = [...host.querySelectorAll('button')].find(x => x.textContent === label) || [...host.querySelectorAll('button')].find(x => x.textContent?.startsWith(label)); expect(b, label).toBeTruthy(); await act(async () => b!.click()); }
it('shows installed optional plugins and their configuration link', async () => {
 await mount(); expect(host.querySelectorAll('article')).toHaveLength(1); expect(host.textContent).not.toContain('Native'); expect(host.querySelector('a')?.getAttribute('href')).toBe('/plugins/seo');
 await click('Marketplace'); expect(host.textContent).toContain('Marketplace is up to date'); await click('Installed'); expect(host.querySelectorAll('article')).toHaveLength(1);
});
it('installs an available plugin and returns to the installed tab', async () => {
 vi.mocked(pluginsApi.list).mockResolvedValueOnce([{ ...plugin, installed: false }]).mockResolvedValue([plugin]); await mount(); await click('Browse Marketplace'); await click('Install');
 expect(pluginsApi.install).toHaveBeenCalledWith('seo'); expect(host.textContent).toContain('Uninstall'); expect(host.querySelector('[aria-selected=true]')?.textContent).toContain('Installed');
});
it('requires uninstall confirmation and refreshes the list after success', async () => {
 await mount(); vi.mocked(window.confirm).mockReturnValue(false); await click('Uninstall'); expect(pluginsApi.uninstall).not.toHaveBeenCalled();
 vi.mocked(window.confirm).mockReturnValue(true); vi.mocked(pluginsApi.list).mockResolvedValue([{ ...plugin, installed: false }]); await click('Uninstall'); expect(pluginsApi.uninstall).toHaveBeenCalledWith('seo'); expect(host.textContent).toContain('No optional plugins installed');
});
it('disables, enables and updates plugins and reloads their server state', async () => {
 await mount(); vi.mocked(pluginsApi.list).mockResolvedValue([{ ...plugin, enabled: false }]); await click('Disable'); expect(pluginsApi.disable).toHaveBeenCalledWith('seo');
 vi.mocked(pluginsApi.list).mockResolvedValue([plugin]); await click('Enable'); expect(pluginsApi.enable).toHaveBeenCalledWith('seo'); await click('Update to'); expect(pluginsApi.update).toHaveBeenCalledWith('seo');
});
it.each(['install', 'uninstall', 'enable', 'disable', 'update'] as const)('reports %s failures and keeps controls usable', async action => {
 vi.mocked(pluginsApi.list).mockResolvedValue([{ ...plugin, installed: action !== 'install', enabled: action !== 'enable' }]);
 vi.mocked(pluginsApi[action]).mockRejectedValue(new Error('offline')); await mount();
 if (action === 'install') await click('Browse Marketplace');
 await click({ install: 'Install', uninstall: 'Uninstall', enable: 'Enable', disable: 'Disable', update: 'Update to' }[action]);
 expect(host.textContent).toContain(`Could not ${action} SEO.`); expect([...host.querySelectorAll('button')].every(b => !b.disabled)).toBe(true);
});
it('shows loading errors and disables activation of broken plugins', async () => {
 vi.mocked(pluginsApi.list).mockRejectedValueOnce(new Error('offline')); await mount(); expect(host.textContent).toContain('Could not load plugins.');
 await act(async () => root.render(<div />)); vi.mocked(pluginsApi.list).mockResolvedValue([{ ...plugin, status: 'error', error: 'Missing component' }]); await mount(); expect(host.textContent).toContain('Missing component'); expect([...host.querySelectorAll('button')].find(b => b.textContent === 'Disable')?.disabled).toBe(true);
});
