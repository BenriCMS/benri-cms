// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { expect, it, vi } from 'vitest';
import AppearanceColorPicker from './AppearanceColorPicker';
import { ColorAppearanceContext } from '../../contexts/ColorAppearanceContext';

let picker: any;
vi.mock('./index', () => ({ ColorPicker: (props: any) => { picker = props; return <div data-picker />; } }));
vi.mock('../../i18n', () => ({ useI18n: () => ({ text: (value: string) => value }) }));

it('separates light edits from existing dark overrides and gates appearance controls', () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host);
  const change = vi.fn();
  const render = (enabled: boolean, data: any) => act(() => root.render(
    <ColorAppearanceContext.Provider value={{ enabled, mode: 'light', setMode: vi.fn() }}>
      <AppearanceColorPicker data={data} field="background_color" label="Background color" showAlpha onChange={change} />
    </ColorAppearanceContext.Provider>
  ));
  render(false, { background_color: '#FFFFFF' });
  expect(host.querySelector('[role=tablist]')).toBeNull();
  expect(picker.showAlpha).toBe(true);
  act(() => picker.onChange('#FF0000'));
  expect(change).toHaveBeenLastCalledWith({ background_color: '#FF0000' });
  render(true, { background_color: '#FFFFFF' });
  expect(host.querySelectorAll('[role=tab]')).toHaveLength(2);
  act(() => picker.onChange('#FF0000'));
  expect(change).toHaveBeenLastCalledWith({ background_color: '#FF0000', _dark_colors: { background_color: 'theme' } });
  render(true, { background_color: '#FFFFFF', _dark_colors: { background_color: '#222222' } });
  act(() => picker.onChange('#FF0000'));
  expect(change).toHaveBeenLastCalledWith({ background_color: '#FF0000' });
  act(() => root.unmount()); host.remove();
});

it('edits and resets dark colors without changing light colors or sibling overrides', () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host); const change = vi.fn();
  act(() => root.render(<ColorAppearanceContext.Provider value={{ enabled: true, mode: 'dark', setMode: vi.fn() }}>
    <AppearanceColorPicker label="Background" showAlpha data={{ background_color: '#FFFFFF', _dark_colors: { background_color: '#123456', text_color: 'theme' } }} field="background_color" onChange={change} />
  </ColorAppearanceContext.Provider>));
  expect(picker.showAlpha).toBe(true);
  act(() => picker.onChange('#222222'));
  expect(change).toHaveBeenLastCalledWith({ _dark_colors: { background_color: '#222222', text_color: 'theme' } });
  act(() => Simulate.change(host.querySelector('select')!, { target: { value: 'theme' } } as any));
  expect(change).toHaveBeenLastCalledWith({ _dark_colors: { background_color: 'theme', text_color: 'theme' } });
  act(() => root.unmount()); host.remove();
});


it('distinguishes legacy behavior from explicitly keeping the light color without materializing metadata', () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host); const change = vi.fn();
  const render = (data: Record<string, any>) => act(() => root.render(
    <ColorAppearanceContext.Provider value={{ enabled: true, mode: 'dark', setMode: vi.fn() }}>
      <AppearanceColorPicker label="Background" data={data} field="background_color" onChange={change} />
    </ColorAppearanceContext.Provider>
  ));
  const legacy = { background_color: '#FFFFFF' };
  render(legacy);
  expect(host.querySelector('select')?.value).toBe('legacy');
  expect(host.textContent).toContain('Existing appearance behavior');
  expect(change).not.toHaveBeenCalled();
  act(() => Simulate.change(host.querySelector('select')!, { target: { value: 'legacy' } } as any));
  expect(change).not.toHaveBeenCalled();
  act(() => Simulate.change(host.querySelector('select')!, { target: { value: 'light' } } as any));
  expect(change).toHaveBeenLastCalledWith({ _dark_colors: { background_color: 'light' } });
  render({ ...legacy, _dark_colors: { background_color: 'light' } });
  expect(host.querySelector('select')?.value).toBe('light');
  expect(host.textContent).not.toContain('Existing appearance behavior');
  expect(legacy).not.toHaveProperty('_dark_colors');
  act(() => root.unmount()); host.remove();
});
