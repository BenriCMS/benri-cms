// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import CookieConsentSettings from './CookieConsentSettings';
import { cookieConsentApi, type CookieConsentSettings as Settings } from '../../api/client';
vi.mock('../../i18n', () => ({ useI18n: () => ({ text: (s: string) => s }) }));
vi.mock('../../api/client', () => ({ cookieConsentApi: { getSettings: vi.fn(), getIntegrations: vi.fn(), getDiagnostics: vi.fn(), updateSettings: vi.fn(), updateIntegrations: vi.fn(), resetSettings: vi.fn() } }));
const settings: Settings = {
 title: 'Your privacy', description: 'Choose cookies', accept_label: 'Accept all', reject_label: 'Reject all', manage_label: 'Manage', save_label: 'Save choices', close_label: 'Close', reopen_label: 'Cookies', preferences_title: 'Your preferences', preferences_intro: 'Choose categories', policy_label: 'Privacy policy', policy_url: '/privacy', position: 'bottom', primary_color: '#2563eb', background_color: '#ffffff', text_color: '#000000', muted_color: '#475569', border_color: '#cbd5e1', secondary_color: '#f1f5f9', border_radius: 12, consent_version: 1, expiry_days: 180, analytics_enabled: true, marketing_enabled: true, preferences_enabled: true, respect_gpc: true, respect_dnt: true, necessary_label: 'Necessary', necessary_description: 'Essential cookies', analytics_label: 'Analytics', analytics_description: 'Usage data', marketing_label: 'Marketing', marketing_description: 'Ads', preferences_label: 'Preferences', preferences_description: 'Remember choices', cookie_name: 'consent', same_site: 'Lax', secure_policy: 'auto', cookie_domain: '', allow_close: true, inherit_theme: true, overlay_color: '#000000', overlay_opacity: 25, max_width: 600, content_padding: 24, font_size: 16, title_size: 24, shadow_strength: 20, button_order: 'accept-first', full_width_mobile: true, z_index: 10000, custom_class: '', unclassified_script_policy: 'warn', revision: 3,
};
let root: Root; let host: HTMLDivElement;
beforeEach(() => {
 vi.resetAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
 vi.spyOn(window, 'confirm').mockReturnValue(true);
 host = document.createElement('div'); document.body.append(host); root = createRoot(host);
 vi.mocked(cookieConsentApi.getSettings).mockResolvedValue({ ...settings });
 vi.mocked(cookieConsentApi.getIntegrations).mockResolvedValue({ revision: 8, items: [] });
 vi.mocked(cookieConsentApi.getDiagnostics).mockResolvedValue({ review_required: [{ id: 'script', name: 'Custom script' }], message: 'Review scripts' });
 vi.mocked(cookieConsentApi.updateSettings).mockImplementation(async s => ({ ...s, revision: 4 }));
 vi.mocked(cookieConsentApi.updateIntegrations).mockImplementation(async items => ({ items, revision: 9 }));
 vi.mocked(cookieConsentApi.resetSettings).mockResolvedValue({ ...settings, revision: 4 });
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
async function mount() { await act(async () => root.render(<MemoryRouter><CookieConsentSettings /></MemoryRouter>)); }
async function click(text: string) { const b = [...host.querySelectorAll('button')].find(x => x.textContent === text); expect(b, text).toBeTruthy(); await act(async () => b!.click()); }
async function change(label: string, value: string) {
 const l = [...host.querySelectorAll('label')].find(x => x.querySelector('span')?.textContent === label);
 const input = l?.querySelector('input,textarea,select') as HTMLInputElement;
 expect(input, label).toBeTruthy();
 const proto = input.tagName === 'SELECT' ? HTMLSelectElement.prototype : input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
 Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(input, value);
 await act(async () => { input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); });
}
async function submit() { await act(async () => { host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); }); }
it('shows load errors rather than an editable empty settings form', async () => {
 vi.mocked(cookieConsentApi.getSettings).mockRejectedValue(new Error('offline'));
 await mount(); expect(host.textContent).toContain('Could not load cookie settings.'); expect(host.querySelector('form')).toBeNull();
});
it('edits text and numeric settings, saves both revisions and clears dirty protection', async () => {
 await mount(); expect(host.textContent).toContain('JavaScript review required');
 await change('Title', 'Updated privacy'); await change('Title size (px)', '28');
 expect(host.textContent).toContain('Unsaved changes');
 const before = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(before); expect(before.defaultPrevented).toBe(true);
 await submit();
 expect(cookieConsentApi.updateSettings).toHaveBeenCalledWith(expect.objectContaining({ title: 'Updated privacy', title_size: 28, revision: 3 }));
 expect(cookieConsentApi.updateIntegrations).toHaveBeenCalledWith([], 8);
 expect(host.textContent).toContain('Cookie settings saved.'); expect(host.textContent).not.toContain('Unsaved changes');
 const after = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(after); expect(after.defaultPrevented).toBe(false);
});
it.each([409, 500])('keeps unsaved changes and reports a failed save (%i)', async status => {
 await mount(); await change('Title', 'Unsaved title'); vi.mocked(cookieConsentApi.updateSettings).mockRejectedValue({ response: { status } });
 await submit(); expect(host.textContent).toContain(status === 409 ? 'changed in another session' : 'Could not save cookie settings'); expect(host.textContent).toContain('Unsaved changes');
});
it('guards destructive reset and increments consent version only after confirmation', async () => {
 await mount(); vi.mocked(window.confirm).mockReturnValue(false); await click('Reset defaults'); expect(cookieConsentApi.resetSettings).not.toHaveBeenCalled();
 await click('Reprompt visitors'); expect(host.textContent).not.toContain('Consent version increased.');
 vi.mocked(window.confirm).mockReturnValue(true); await click('Reprompt visitors'); await submit();
 expect(cookieConsentApi.updateSettings).toHaveBeenCalledWith(expect.objectContaining({ consent_version: 2 }));
 await click('Reset defaults'); expect(cookieConsentApi.resetSettings).toHaveBeenCalledWith(4); expect(host.textContent).toContain('reset to defaults');
});
it.each([409, 500])('reports reset failure (%i)', async status => {
 await mount(); vi.mocked(cookieConsentApi.resetSettings).mockRejectedValue({ response: { status } }); await click('Reset defaults');
 expect(host.textContent).toContain(status === 409 ? 'Reload before resetting' : 'Could not reset cookie settings');
});
it('adds GA4 once, normalizes its measurement ID, and removes integrations', async () => {
 await mount(); await click('Add Google Analytics 4'); await change('GA4 Measurement ID', ' g-ab12 '); await click('Add Google Analytics 4');
 expect(host.querySelectorAll('.cookie-integration')).toHaveLength(1); expect(host.textContent).toContain('already exists');
 await submit(); expect(cookieConsentApi.updateIntegrations).toHaveBeenCalledWith([expect.objectContaining({ provider: 'google_analytics', measurement_id: 'G-AB12', category: 'analytics', placement: 'head' })], 8);
 await click('Remove'); expect(host.querySelectorAll('.cookie-integration')).toHaveLength(0);
 await click('Add custom script'); await change('Script URL', 'https://example.test/script.js'); await change('Category', 'marketing'); await change('Placement', 'head'); await change('Cleanup function (optional)', 'cleanupAds');
 await submit(); expect(cookieConsentApi.updateIntegrations).toHaveBeenLastCalledWith([expect.objectContaining({ category: 'marketing', src: 'https://example.test/script.js', placement: 'head', cleanup_global: 'cleanupAds' })], 9);
});
it('switches preview panels, viewport and colors and warns about strict blocking', async () => {
 await mount(); await click('Preferences'); expect(host.querySelector('.cookie-preview--preferences')).toBeTruthy();
 await click('Mobile'); await click('Dark'); expect(host.querySelector('.cookie-preview-stage--mobile.cookie-preview-stage--dark')).toBeTruthy();
 expect((host.querySelector('.cookie-preview') as HTMLElement).style.getPropertyValue('--preview-bg')).toBe('#111827');
 await click('Banner'); await click('Desktop'); await click('Light');
 await change('Button order', 'reject-first');
 const buttons = host.querySelectorAll('.cookie-preview button'); expect(buttons[0].textContent).toBe('Reject all');
 await change('Unclassified script policy', 'block'); expect(host.textContent).toContain('Strict script blocking enabled');
});
it('persists category copy and appearance/cookie controls with their correct value types', async () => {
 await mount();
 const edits: [string, keyof Settings, string | number][] = [
 ['Description','description','A new purpose'], ['Accept button','accept_label','Allow'], ['Reject button','reject_label','Decline'], ['Preferences button','manage_label','Options'], ['Save button','save_label','Confirm'], ['Close button label','close_label','Dismiss'], ['Reopen link label','reopen_label','Privacy'], ['Preferences title','preferences_title','Preferences'], ['Preferences introduction','preferences_intro','Select purposes'], ['Policy link label','policy_label','Policy'], ['Policy URL','policy_url','/policy'],
 ['Necessary label','necessary_label','Required'], ['Necessary description','necessary_description','Required cookies'], ['Analytics label','analytics_label','Statistics'], ['Analytics description','analytics_description','Anonymous statistics'], ['Marketing label','marketing_label','Advertising'], ['Marketing description','marketing_description','Advertising cookies'], ['Preferences label','preferences_label','Personalization'], ['Preferences description','preferences_description','Remember settings'],
 ['Position','position','center'], ['Corner radius','border_radius',8], ['Primary color','primary_color','#222222'], ['Background','background_color','#dddddd'], ['Text color','text_color','#111111'], ['Muted text color','muted_color','#444444'], ['Border color','border_color','#aaaaaa'], ['Secondary button color','secondary_color','#cccccc'], ['Consent expires after days','expiry_days',90], ['Consent version','consent_version',3], ['Consent cookie name','cookie_name','new-consent'], ['SameSite policy','same_site','Strict'], ['Secure cookie policy','secure_policy','always'], ['Cookie domain (optional)','cookie_domain','example.test'], ['Backdrop color','overlay_color','#333333'], ['Backdrop opacity (%)','overlay_opacity',40], ['Maximum width (px)','max_width',700], ['Content padding (px)','content_padding',32], ['Font size (px)','font_size',18], ['Shadow strength (%)','shadow_strength',30], ['Layer (z-index)','z_index',20000], ['Custom CSS classes','custom_class','privacy-banner'],
 ];
 for (const [label, , value] of edits) await change(label, String(value));
 const toggles = ['Analytics','Marketing','Preferences','Inherit site theme','Full-width mobile buttons','Respect Global Privacy Control','Respect Do Not Track','Allow closing preferences'];
 for (const name of toggles) {
  const label = [...host.querySelectorAll('label')].find(l => l.querySelector('strong')?.textContent === name)!;
  expect(label, name).toBeTruthy(); await act(async () => (label.querySelector('input') as HTMLInputElement).click());
 }
 expect((host.querySelector('.cookie-preview') as HTMLElement).style.getPropertyValue('--preview-bg')).toBe('#dddddd');
 await submit();
 expect(cookieConsentApi.updateSettings).toHaveBeenCalledWith(expect.objectContaining({ ...Object.fromEntries(edits.map(([,key,value]) => [key,value])), analytics_enabled: false, marketing_enabled: false, preferences_enabled: false, inherit_theme: false, full_width_mobile: false, respect_gpc: false, respect_dnt: false, allow_close: false }));
});
it('confirms same-tab navigation while changes are unsaved and allows modified clicks', async () => {
 await mount(); await change('Title', 'Unsaved'); vi.mocked(window.confirm).mockReturnValue(false);
 const link = host.querySelector('a')!;
 const plain = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }); act(() => link.dispatchEvent(plain)); expect(plain.defaultPrevented).toBe(true);
 const modified = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }); act(() => link.dispatchEvent(modified)); expect(window.confirm).toHaveBeenCalledTimes(1);
});
