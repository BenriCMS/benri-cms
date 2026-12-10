import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import DynamicForm from './DynamicForm';

const controls = vi.hoisted(() => ({ input: null as any, icon: null as any }));
vi.mock('../../i18n', () => ({ useI18n: () => ({ language: 'en', text: (message: string) => message }) }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ themeColors: {} }) }));
vi.mock('./RichTextEditor', () => ({ default: () => null }));
vi.mock('../ui/primitives', () => ({
  Input: (props: any) => { controls.input = props; return <input {...props} />; },
  Textarea: () => null, NativeSelect: () => null,
}));
vi.mock('../ui', () => ({
  IconPicker: (props: any) => { controls.icon = props; return null; },
  ColorPicker: () => null, GradientPicker: () => null, SpacingControl: () => null, VisualSelect: () => null,
}));

describe('DynamicForm changed fields', () => {
  it('reports the edited field separately from retained mount-time data', () => {
    const onChange = vi.fn();
    renderToStaticMarkup(<DynamicForm schema={{ properties: { label: { type: 'string' } } }} uiConfig={{}}
      data={{ label: 'First', url: '/old' }} onChange={onChange} />);
    controls.input.onChange({ target: { value: 'Second' } });
    expect(onChange).toHaveBeenCalledWith({ label: 'Second', url: '/old' }, { label: 'Second' });
  });

  it('reports all coupled changes from an icon control without unrelated fields', () => {
    const onChange = vi.fn();
    renderToStaticMarkup(<DynamicForm schema={{ properties: { icon: { type: 'string' } } }}
      uiConfig={{ fields: { icon: { type: 'icon-picker' } } }}
      data={{ title: 'First', icon: 'star', icon_type: 'emoji' }} onChange={onChange} />);
    controls.icon.onChangeWithType('moon', 'phosphor');
    expect(onChange).toHaveBeenCalledWith({ title: 'First', icon: 'moon', icon_type: 'phosphor' },
      { icon: 'moon', icon_type: 'phosphor' });
  });
});
