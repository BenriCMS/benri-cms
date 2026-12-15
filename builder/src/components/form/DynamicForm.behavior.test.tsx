import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import DynamicForm from './DynamicForm';

const controls = vi.hoisted(() => [] as { kind: string; props: any }[]);
vi.mock('../../i18n', () => ({ useI18n: () => ({ language: 'en', text: (message: string) => message }) }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ themeColors: { primary: '#123456', text: '#111111', text_muted: '#777777' } }) }));
vi.mock('../ui/primitives', () => {
  const capture = (kind: string) => (props: any) => { controls.push({ kind, props }); return <span>{props.children}</span>; };
  return { Input: capture('input'), Textarea: capture('textarea'), NativeSelect: capture('select') };
});
vi.mock('../ui', () => {
  const capture = (kind: string) => (props: any) => { controls.push({ kind, props }); return null; };
  return { ColorPicker: capture('color'), GradientPicker: capture('gradient'), SpacingControl: capture('spacing'), VisualSelect: capture('visual'), IconPicker: capture('icon') };
});
vi.mock('./MediaPicker', () => ({ default: (props: any) => { controls.push({ kind: 'media', props }); return null; } }));
vi.mock('./RichTextEditor', () => ({ default: (props: any) => { controls.push({ kind: 'richtext', props }); return null; } }));
vi.mock('../ui/SliderControl', () => ({ default: (props: any) => { controls.push({ kind: 'slider', props }); return null; } }));

function render(properties: any, data: any = {}, fields: any = {}, extra: any = {}) {
  const onChange = vi.fn();
  const html = renderToStaticMarkup(<DynamicForm schema={{ properties, ...extra.schema }} data={data}
    uiConfig={{ fields, ...extra.uiConfig }} onChange={onChange} validationErrors={extra.errors} />);
  return { onChange, html };
}
function control(kind: string, index = 0) { return controls.filter((item) => item.kind === kind)[index].props; }

