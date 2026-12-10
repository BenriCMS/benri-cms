import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import NavbarSettingsEditor from './editors/NavbarSettingsEditor';

const controls = vi.hoisted(() => ({ form: null as any, appearance: null as any }));
vi.mock('../../../i18n', () => ({ useI18n: () => ({ language: 'en', text: (value: string) => value }) }));
vi.mock('../../form/DynamicForm', () => ({ default: (props: any) => { controls.form = props; return <div />; } }));
vi.mock('./NavigationAppearanceSettings', () => ({ default: (props: any) => { controls.appearance = props; return <div />; } }));

function render(target: any, onChange: (value: any) => void) {
  return renderToStaticMarkup(<NavbarSettingsEditor
    plugin={{ id: 'nav-bar', schema: { properties: { logo_text: { type: 'string' } } } } as any}
    data={{ logo_text: 'Site' }}
    appearanceFallback={{ enabled: true, default_mode: 'dark' }}
    target={target} onTargetChange={() => {}} onChange={onChange}
    onSave={() => {}} saving={false} hiddenOnPage={false} onHiddenOnPageChange={() => {}}
  />);
}

describe('navigation legacy appearance fallback', () => {
  it('does not save the effective page fallback when a generic brand field changes', () => {
    const save = vi.fn();
    render({ type: 'brand' }, save);
    expect(controls.form.data).not.toHaveProperty('appearance');
    controls.form.onChange({ ...controls.form.data, logo_text: 'New brand' }, { logo_text: 'New brand' });
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ logo_text: 'New brand' }));
    expect(save.mock.lastCall![0]).not.toHaveProperty('appearance');
  });

  it('displays the effective legacy setting and writes an explicit appearance edit', () => {
    const save = vi.fn();
    render({ type: 'appearance' }, save);
    expect(controls.appearance.value.default_mode).toBe('dark');
    controls.appearance.onChange({ enabled: true, default_mode: 'light' });
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ appearance: { enabled: true, default_mode: 'light' } }));
  });
});
