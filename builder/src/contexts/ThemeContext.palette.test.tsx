// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ThemeProvider, useTheme } from './ThemeContext';
import { themesApi } from '../api/client';
import ColorPicker from '../components/ui/ColorPicker';

vi.mock('../api/client', () => ({ themesApi: { getActiveCss: vi.fn(), getActiveConfig: vi.fn() } }));
vi.mock('./AdminPreferencesContext', () => ({ useAdminPreferences: () => ({ preferences: { language: 'en' } }) }));
let root: Root;
let host: HTMLDivElement;
let refreshTheme: () => Promise<void>;
function Picker() {
  const theme = useTheme({ optional: true });
  refreshTheme = theme.refreshTheme;
  return <ColorPicker value="#ffffff" onChange={() => {}} />;
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  vi.mocked(themesApi.getActiveCss).mockResolvedValue(':root { --theme-primary: #123456 }');
  vi.mocked(themesApi.getActiveConfig).mockResolvedValue({ id: null, name: null, colors: { primary: '#123456' }, fonts: {} });
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
async function openPicker() {
  await act(async () => host.querySelector<HTMLButtonElement>('button')!.click());
}
it('refreshes suggested colors after saving the admin palette', async () => {
  await act(async () => root.render(<ThemeProvider><Picker /></ThemeProvider>));
  await openPicker();
  expect(document.querySelector('[aria-label="Primary: #123456"]')).not.toBeNull();
  vi.mocked(themesApi.getActiveConfig).mockResolvedValue({ id: null, name: null, colors: { primary: '#abcdef' }, fonts: {} });
  await act(async () => refreshTheme());
  expect(document.querySelector('[aria-label="Primary: #abcdef"]')).not.toBeNull();
  expect(document.querySelector('[aria-label="Primary: #123456"]')).toBeNull();
});
it('allows the shared picker outside a site theme provider', async () => {
  await act(async () => root.render(<Picker />));
  await openPicker();
  expect(document.querySelector('[aria-label="Choose a custom color"]')).not.toBeNull();
  expect(document.querySelectorAll('.color-picker-palette-tile')).toHaveLength(1);
});