beforeEach(() => { controls.length = 0; });
describe('schema form data contracts', () => {
  it('initializes schema defaults without replacing saved false, zero or empty values', () => {
    const { onChange } = render({ title: { type: 'string', default: 'Example' }, enabled: { type: 'boolean', default: true }, count: { type: 'number', default: 10 }, extra: { type: 'string', default: 'default' } }, { title: '', enabled: false, count: 0 });
    expect(control('input', 0).value).toBe('');
    expect(control('input', 1).checked).toBe(false);
    expect(control('input', 2).value).toBe(0);
    control('input', 3).onChange({ target: { value: 'Edited' } });
    expect(onChange).toHaveBeenCalledWith({ title: '', enabled: false, count: 0, extra: 'Edited' }, { extra: 'Edited' });
  });

  it('converts numeric inputs and clears them to undefined', () => {
    const { onChange } = render({ count: { type: 'integer', minimum: 0 }, amount: { type: 'number', multipleOf: 0.1 } }, { retained: 'yes' });
    control('input').onChange({ target: { value: '7' } });
    expect(onChange).toHaveBeenLastCalledWith({ retained: 'yes', count: 7 }, { count: 7 });
    control('input', 1).onChange({ target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith({ retained: 'yes', amount: undefined }, { amount: undefined });
    expect(control('input').step).toBe(1);
    expect(control('input', 1).step).toBe(0.1);
  });

  it('ignores malformed JSON and emits parsed objects', () => {
    const { onChange } = render({ settings: { type: 'object' } }, { settings: { keep: true } });
    control('textarea').onChange({ target: { value: '{bad' } });
    expect(onChange).not.toHaveBeenCalled();
    control('textarea').onChange({ target: { value: '{"answer":42}' } });
    expect(onChange).toHaveBeenCalledWith({ settings: { answer: 42 } }, { settings: { answer: 42 } });
  });

  it('shows required errors and only fields whose complete conditions match', () => {
    const { html } = render({ name: { type: 'string', description: 'Help' }, shown: { type: 'string' }, hidden: { type: 'string' } }, { mode: 'card', enabled: true }, { shown: { showWhen: { mode: ['card', 'grid'], enabled: true } }, hidden: { showWhen: { enabled: false } } }, { schema: { required: ['name'] }, errors: { name: 'Name is required' } });
    expect(html).toContain('Name is required');
    expect(html).toContain('form-field-required');
    expect(html).not.toContain('Help');
    expect(controls.filter((item) => item.kind === 'input')).toHaveLength(2);
  });

  it('handles absent schema fields and explicit empty order', () => {
    expect(render({}).html).toContain('No schema or properties found');
    expect(render({ name: { type: 'string' } }, {}, {}, { uiConfig: { order: [] } }).html).toContain('No fields to display');
  });

  it('inserts field groups once at the configured location', () => {
    const { html } = render({ first: { type: 'string' }, second: { type: 'string' }, third: { type: 'string' } }, {}, {}, { uiConfig: { order: ['missing', 'first', 'second', 'third'], groups: { content: { label: 'Content group', fields: ['first', 'second', 'missing'] }, style: { label: 'Style group', collapsible: true, defaultOpen: true, fields: ['third'] }, empty: { fields: ['missing'] } } } });
    expect(html.match(/Content group/g)).toHaveLength(1);
    expect(html).toContain('<details');
    expect(html).toContain('open=""');
    expect(controls).toHaveLength(3);
  });
});

describe('schema control routing', () => {
  it.each(['image_url', 'photo', 'avatar_url', 'poster_url', 'thumbnail'])('routes %s through media selection while preserving other data', (field) => {
    const { onChange } = render({ [field]: { type: 'string', description: 'Choose image' }, image_alt: { type: 'string' } }, { [field]: '/old.png', image_alt: 'Existing alt' });
    expect(control('media').value).toBe('/old.png');
    expect(control('media').description).toBe('Choose image');
    control('media').onChange('/new.png');
    expect(onChange).toHaveBeenCalledWith({ [field]: '/new.png', image_alt: 'Existing alt' }, { [field]: '/new.png' });
    expect(control('input').value).toBe('Existing alt');
  });

  it('routes explicit media, gradient, spacing, rich text and textarea values', () => {
    const { onChange } = render({ source: { type: 'string' }, background_gradient: { type: 'string' }, padding: { type: 'string' }, content: { type: 'string' }, summary: { type: 'string' } }, { kept: 1 }, { source: { type: 'media' }, padding: { type: 'spacing' }, content: { type: 'richtext' }, summary: { type: 'textarea', rows: 8 } });
    for (const [kind, field, value] of [['media', 'source', '/image.png'], ['gradient', 'background_gradient', 'linear-gradient(red, blue)'], ['spacing', 'padding', '12px'], ['richtext', 'content', '<p>Hello</p>']] as const) {
      control(kind).onChange(value);
      expect(onChange).toHaveBeenLastCalledWith({ kept: 1, [field]: value }, { [field]: value });
    }
    control('textarea').onChange({ target: { value: 'Summary' } });
    expect(onChange).toHaveBeenLastCalledWith({ kept: 1, summary: 'Summary' }, { summary: 'Summary' });
    expect(control('textarea').rows).toBe(8);
  });

  it('uses explicit and inferred theme defaults for color controls', () => {
    render({ heading_color: { type: 'string' }, detail_color: { type: 'string' }, custom_color: { type: 'string', default: '#abcdef' } }, {}, { heading_color: { themeColor: 'primary' }, detail_color: { themeColor: 'text_muted' } });
    expect(control('color').defaultColor).toBe('#123456');
    expect(control('color', 1).defaultColor).toBe('#777777');
    expect(control('color', 2).defaultColor).toBe('#abcdef');
  });

  it.each(['phosphor-icon', 'phosphor-icon-rich', 'icon-picker', 'icon-picker-no-upload'])('preserves coupled icon metadata in %s mode', (type) => {
    const { onChange } = render({ icon: { type: 'string', description: 'Choose icon' } }, { title: 'Keep', icon_type: 'emoji' }, { icon: { type } });
    const icon = control('icon');
    icon.onChange('star');
    expect(onChange).toHaveBeenLastCalledWith({ title: 'Keep', icon_type: 'emoji', icon: 'star' }, { icon: 'star' });
    if (icon.onChangeWithType) {
      icon.onChangeWithType('moon', 'phosphor');
      expect(onChange).toHaveBeenLastCalledWith({ title: 'Keep', icon_type: 'phosphor', icon: 'moon' }, { icon: 'moon', icon_type: 'phosphor' });
    }
    if (type.endsWith('rich') || type.endsWith('no-upload')) expect(icon.allowUpload).toBe(false);
  });

  it('restores numeric enum types when a visual control returns strings', () => {
    const { onChange } = render({ columns: { type: 'integer', enum: [1, 2, 3] } }, { columns: 1 }, { columns: { visualType: 'columns' } });
    control('visual').onChange('3');
    expect(onChange).toHaveBeenCalledWith({ columns: 3 }, { columns: 3 });
  });

  it('maps enum slider indices back to schema values', () => {
    const { onChange } = render({ size: { type: 'string', enum: ['default', 'sm', 'md', 'lg'] } }, { size: 'md' });
    expect(control('slider').value).toBe(2);
    control('slider').onChange(3);
    expect(onChange).toHaveBeenCalledWith({ size: 'lg' }, { size: 'lg' });
  });

  it.each([['lg', 20], ['200px', 96], ['2.2px', 8], ['unknown', 16]])('normalizes font-size %s to %d pixels', (value, pixels) => {
    const { onChange } = render({ title_size: { type: 'string', enum: ['sm', 'md', 'lg'] } }, { title_size: value });
    expect(control('slider').value).toBe(pixels);
    control('slider').onChange(25);
    expect(onChange).toHaveBeenCalledWith({ title_size: '25px' }, { title_size: '25px' });
  });

  it('keeps bounded number sliders numeric and honors fractional steps', () => {
    const { onChange } = render({ opacity: { type: 'number', minimum: 0, maximum: 1, default: 0.5, description: 'Opacity' } });
    expect(control('slider').step).toBe(0.01);
    control('slider').onChange(0.75);
    expect(onChange).toHaveBeenCalledWith({ opacity: 0.75 }, { opacity: 0.75 });
  });
});

describe('object array editing', () => {
  const itemProperties = {
    label: { type: 'string' }, count: { type: 'number' }, enabled: { type: 'boolean' }, image_url: { type: 'string' }, title_color: { type: 'string' }, icon: { type: 'string' }, note: { type: 'string' }, align: { type: 'string', enum: ['left', 'right'] }, font: { type: 'string' }, mode: { type: 'string', enum: ['one', 'two'] }, hidden: { type: 'string' }, conditional: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } }, children: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, count: { type: 'number' } } } }, style: { type: 'array', items: { enum: ['none', 'italic'] } },
  };
  function objectForm() {
    const item = { label: 'Keep', count: 2, enabled: true, image_url: '/old', title_color: '#fff', icon: 'star', note: 'note', align: 'left', mode: 'one', font: 'inherit', tags: ['tag'], children: [{ label: 'Child', count: 1 }], style: ['none'] };
    return { item, ...render({ entries: { type: 'array', items: { type: 'object', properties: itemProperties } } }, { entries: [item], other: 'retained' }, { entries: { fields: { note: { type: 'textarea' }, align: { type: 'visual-select' }, font: { type: 'font-select' }, hidden: { type: 'hidden' }, conditional: { showWhen: { mode: ['two'] } } } } }) };
  }
  it.each([['input', 0, 'label', 'Changed'], ['input', 1, 'count', 9], ['input', 2, 'enabled', false], ['media', 0, 'image_url', '/new'], ['color', 0, 'title_color', '#123'], ['icon', 0, 'icon', 'moon'], ['textarea', 0, 'note', 'Updated'], ['visual', 0, 'align', 'right'], ['select', 0, 'font', 'Arial'], ['select', 1, 'mode', 'two']])('updates %s control %s while retaining sibling properties', (kind, index, field, value) => {
    const { item, onChange } = objectForm();
    const props = control(kind as string, index as number);
    props.onChange(['input', 'textarea', 'select'].includes(kind as string) ? { target: { value, checked: value } } : value);
    expect(onChange).toHaveBeenCalledWith({ entries: [{ ...item, [field as string]: value }], other: 'retained' }, { entries: [{ ...item, [field as string]: value }] });
  });
  it('updates nested strings without changing siblings', () => {
    const { item, onChange } = objectForm();
    const nested = controls.find(({ kind, props }) => kind === 'input' && props.value === 'tag')!.props;
    nested.onChange({ target: { value: 'new-tag' } });
    expect(onChange.mock.lastCall?.[0].entries).toEqual([{ ...item, tags: ['new-tag'] }]);
  });
  it('converts nested object numbers and preserves other nested values', () => {
    const { item, onChange } = objectForm();
    const nested = controls.find(({ kind, props }) => kind === 'input' && props.type === 'number' && props.value === 1)!.props;
    nested.onChange({ target: { value: '8' } });
    expect(onChange.mock.lastCall?.[0].entries).toEqual([{ ...item, children: [{ label: 'Child', count: 8 }] }]);
  });
  it('selecting array enum values removes the exclusive none sentinel', () => {
    const { item, onChange } = objectForm();
    const toggles = controls.filter(({ kind, props }) => kind === 'input' && props.type === 'checkbox');
    const toggle = toggles[toggles.length - 1].props;
    toggle.onChange();
    expect(onChange.mock.lastCall?.[0].entries).toEqual([{ ...item, style: ['italic'] }]);
  });
});
