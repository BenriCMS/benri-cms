// @vitest-environment happy-dom
import { act } from 'react';
import { ColorAppearanceContext } from '../../../contexts/ColorAppearanceContext';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FaqSettingsEditor from './editors/FaqSettingsEditor';
import FaqCanvasControls from './editors/FaqCanvasControls';
import ContentGridSettingsEditor from './editors/ContentGridSettingsEditor';
import StepsSettingsEditor from './editors/StepsSettingsEditor';
import faqManifest from '../../../../../plugins/faq/plugin.json';
import gridManifest from '../../../../../plugins/content-grid/plugin.json';
import stepsManifest from '../../../../../plugins/steps/plugin.json';
import FeatureGridSettingsEditor from './editors/FeatureGridSettingsEditor';
import featureGridManifest from '../../../../../plugins/feature-grid/plugin.json';
import CardSettingsEditor from './editors/CardSettingsEditor';
import FooterSettingsEditor from './editors/FooterSettingsEditor';
import { Simulate } from 'react-dom/test-utils';
import DataTableSettingsEditor from './editors/DataTableSettingsEditor';
import comparisonManifest from '../../../../../plugins/data-table/plugin.json';
import TabsSettingsEditor from './editors/TabsSettingsEditor';
import GallerySettingsEditor from './editors/GallerySettingsEditor';
import SliderSettingsEditor from './editors/SliderSettingsEditor';
import tabsManifest from '../../../../../plugins/tabs/plugin.json';
import galleryManifest from '../../../../../plugins/gallery/plugin.json';
import sliderManifest from '../../../../../plugins/slider/plugin.json';
import NavbarSettingsEditor from './editors/NavbarSettingsEditor';
import navbarManifest from '../../../../../plugins/nav-bar/plugin.json';
import HeroSettingsEditor from './editors/HeroSettingsEditor';
import CounterSettingsEditor from './editors/CounterSettingsEditor';
import heroManifest from '../../../../../plugins/hero/plugin.json';
import counterManifest from '../../../../../plugins/counter/plugin.json';
import CtaSectionSettingsEditor from './editors/CtaSectionSettingsEditor';
import cardManifest from '../../../../../plugins/card/plugin.json';
import footerManifest from '../../../../../plugins/footer/plugin.json';
import ctaManifest from '../../../../../plugins/cta-section/plugin.json';

const captures = vi.hoisted(() => ({ forms: [] as any[], trees: [] as any[], rows: [] as any[], media: [] as any[], sliders: [] as any[], richtext: [] as any[], colors: [] as any[], icons: [] as any[], nested: [] as any[] }));
vi.mock('../../../i18n', () => ({ useI18n: () => ({ language: 'en', text: (message: string, values?: Record<string, unknown>) => message.replace(/\{(\w+)\}/g, (_, key) => String(values?.[key] ?? key)) }) }));
vi.mock('../../../contexts/ThemeContext', () => ({ useTheme: () => ({ themeColors: { primary: '#123456', text: '#111111' } }) }));
vi.mock('../../form/DynamicForm', () => ({ default: (props: any) => { captures.forms.push(props); return <div data-testid="form">{Object.keys(props.schema.properties ?? {}).join(',')}</div>; } }));
vi.mock('./NestedLayoutElements', () => ({ default: (props: any) => { captures.nested.push(props); return <div data-testid="nested-layout" />; } }));
vi.mock('./AdvancedToggle', () => ({ default: (props: any) => <button onClick={() => props.onChange(!props.isSelected)}>Toggle advanced</button> }));
vi.mock('./PageVisibilityToggle', () => ({ default: (props: any) => <button onClick={() => props.onChange(true)}>Hide on page</button> }));
vi.mock('../../ui', () => ({ ColorPicker: (props: any) => { captures.colors.push(props); return null; }, IconPicker: (props: any) => { captures.icons.push(props); return null; }, VisualSelect: (props: any) => <button onClick={() => props.onChange('top-right')}>Choose badge position</button> }));
vi.mock('../../ui/ColorPicker', () => ({ default: (props: any) => { captures.colors.push(props); return null; } }));
vi.mock('../../form/MediaPicker', () => ({ default: (props: any) => { captures.media.push(props); return null; } }));
vi.mock('../../form/RichTextEditor', () => ({ default: (props: any) => { captures.richtext.push(props); return null; } }));
vi.mock('../../ui/SliderControl', () => ({ default: (props: any) => { captures.sliders.push(props); return null; } }));
vi.mock('./NavbarMenuItemEditor', () => ({ default: (props: any) => <button onClick={() => props.onChange({ ...props.item, label: 'Edited' })}>Edit menu item</button> }));
vi.mock('./NavigationAppearanceSettings', () => ({ default: (props: any) => <button onClick={() => props.onChange({ enabled: true, default_mode: 'dark' })}>Set dark appearance</button> }));
vi.mock('./EditorElementRow', () => ({ default: (props: any) => { captures.rows.push(props); return <span><button onClick={props.onEdit}>Edit row {props.label}</button><button onClick={props.onDelete}>Delete row {props.label}</button></span>; } }));
vi.mock('./PluginElementTree', () => ({ default: (props: any) => {
  captures.trees.push(props);
  return <div>{[...props.items.entries()].map(([key, item]: any) => <span key={key}><button onClick={item.onEdit}>Edit {key}</button><button onClick={item.onDelete}>Delete {key}</button></span>)}</div>;
} }));

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  captures.forms.length = 0; captures.trees.length = 0; captures.rows.length = 0; captures.media.length = 0; captures.sliders.length = 0; captures.richtext.length = 0; captures.colors.length = 0; captures.icons.length = 0; captures.nested.length = 0;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });
function click(label: string) {
  const button = [...host.querySelectorAll<HTMLElement>('button, [role=tab]')].find((item) => item.textContent?.trim() === label);
  expect(button, label).toBeDefined(); act(() => button!.click());
}
function clickSelector(selector: string) {
  const button = host.querySelector(selector) as HTMLButtonElement;
  expect(button).not.toBeNull(); act(() => button.click());
}
function lastForm() { return captures.forms[captures.forms.length - 1]; }
function card(target: any, data: any, extra: any = {}) {
  const onChange = vi.fn(), onTargetChange = vi.fn(), onDelete = vi.fn();
  act(() => root.render(<CardSettingsEditor plugin={cardManifest as any} data={data} target={target} onChange={onChange} onTargetChange={onTargetChange} onDelete={onDelete} {...extra} />));
  return { onChange, onTargetChange, onDelete };
}
function cta(target: any, data: any, extra: any = {}) {
  const onChange = vi.fn(), onTargetChange = vi.fn(), onDelete = vi.fn();
  act(() => root.render(<CtaSectionSettingsEditor plugin={ctaManifest as any} data={data} target={target} onChange={onChange} onTargetChange={onTargetChange} onDelete={onDelete} {...extra} />));
  return { onChange, onTargetChange, onDelete };
}
function footer(target: any, data: any) {
  const onChange = vi.fn(), onTargetChange = vi.fn(), onSave = vi.fn(), onHiddenOnPageChange = vi.fn();
  act(() => root.render(<FooterSettingsEditor plugin={footerManifest as any} data={data} target={target} onChange={onChange} onTargetChange={onTargetChange} onSave={onSave} saving={false} hiddenOnPage={false} onHiddenOnPageChange={onHiddenOnPageChange} />));
  return { onChange, onTargetChange, onSave, onHiddenOnPageChange };
}

describe('Card settings scopes', () => {
  it.each(['general', 'image', 'icon', 'heading', 'text', 'badge', 'button', 'link'])('routes %s changes without discarding authored content', (type) => {
    const { onChange } = card({ type }, { title: 'Saved title', custom_field: 'retained' });
    const form = lastForm();
    expect(form).toBeDefined();
    act(() => form.onChange({ ...form.data, title_color: '#abcdef' }));
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ title: 'Saved title', custom_field: 'retained', title_color: '#abcdef' });
  });
  it('routes embedded general changes to their dedicated handler', () => {
    const onGeneralChange = vi.fn();
    const { onChange } = card({ type: 'general' }, { title: 'Saved' }, { embedded: true, onGeneralChange });
    act(() => lastForm().onChange({ title_color: '#eee' }));
    expect(onGeneralChange.mock.lastCall?.[0]).toMatchObject({ title: 'Saved', title_color: '#eee' });
    expect(onChange).not.toHaveBeenCalled();
  });
  it('preserves owned dark text colors while filtering unrelated item metadata', () => {
    const texts = [{ text: 'First', _dark_colors: { background_color: '#111111' } }, { text: 'Second' }];
    const { onChange } = card({ type: 'text', index: 0 }, { texts });
    act(() => lastForm().onChange({ _dark_colors: { text_color: '#abcdef', unrelated: '#ffffff' } }));
    expect(onChange.mock.lastCall?.[0].texts).toEqual([{ text: 'First', _dark_colors: { background_color: '#111111', text_color: '#abcdef' } }, { text: 'Second' }]);
  });
  it.each([{ text_color: '#abcdef' }, { _dark_colors: { text_color: '#123456' } }])('preserves a legacy paragraph when saving indexed text styling %j', (patch) => {
    const { onChange } = card({ type: 'text', index: 0 }, { description: 'Authored legacy paragraph', texts: [] });
    expect(lastForm().data.text).toBe('Authored legacy paragraph');
    act(() => lastForm().onChange(patch));
    const saved = JSON.parse(JSON.stringify(onChange.mock.lastCall?.[0]));
    expect(saved.texts).toEqual([{ text: 'Authored legacy paragraph', ...patch }]);
    expect(saved.description).toBe('Authored legacy paragraph');
  });
  it('updates one text style while retaining content and sibling texts', () => {
    const texts = [{ text: 'First', text_color: '#000' }, { text: 'Second' }];
    const { onChange } = card({ type: 'text', index: 0 }, { texts });
    expect(Object.keys(lastForm().schema.properties)).not.toContain('text');
    act(() => lastForm().onChange({ text: 'Must not overwrite', text_color: '#fff' }));
    expect(onChange.mock.lastCall?.[0].texts).toEqual([{ text: 'First', text_color: '#fff' }, { text: 'Second' }]);
  });
  it('updates only the selected button', () => {
    const { onChange } = card({ type: 'button', index: 1 }, { buttons: [{ text: 'First' }, { text: 'Second', url: '/old' }] });
    act(() => lastForm().onChange({ text: 'Edited', url: '/new' }));
    expect(onChange.mock.lastCall?.[0].buttons).toEqual([{ text: 'First' }, { text: 'Edited', url: '/new' }]);
  });
  it('normalizes two-sided badge icons and keeps advanced fields scoped', () => {
    const { onChange } = card({ type: 'badge', index: 0 }, { badges: [{ text: 'Badge', icon: 'star', icon_position: 'both', position: 'top-left' }] });
    expect(captures.forms.find((form) => form.data.icon_position === 'both')?.data).toMatchObject({ icon_left: 'star', icon_right: 'star' });
    click('Choose badge position');
    expect(onChange.mock.lastCall?.[0].badges[0].position).toBe('top-right');
    click('Toggle advanced');
    expect(lastForm().schema.properties).toHaveProperty('elevation');
  });
  it('navigates and removes the entire card from general settings', () => {
    const { onTargetChange, onDelete } = card({ type: 'general' }, {});
    click('Elements'); expect(onTargetChange).toHaveBeenLastCalledWith({ type: 'elements' });
    click('Card'); expect(onTargetChange).toHaveBeenLastCalledWith({ type: 'general' });
    const remove = [...host.querySelectorAll<HTMLElement>('button, [role=tab]')].find((button) => button.textContent?.includes('Remove whole'))!;
    act(() => remove.click()); expect(onDelete).toHaveBeenCalledOnce();
  });
  it('adds a text element with an updated order', () => {
    const { onChange, onTargetChange } = card({ type: 'elements' }, { title: 'Saved', description: '', texts: [], badges: [], buttons: [] });
    clickSelector('[aria-label="Add card element"]'); click('Text');
    expect(onChange.mock.lastCall?.[0].texts.length).toBe(1);
    expect(onTargetChange).toHaveBeenLastCalledWith({ type: 'text', index: 0 });
  });
});

describe('CTA section persistence', () => {
  it.each(['general', 'badge', 'eyebrow', 'headline', 'description', 'image', 'video', 'media'])('keeps content when editing %s', (type) => {
    const { onChange } = cta({ type }, { headline: 'Saved headline', custom_field: 'retained' });
    const form = lastForm(); expect(form).toBeDefined();
    act(() => form.onChange({ background_color: '#abcdef' }));
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ headline: 'Saved headline', custom_field: 'retained', background_color: '#abcdef' });
  });
  it('changes button presets while preserving the other button', () => {
    const { onChange } = cta({ type: 'button', index: 99 }, { buttons: [{ text: 'First' }, { text: 'Second', style: 'solid', url: '/old' }] });
    expect(lastForm().data.text).toBe('Second');
    act(() => lastForm().onChange({ text: 'Updated', style: 'outline' }));
    expect(onChange.mock.lastCall?.[0].buttons[0]).toEqual({ text: 'First' });
    expect(onChange.mock.lastCall?.[0].buttons[1]).toMatchObject({ text: 'Updated', style: 'outline', url: '/old' });
    click('Toggle advanced'); expect(host.textContent).toContain('Advanced');
  });
  it('renumbers element order after deleting the first button', () => {
    const { onChange, onTargetChange } = cta({ type: 'elements' }, { headline: 'Saved', description: '', buttons: [{ text: 'One' }, { text: 'Two' }], element_order: ['headline', 'button:0', 'button:1'] });
    click('Delete button:0');
    expect(onChange.mock.lastCall?.[0].buttons).toEqual([{ text: 'Two' }]);
    expect(onChange.mock.lastCall?.[0].element_order).toEqual(['headline', 'button:0']);
    expect(onTargetChange).toHaveBeenCalledWith({ type: 'elements' });
  });
  it.each([['badge', { badge_text: 'Badge', badge_icon: 'star' }, 'badge_text'], ['eyebrow', { eyebrow: 'Eyebrow' }, 'eyebrow'], ['headline', { headline: 'Headline' }, 'headline'], ['description', { description: 'Description' }, 'description'], ['image', { layout: 'split', split_media_type: 'image', split_image: '/image.png' }, 'split_image'], ['video', { layout: 'split', split_media_type: 'video', split_video_url: '/video.mp4' }, 'split_video_url']])('removes %s content and its order entry', (key, data, field) => {
    const { onChange } = cta({ type: 'elements' }, { ...(data as object), buttons: [], element_order: [key] });
    click(`Delete ${key}`);
    expect(onChange.mock.lastCall?.[0][field as string]).toBe('');
    expect(onChange.mock.lastCall?.[0].element_order).not.toContain(key);
  });
  it.each(['Badge', 'Eyebrow text', 'Heading', 'Description', 'Button', 'Image', 'Video', 'Column', 'Separator'])('adds %s through the element menu', (label) => {
    const { onChange } = cta({ type: 'elements' }, { headline: '', eyebrow: '', description: '', badge_text: '', badge_icon: '', buttons: [], split_image: '', split_video_url: '' });
    clickSelector('[aria-label="Add CTA element"]'); click(label);
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.lastCall?.[0]).toHaveProperty('element_order');
  });
  it('switches an empty media slot to video', () => {
    const { onChange, onTargetChange } = cta({ type: 'media' }, { split_media_type: 'image', split_image: '', element_order: ['image', 'headline'], headline: 'Saved' });
    click('Use video instead');
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ split_media_type: 'video', layout: 'split' });
    expect(onChange.mock.lastCall?.[0].element_order).not.toContain('image');
    expect(onTargetChange).toHaveBeenCalledWith({ type: 'video' });
  });
});

describe('Footer settings persistence', () => {
  it.each(['general', 'brandName', 'description', 'logo', 'newsletter', 'separator', 'social', 'legal'])('retains existing content when changing %s', (type) => {
    const { onChange } = footer({ type }, { logo_text: 'Brand', custom_field: 'retained' });
    expect(lastForm()).toBeDefined();
    act(() => lastForm().onChange({ background_color: '#abcdef' }));
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ logo_text: 'Brand', custom_field: 'retained', background_color: '#abcdef' });
  });
  it('updates one nested footer link without changing the column or sibling links', () => {
    const { onChange } = footer({ type: 'links', index: 0, linkIndex: 0 }, { link_columns: [{ title: 'Column', links: [{ label: 'Old', url: '/old' }, { label: 'Keep', url: '/keep' }] }] });
    const linkForm = captures.forms.find((form) => form.data.label === 'Old');
    act(() => linkForm.onChange({ label: 'New', url: '/new' }));
    expect(onChange.mock.lastCall?.[0].link_columns).toEqual([{ title: 'Column', links: [{ label: 'New', url: '/new' }, { label: 'Keep', url: '/keep' }] }]);
  });
  it('updates column style without dropping saved links', () => {
    const { onChange } = footer({ type: 'links', index: 9 }, { link_columns: [{ title: 'Column', links: [{ label: 'Keep', url: '/keep' }] }] });
    expect(lastForm().data.title_color).toBe('#111111');
    act(() => lastForm().onChange({ title_color: '#fff' }));
    expect(onChange.mock.lastCall?.[0].link_columns[0]).toMatchObject({ title_color: '#fff', links: [{ label: 'Keep', url: '/keep' }] });
  });
  it.each([['social', { type: 'social', index: 9 }, 'social_links', { platform: 'github', url: '/old' }], ['legal', { type: 'legal', item: 'link', index: 9 }, 'legal_links', { label: 'Privacy', url: '/old' }]])('updates the clamped %s link selection', (_label, target, key, item) => {
    const { onChange } = footer(target, { [key as string]: [item] });
    const form = captures.forms.find((form) => form.data.url === '/old');
    act(() => form.onChange({ ...(item as object), url: '/new' }));
    expect(onChange.mock.lastCall?.[0][key as string]).toEqual([{ ...(item as object), url: '/new' }]);
  });
  it('saves, hides and switches editor sections', () => {
    const { onSave, onTargetChange, onHiddenOnPageChange } = footer({ type: 'general' }, {});
    click('Toggle advanced'); click('Hide on page'); expect(onHiddenOnPageChange).toHaveBeenCalledWith(true);
    click('Elements'); expect(onTargetChange).toHaveBeenCalledWith({ type: 'elements' });
    const save = [...host.querySelectorAll<HTMLElement>('button, [role=tab]')].find((button) => button.textContent?.includes('Save'))!;
    act(() => save.click()); expect(onSave).toHaveBeenCalledOnce();
    expect(host.textContent).toContain('Advanced');
  });
});


describe('Footer structure editing', () => {
  const empty = { logo_text: '', tagline: '', logo_image_url: '', social_enabled: false, newsletter_enabled: false, divider_enabled: false, copyright_text: '', legal_links: [], social_links: [], link_columns: [] };
  it.each(['Brand name', 'Description', 'Logo image', 'Link column', 'Social links', 'Social link', 'Newsletter', 'Separator', 'Copyright and legal links', 'Legal link', 'Row', 'Column'])('adds %s and records its order', (label) => {
    const { onChange } = footer({ type: 'elements' }, empty);
    clickSelector('[aria-label="Add footer section"]'); click(label);
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.lastCall?.[0].element_order.length).toBeGreaterThan(0);
  });
  const complete = { logo_text: 'Brand', tagline: 'Description', logo_image_url: '/logo.png', social_enabled: true, newsletter_enabled: true, divider_enabled: true, copyright_text: 'Copyright', legal_links: [{ label: 'Privacy', url: '/privacy' }, { label: 'Terms', url: '/terms' }], social_links: [{ platform: 'github', url: '/github' }, { platform: 'instagram', url: '/instagram' }], link_columns: [{ title: 'Links', links: [{ label: 'Home', url: '/' }, { label: 'About', url: '/about' }] }] };
  it.each([['Brand name', 'logo_text', ''], ['Description', 'tagline', ''], ['Logo image', 'logo_image_url', ''], ['Link list', 'link_columns', []], ['Social links', 'social_enabled', false], ['Newsletter', 'newsletter_enabled', false], ['Separator', 'divider_enabled', false], ['Copyright and legal links', 'legal_links', []], ['Copyright', 'copyright_text', '']])('removes %s without dropping unrelated content', (label, field, expected) => {
    const { onChange } = footer({ type: 'elements' }, { ...complete, retained: 'yes' });
    click(`Delete row ${label}`);
    expect(onChange.mock.lastCall?.[0][field as string]).toEqual(expected);
    expect(onChange.mock.lastCall?.[0].retained).toBe('yes');
  });
  it.each([['Legal link', 'legal_links', [{ label: 'Terms', url: '/terms' }]], ['Social link', 'social_links', [{ platform: 'instagram', url: '/instagram' }]], ['Link column', 'link_columns', []]])('removes one %s', (label, field, expected) => {
    const { onChange } = footer({ type: 'elements' }, complete);
    click(`Delete row ${label}`);
    expect(onChange.mock.lastCall?.[0][field as string]).toEqual(expected);
  });
  it('removes a nested link without deleting its column', () => {
    const { onChange } = footer({ type: 'elements' }, complete);
    click('Delete row Link');
    expect(onChange.mock.lastCall?.[0].link_columns).toEqual([{ title: 'Links', links: [{ label: 'About', url: '/about' }] }]);
  });
  it('reorders social links through their drag interaction', () => {
    const { onChange } = footer({ type: 'elements' }, complete);
    const rows = captures.rows.filter((row) => row.label === 'Social link');
    act(() => rows[1].onDrop({ preventDefault() {}, dataTransfer: { getData: () => 'social-link:0' } }));
    expect(onChange.mock.lastCall?.[0].social_links).toEqual([...complete.social_links].reverse());
  });
});

function hero(target: any, data: any) {
  const onChange = vi.fn(), onTargetChange = vi.fn(), onDelete = vi.fn();
  act(() => root.render(<HeroSettingsEditor plugin={heroManifest as any} data={data} target={target} onChange={onChange} onTargetChange={onTargetChange} onDelete={onDelete} />));
  return { onChange, onTargetChange, onDelete };
}
function counter(target: any, data: any) {
  const onChange = vi.fn(), onTargetChange = vi.fn(), onDelete = vi.fn();
  act(() => root.render(<CounterSettingsEditor plugin={counterManifest as any} data={data} target={target} onChange={onChange} onTargetChange={onTargetChange} onDelete={onDelete} />));
  return { onChange, onTargetChange, onDelete };
}
describe('Hero content and image positioning', () => {
  it.each(['general', 'image', 'icon', 'eyebrow', 'title', 'subtitle', 'description', 'cta'])('retains authored data when editing %s', (type) => {
    const { onChange } = hero({ type, variant: 'primary' }, { title: 'Saved', retained: true });
    act(() => lastForm().onChange({ title_color: '#fff' }));
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ title: 'Saved', retained: true, title_color: '#fff' });
  });
  it.each([['left', 0, 50], ['right', 100, 50], ['top', 50, 0], ['bottom', 50, 100]])('converts legacy %s image positioning to focus coordinates', (background_position, x, y) => {
    hero({ type: 'general' }, { background_position });
    expect(lastForm().data).toMatchObject({ background_focus_x: x, background_focus_y: y });
  });
  it('preserves explicit zero image focus coordinates', () => {
    hero({ type: 'image' }, { background_focus_x: 0, background_focus_y: 0, background_position: 'right' });
    expect(lastForm().data).toMatchObject({ background_focus_x: 0, background_focus_y: 0 });
  });
  it.each([['image', 'image_url'], ['icon', 'icon'], ['eyebrow', 'eyebrow'], ['tagline', 'subtitle'], ['heading', 'title'], ['text', 'description'], ['button:primary', 'primary_button_text'], ['button:secondary', 'secondary_button_text']])('removes %s from content and element order', (key, field) => {
    const { onChange } = hero({ type: 'elements' }, { image_enabled: true, image_url: '/image.png', icon: 'star', eyebrow: 'Eyebrow', subtitle: 'Tagline', title: 'Heading', description: 'Text', primary_button_text: 'One', secondary_button_text: 'Two' });
    click(`Delete ${key}`);
    expect(onChange.mock.lastCall?.[0][field]).toBe('');
    expect(onChange.mock.lastCall?.[0].element_order).not.toContain(key);
  });
  it.each(['Image', 'Icon', 'Eyebrow', 'Tagline', 'Heading', 'Text', 'Button', 'Column', 'Separator'])('adds %s to the hero', (label) => {
    const { onChange } = hero({ type: 'elements' }, { image_enabled: false, image_url: '', icon: '', eyebrow: '', subtitle: '', title: '', description: '', primary_button_text: '', secondary_button_text: '' });
    clickSelector('[aria-label="Add hero element"]'); click(label);
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.lastCall?.[0].element_order.length).toBeGreaterThan(0);
  });
});

describe('Counter text styles', () => {
  it.each([true, false])('applies number styling with apply_to_all=%s without changing content', (apply_to_all) => {
    const items = [{ number: '12', description: 'First' }, { number: '34', description: 'Second' }];
    const { onChange } = counter({ type: 'text', index: 0, field: 'number' }, { items, apply_to_all });
    const styleForm = captures.forms.find((form) => form.data.custom_style);
    expect(styleForm.data.number_color).toBe('#123456');
    act(() => styleForm.onChange({ number_size: 42, number_color: '#abcdef', number_font_family: 'inherit', number: 'Must not change' }));
    expect(onChange.mock.lastCall?.[0].items[0]).toMatchObject({ ...items[0], number_size: 42, number_color: '#abcdef', custom_style: true });
    expect(onChange.mock.lastCall?.[0].items[1]).toEqual(apply_to_all ? { ...items[1], number_size: 42, number_color: '#abcdef', number_font_family: 'inherit', custom_style: true } : items[1]);
  });
  it.each([['lg', 20], ['18px', 18], [32, 32], ['invalid', 64]])('normalizes number size %s', (number_size, expected) => {
    counter({ type: 'text', index: 0, field: 'number' }, { items: [{ number: '1', description: 'One', number_size }] });
    expect(captures.forms.find((form) => form.data.custom_style).data.number_size).toBe(expected);
  });
  it('adds counters with localized defaults', () => {
    const { onChange, onTargetChange } = counter({ type: 'elements' }, { items: [] });
    clickSelector('[aria-label="Add counter"]');
    expect(onChange.mock.lastCall?.[0].items[0]).toMatchObject({ number: '0', description: 'Description' });
    expect(onTargetChange).toHaveBeenCalledWith({ type: 'text', index: 0, field: 'number' });
  });
});


function navbar(target: any, data: any) {
  const onChange = vi.fn(), onTargetChange = vi.fn(), onSave = vi.fn(), onHiddenOnPageChange = vi.fn();
  act(() => root.render(<NavbarSettingsEditor plugin={navbarManifest as any} data={data} target={target} onChange={onChange} onTargetChange={onTargetChange} onSave={onSave} saving={false} hiddenOnPage={false} onHiddenOnPageChange={onHiddenOnPageChange} />));
  return { onChange, onTargetChange, onSave, onHiddenOnPageChange };
}
describe('Navigation settings persistence', () => {
  it('retains dark color choices through navigation field filtering', () => {
    const dark = { background_color: '#123456', text_color: 'theme' };
    const { onChange } = navbar({ type: 'general' }, { background_color: '#ffffff', _dark_colors: dark });
    const form = lastForm();
    expect(form.data._dark_colors).toEqual(dark);
    const updated = { ...dark, background_color: '#345678' };
    act(() => form.onChange(form.data, { _dark_colors: updated }));
    expect(onChange.mock.lastCall?.[0]._dark_colors).toEqual(updated);
  });
  it('retains additional CTA dark choices without changing sibling CTAs', () => {
    const first = { cta_text: 'First', _dark_colors: { cta_color: '#111111' } };
    const { onChange } = navbar({ type: 'additionalCta', index: 1 }, { additional_ctas: [first, { cta_text: 'Second', _dark_colors: { cta_color: '#222222' } }] });
    const form = lastForm();
    act(() => form.onChange(form.data, { _dark_colors: { cta_color: '#333333' } }));
    expect(onChange.mock.lastCall?.[0].additional_ctas[0]).toEqual(first);
    expect(onChange.mock.lastCall?.[0].additional_ctas[1]._dark_colors).toEqual({ cta_color: '#333333' });
  });
  it.each([{ type: 'general' }, { type: 'logo' }, { type: 'brand' }, { type: 'cta', variant: 'primary' }, { type: 'cta', variant: 'secondary' }])('retains authored data when editing $type', (target) => {
    const { onChange } = navbar(target, { logo_text: 'Brand', retained: true });
    const field = Object.keys(lastForm().schema.properties)[0];
    act(() => lastForm().onChange({ ...lastForm().data, [field]: 'Edited' }, { [field]: 'Edited' }));
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ retained: true, [field]: 'Edited' });
  });
  it.each([['none', 'text'], ['image', 'both'], ['both', 'both'], ['text', 'text']])('adding brand text converts logo type %s to %s', (logo_type, expected) => {
    const { onChange } = navbar({ type: 'brand' }, { logo_type, logo_text: '', logo_image_url: logo_type === 'image' || logo_type === 'both' ? '/logo.png' : '' });
    act(() => lastForm().onChange({ logo_type: 'text', logo_text: 'Brand' }, { logo_text: 'Brand' }));
    expect(onChange.mock.lastCall?.[0].logo_type).toBe(expected);
  });
  it.each([['both', 'image'], ['text', 'none']])('clearing brand text converts logo type %s to %s', (logo_type, expected) => {
    const { onChange } = navbar({ type: 'brand' }, { logo_type, logo_text: 'Brand', logo_image_url: logo_type === 'both' ? '/logo.png' : '' });
    act(() => lastForm().onChange({ logo_text: '' }, { logo_text: '' }));
    expect(onChange.mock.lastCall?.[0].logo_type).toBe(expected);
  });
  it('switches CTA to an icon while retaining an accessible label', () => {
    const { onChange } = navbar({ type: 'cta', variant: 'primary' }, { cta_type: 'button', cta_text: 'Contact us', cta_icon_left: 'star', cta_aria_label: '' });
    act(() => lastForm().onChange({ ...lastForm().data, cta_type: 'icon' }, { cta_type: 'icon' }));
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ cta_type: 'icon', cta_aria_label: 'Contact us', cta_icon: 'star', cta_icon_left: '', cta_icon_right: '', cta_icon_position: 'left' });
  });
  it('edits additional CTAs without copying unrelated global fields into them', () => {
    const { onChange } = navbar({ type: 'additionalCta', index: 99 }, { retained: true, additional_ctas: [{ cta_text: 'First' }, { cta_text: 'Second', cta_url: '/old' }] });
    act(() => lastForm().onChange({ ...lastForm().data, cta_text: 'Edited', unrelated: 'discard' }, { cta_text: 'Edited', unrelated: 'discard' }));
    expect(onChange.mock.lastCall?.[0].additional_ctas[0]).toEqual({ cta_text: 'First' });
    expect(onChange.mock.lastCall?.[0].additional_ctas[1]).toMatchObject({ cta_text: 'Edited', cta_url: '/old' });
    expect(onChange.mock.lastCall?.[0].additional_ctas[1]).not.toHaveProperty('unrelated');
    expect(onChange.mock.lastCall?.[0].retained).toBe(true);
  });
  it('clamps a menu item selection and updates only that item', () => {
    const { onChange } = navbar({ type: 'menuItem', index: 99 }, { menu_items: [{ label: 'One', url: '/one' }, { label: 'Two', url: '/two' }] });
    click('Edit menu item');
    expect(onChange.mock.lastCall?.[0].menu_items).toEqual([{ label: 'One', url: '/one' }, { label: 'Edited', url: '/two' }]);
  });
  it('edits the selected divider without replacing its siblings', () => {
    const { onChange } = navbar({ type: 'divider', index: 1 }, { dividers: [{ thickness: 1 }, { thickness: 2, color: '#000' }] });
    act(() => lastForm().onChange({ thickness: 3, color: '#fff' }));
    expect(onChange.mock.lastCall?.[0].dividers).toEqual([{ thickness: 1 }, { thickness: 3, color: '#fff' }]);
  });
  it('persists appearance control settings', () => {
    const { onChange } = navbar({ type: 'appearance' }, { retained: true });
    click('Set dark appearance');
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ retained: true, appearance: { enabled: true, default_mode: 'dark' } });
  });
  const empty = { logo_type: 'none', logo_text: '', logo_image_url: '', cta_enabled: false, secondary_cta_enabled: false, menu_items: [], appearance: { enabled: false } };
  it.each(['Appearance switch', 'Menu item', 'CTA button', 'Divider', 'Logo image', 'Brand name'])('adds %s through navigation elements', (label) => {
    const { onChange, onTargetChange } = navbar({ type: 'elements' }, empty);
    clickSelector('[aria-label="Add navigation element"]'); click(label);
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.lastCall?.[0].element_order.length).toBeGreaterThan(0);
    expect(onTargetChange).toHaveBeenCalledOnce();
  });
  it.each([[true, false, 'secondary'], [true, true, 'additionalCta']])('adds the next CTA after enabled primary=%s secondary=%s', (primary, secondary, expectedType) => {
    const { onChange, onTargetChange } = navbar({ type: 'elements' }, { ...empty, cta_enabled: primary, secondary_cta_enabled: secondary });
    clickSelector('[aria-label="Add navigation element"]'); click('CTA button');
    expect(onTargetChange.mock.lastCall?.[0].type).toBe(expectedType === 'secondary' ? 'cta' : expectedType);
    if (expectedType === 'secondary') expect(onChange.mock.lastCall?.[0].secondary_cta_enabled).toBe(true);
    else expect(onChange.mock.lastCall?.[0].additional_ctas).toHaveLength(1);
  });
  it('shows advanced settings and routes page visibility', () => {
    const { onHiddenOnPageChange } = navbar({ type: 'general' }, {});
    click('Toggle advanced'); click('Hide on page');
    expect(onHiddenOnPageChange).toHaveBeenCalledWith(true);
    expect(host.textContent).toContain('Advanced');
  });
});


describe('Media layout settings', () => {
  it('updates gallery media while preserving captions and crop metadata for retained URLs', () => {
    const onChange = vi.fn();
    const images = [{ url: '/one.png', alt: 'One', caption: 'Saved', image_scale: 120 }, { url: '/two.png', alt: 'Two' }];
    act(() => root.render(<GallerySettingsEditor plugin={galleryManifest as any} data={{ images, retained: true }} target={{ type: 'general' }} onTargetChange={vi.fn()} onChange={onChange} onDelete={vi.fn()} />));
    act(() => captures.media[0].onChange(['/two.png', '/one.png', '/new.png']));
    expect(onChange.mock.lastCall?.[0].images.slice(0, 2)).toEqual([images[1], images[0]]);
    expect(onChange.mock.lastCall?.[0].images[2].url).toBe('/new.png');
    expect(onChange.mock.lastCall?.[0].retained).toBe(true);
  });
  it.each([['Image zoom', 'image_scale', 175], ['Visible area: Horizontal', 'image_focus_x', 25], ['Visible area: Vertical', 'image_focus_y', 75]])('updates gallery %s without replacing other metadata', (label, field, value) => {
    const onChange = vi.fn(); const image = { url: '/one.png', alt: 'One', caption: 'Saved' };
    act(() => root.render(<GallerySettingsEditor plugin={galleryManifest as any} data={{ images: [image] }} target={{ type: 'image', index: 0, mode: 'crop' }} onTargetChange={vi.fn()} onChange={onChange} onDelete={vi.fn()} />));
    act(() => captures.sliders.find((slider) => slider.label === label).onChange(value));
    expect(onChange.mock.lastCall?.[0].images).toEqual([{ ...image, [field]: value }]);
  });
  it('removes a selected gallery image and returns to general settings', () => {
    const onChange = vi.fn(), onTargetChange = vi.fn();
    act(() => root.render(<GallerySettingsEditor plugin={galleryManifest as any} data={{ images: [{ url: '/one.png' }, { url: '/two.png' }] }} target={{ type: 'image', index: 0, mode: 'crop' }} onTargetChange={onTargetChange} onChange={onChange} onDelete={vi.fn()} />));
    click('Remove');
    expect(onChange.mock.lastCall?.[0].images).toEqual([{ url: '/two.png' }]);
    expect(onTargetChange).toHaveBeenCalledWith({ type: 'general' });
  });
  it('reports a removed image and preserves general settings data', () => {
    act(() => root.render(<GallerySettingsEditor plugin={galleryManifest as any} data={{ images: [] }} target={{ type: 'image', index: 9, mode: 'crop' }} onTargetChange={vi.fn()} onChange={vi.fn()} onDelete={vi.fn()} />));
    expect(host.textContent).toContain('no longer in the gallery');
  });
  it('edits gallery metadata and switches to general settings', () => {
    const onChange = vi.fn(), onDelete = vi.fn();
    act(() => root.render(<GallerySettingsEditor plugin={galleryManifest as any} data={{ images: [{ url: '/one.png', alt: 'Old' }] }} target={{ type: 'general' }} onTargetChange={vi.fn()} onChange={onChange} onDelete={onDelete} />));
    const input = host.querySelector('input')!;
    act(() => Simulate.change(input, { target: { value: 'New alt' } } as any));
    expect(onChange.mock.lastCall?.[0].images[0].alt).toBe('New alt');
    click('Settings'); act(() => lastForm().onChange({ gap: '12px' }));
    expect(onChange.mock.lastCall?.[0].gap).toBe('12px');
    click('Remove whole gallery'); expect(onDelete).toHaveBeenCalledOnce();
  });
  it('adds a tab with content and removes the active default tab safely', () => {
    const onChange = vi.fn();
    act(() => root.render(<TabsSettingsEditor plugin={tabsManifest as any} data={{ items: [{ label: 'One', content: '<p>One</p>' }, { label: 'Two', content: '<p>Two</p>' }], default_tab: 1 }} onChange={onChange} onDelete={vi.fn()} />));
    const remove = [...host.querySelectorAll<HTMLElement>('button, [role=tab]')].filter((button) => button.textContent?.includes('Remove'))[1];
    act(() => remove.click());
    expect(onChange.mock.lastCall?.[0].items).toHaveLength(1);
    expect(onChange.mock.lastCall?.[0].default_tab).toBe(0);
    const add = [...host.querySelectorAll<HTMLElement>('button, [role=tab]')].find((button) => button.textContent?.includes('Add tab'))!;
    act(() => add.click());
    expect(onChange.mock.lastCall?.[0].items).toHaveLength(3);
    expect(onChange.mock.lastCall?.[0].items[2]).toMatchObject({ label: 'Tab 3', media_type: 'none' });
  });
  it('updates tab rich content and selected media without losing its label', () => {
    const onChange = vi.fn();
    act(() => root.render(<TabsSettingsEditor plugin={tabsManifest as any} data={{ items: [{ label: 'One', content: '<p>Old</p>', media_type: 'image', image_url: '/old.png' }] }} onChange={onChange} onDelete={vi.fn()} />));
    act(() => captures.richtext[0].onChange('<p>New</p>'));
    expect(onChange.mock.lastCall?.[0].items[0]).toMatchObject({ label: 'One', content: '<p>New</p>' });
    act(() => captures.media[0].onChange('/new.png'));
    expect(onChange.mock.lastCall?.[0].items[0]).toMatchObject({ label: 'One', image_url: '/new.png' });
    const label = host.querySelector('input')!;
    act(() => Simulate.change(label, { target: { value: 'Edited' } } as any));
    expect(onChange.mock.lastCall?.[0].items[0].label).toBe('Edited');
    click('Settings'); act(() => lastForm().onChange({ orientation: 'vertical' }));
    expect(onChange.mock.lastCall?.[0].orientation).toBe('vertical');
  });
  it.each(['general', 'slide'])('normalizes legacy Slider preset in %s settings', (type) => {
    const onChange = vi.fn();
    act(() => root.render(<SliderSettingsEditor plugin={sliderManifest as any} data={{ preset: 'showcase', retained: true }} target={{ type } as any} onTargetChange={vi.fn()} onChange={onChange} onDelete={vi.fn()} />));
    expect(lastForm().data.preset).toBe('classic');
    act(() => lastForm().onChange({ gap: '20px' }));
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ preset: 'classic', retained: true, gap: '20px' });
  });
  it('exposes custom slide settings only for a custom slider preset', () => {
    act(() => root.render(<SliderSettingsEditor plugin={sliderManifest as any} data={{ preset: 'custom' }} target={{ type: 'slide' }} onTargetChange={vi.fn()} onChange={vi.fn()} onDelete={vi.fn()} />));
    expect(lastForm().schema.properties).toHaveProperty('height');
    expect(lastForm().schema.properties).toHaveProperty('slides_visible');
  });
  it('shows empty slider instructions and navigates to slide settings', () => {
    const onTargetChange = vi.fn();
    act(() => root.render(<SliderSettingsEditor plugin={sliderManifest as any} data={{}} target={{ type: 'elements' }} onTargetChange={onTargetChange} onChange={vi.fn()} onDelete={vi.fn()} />));
    expect(host.textContent).toContain('Drop an element');
    click('Slides'); expect(onTargetChange).toHaveBeenCalledWith({ type: 'slide' });
  });
});

describe('Card element actions', () => {
  it.each(['Image', 'Icon', 'Heading', 'Badge', 'Button', 'Whole-card link', 'Row', 'Column', 'Separator'])('adds %s without dropping saved fields', (label) => {
    const { onChange } = card({ type: 'elements' }, { show_image: false, image: '', title: '', icon: '', texts: [], description: '', badges: [], buttons: [], link_overlay: false, retained: true });
    clickSelector('[aria-label="Add card element"]'); click(label);
    expect(onChange.mock.lastCall?.[0].retained).toBe(true);
    if (label === 'Whole-card link') expect(onChange.mock.lastCall?.[0].link_overlay).toBe(true);
    else expect(onChange.mock.lastCall?.[0].element_order.length).toBeGreaterThan(0);
  });
  it.each([['image', 'image', ''], ['icon', 'icon', ''], ['heading', 'title', ''], ['text:0', 'texts', []], ['badge:0', 'badges', []], ['button:0', 'buttons', []], ['link', 'link_overlay', false]])('deletes %s while retaining the current elements view', (key, field, expected) => {
    const { onChange } = card({ type: 'elements' }, { image: '/one.png', show_image: true, icon: 'star', title: 'Title', description: '', texts: [{ text: 'Text' }], badges: [{ text: 'Badge', area: 'image' }], buttons: [{ text: 'Button' }], link_overlay: true });
    click(`Delete ${key}`);
    expect(onChange.mock.lastCall?.[0][field as string]).toEqual(expected);
  });
  it('moves a card element and opens its settings through the element tree', () => {
    const { onChange, onTargetChange } = card({ type: 'elements' }, { title: 'Title', icon: 'star', description: '', texts: [], badges: [], buttons: [], show_image: false, element_order: ['heading', 'icon'] });
    const tree = captures.trees[captures.trees.length - 1];
    act(() => tree.onMove('icon', 'heading'));
    expect(onChange.mock.lastCall?.[0].element_order.slice(0, 2)).toEqual(['icon', 'heading']);
    click('Edit heading'); expect(onTargetChange).toHaveBeenLastCalledWith({ type: 'heading' });
  });
});

describe('Counter element actions', () => {
  it('opens both text editors and removes one counter', () => {
    const { onChange, onTargetChange } = counter({ type: 'elements' }, { items: [{ number: '1', description: 'First' }, { number: '2', description: 'Second' }] });
    click('Edit row Number'); expect(onTargetChange).toHaveBeenLastCalledWith({ type: 'text', index: 0, field: 'number' });
    click('Edit row Description'); expect(onTargetChange).toHaveBeenLastCalledWith({ type: 'text', index: 0, field: 'description' });
    click('Delete row Counter 1');
    expect(onChange.mock.lastCall?.[0].items).toEqual([{ number: '2', description: 'Second' }]);
  });
  it('updates description styling independently and toggles apply-to-all', () => {
    const { onChange } = counter({ type: 'text', index: 0, field: 'description' }, { items: [{ number: '1', description: 'Saved' }], apply_to_all: false });
    const form = captures.forms.find((item) => item.data.custom_style);
    act(() => form.onChange({ description_size: 22, description_color: '#eee', description_font_family: 'inherit' }));
    expect(onChange.mock.lastCall?.[0].items[0]).toMatchObject({ number: '1', description: 'Saved', description_size: 22 });
    click('Toggle advanced'); click('Apply to all counters');
    expect(onChange.mock.lastCall?.[0].apply_to_all).toBe(true);
    const input = host.querySelector('input')!;
    act(() => Simulate.change(input, { target: { value: 'custom-class' } } as any));
    expect(onChange.mock.lastCall?.[0].custom_class).toBe('custom-class');
  });
  it('reorders counters using their drag handles', () => {
    const { onChange } = counter({ type: 'elements' }, { items: [{ number: '1' }, { number: '2' }] });
    const rows = captures.rows.filter((row) => row.label.startsWith('Counter'));
    act(() => rows[0].onDragStart({ dataTransfer: { setData() {} } }));
    const groups = host.querySelectorAll('.editor-element-group');
    act(() => Simulate.drop(groups[1], { dataTransfer: { getData: () => '0' } } as any));
    expect(onChange.mock.lastCall?.[0].items).toEqual([{ number: '2' }, { number: '1' }]);
    act(() => rows[0].onDragEnd());
  });
});

describe('Navigation element actions', () => {
  const complete = { logo_type: 'both', logo_text: 'Brand', logo_image_url: '/logo.png', cta_enabled: true, secondary_cta_enabled: true, additional_ctas: [{ cta_text: 'Three' }, { cta_text: 'Four' }], dividers: [{ thickness: 1 }, { thickness: 2 }], menu_items: [{ label: 'One', url: '/one' }, { label: 'Two', url: '/two' }], appearance: { enabled: true } };
  it.each([['Logo image', 'logo_image_url', ''], ['Brand name', 'logo_text', ''], ['Primary CTA button', 'cta_enabled', false], ['Secondary CTA button', 'secondary_cta_enabled', false], ['CTA button', 'additional_ctas', [{ cta_text: 'Four' }]], ['Divider', 'dividers', [{ thickness: 2 }]], ['Menu item', 'menu_items', [{ label: 'Two', url: '/two' }]]])('removes %s while keeping other navigation content', (label, field, expected) => {
    const { onChange } = navbar({ type: 'elements' }, complete);
    click(`Delete row ${label}`);
    expect(onChange.mock.lastCall?.[0][field as string]).toEqual(expected);
  });
  it.each([['Logo image', 'logo'], ['Brand name', 'brand'], ['Primary CTA button', 'cta'], ['Secondary CTA button', 'cta'], ['CTA button', 'additionalCta'], ['Divider', 'divider'], ['Menu item', 'menuItem'], ['Appearance switch', 'appearance']])('opens %s editor from the row', (label, type) => {
    const { onTargetChange } = navbar({ type: 'elements' }, complete);
    click(`Edit row ${label}`); expect(onTargetChange.mock.lastCall?.[0].type).toBe(type);
  });
  it('removes the appearance control without resetting its default mode', () => {
    const { onChange } = navbar({ type: 'elements' }, { ...complete, appearance: { enabled: true, default_mode: 'dark' } });
    click('Delete row Appearance switch');
    expect(onChange.mock.lastCall?.[0].appearance).toMatchObject({ enabled: false, default_mode: 'dark' });
  });
  it('reorders navigation content through its drag callbacks', () => {
    const { onChange } = navbar({ type: 'elements' }, { ...complete, element_order: ['logo:brand', 'logo:image'] });
    const brandRow = captures.rows.find((row) => row.label === 'Brand name');
    act(() => brandRow.onDragStart({ dataTransfer: { setData() {} } }));
    const target = captures.rows.filter((row) => row.label === 'Logo image').pop();
    act(() => target.onDrop({ preventDefault() {} }));
    expect(onChange.mock.lastCall?.[0].element_order.slice(0, 2)).toEqual(['logo:image', 'logo:brand']);
    act(() => brandRow.onDragEnd());
  });
});


const comparisonData = { title: 'Saved', plans: [{ name: 'One', primary_value: '10', primary_value_label: 'Price', primary_value_note: 'Monthly', description: 'First description', bullet_list: 'First bullet', note: 'First note', highlighted: true, highlight_label: 'Badge', cta_label: 'Buy', cta_url: '/buy', heading_elements: ['name', 'value_label', 'value', 'value_note', 'description', 'list', 'note', 'badge', 'cta'] }, { name: 'Two', heading_elements: ['name'] }], features: [{ label: 'Storage', group: 'Features', description: 'Space', values: [{ type: 'text', text: 'One' }, { type: 'boolean', boolean: true }] }] };
function comparison(index: number | null, field: any = null) {
  const onChange = vi.fn(), onOptionSelect = vi.fn();
  act(() => root.render(<DataTableSettingsEditor plugin={comparisonManifest as any} data={comparisonData} selectedOptionIndex={index} selectedOptionTextField={field} selectedOptionRevision={0} onOptionSelect={onOptionSelect} onChange={onChange} onDelete={vi.fn()} />));
  return { onChange, onOptionSelect };
}
function changeLabeled(label: string, value: string, checked?: boolean) {
  const wrapper = [...host.querySelectorAll('label')].find((item) => item.querySelector('span')?.textContent === label);
  expect(wrapper, label).toBeDefined();
  const input = wrapper!.querySelector('input,textarea,select')!;
  act(() => Simulate.change(input, { target: { value, checked } } as any));
}
describe('Comparison table data editing', () => {
  it('resets the dark option color without clearing its authored light color', () => {
    const onChange = vi.fn();
    const data = { ...comparisonData, plans: [{ ...comparisonData.plans[0], background_color: '#abcdef', _dark_colors: { background_color: '#123456', text_color: '#eeeeee' } }, comparisonData.plans[1]] };
    act(() => root.render(<ColorAppearanceContext.Provider value={{ enabled: true, mode: 'dark', setMode: vi.fn() }}>
      <DataTableSettingsEditor plugin={comparisonManifest as any} data={data} selectedOptionIndex={0} selectedOptionTextField={null} selectedOptionRevision={0} onOptionSelect={vi.fn()} onChange={onChange} onDelete={vi.fn()} />
    </ColorAppearanceContext.Provider>));
    click('Use inherited background');
    expect(onChange.mock.lastCall?.[0].plans[0]).toMatchObject({ background_color: '#abcdef', _dark_colors: { background_color: 'theme', text_color: '#eeeeee' } });
    expect(onChange.mock.lastCall?.[0].plans[1].name).toBe('Two');
  });
  it.each([['option_name', 'Option name', 'name'], ['option_value_label', 'Label', 'primary_value_label'], ['option_value', 'Main value', 'primary_value'], ['option_value_note', 'Visible context', 'primary_value_note'], ['option_description', 'Description', 'description'], ['option_list', 'Bullet list', 'bullet_list'], ['option_note', 'Option note', 'note'], ['option_badge', 'Badge text', 'highlight_label'], ['option_cta', 'Button label', 'cta_label']])('updates %s content without changing the other option', (field, label, property) => {
    const { onChange } = comparison(0, field);
    changeLabeled(label, 'Edited');
    expect(onChange.mock.lastCall?.[0].plans[0][property]).toBe('Edited');
    expect(onChange.mock.lastCall?.[0].plans[1].name).toBe('Two');
  });
  it('updates heading styles without changing option content', () => {
    const { onChange } = comparison(0, 'option_name');
    changeLabeled('Text size (px)', '25');
    expect(onChange.mock.lastCall?.[0].heading_styles.option_name.font_size).toBe(25);
    changeLabeled('Weight', '700');
    expect(onChange.mock.lastCall?.[0].heading_styles.option_name.font_weight).toBe('700');
    changeLabeled('Alignment', 'right');
    expect(onChange.mock.lastCall?.[0].heading_styles.option_name.alignment).toBe('right');
    act(() => captures.colors[0].onChange('#abcdef'));
    expect(onChange.mock.lastCall?.[0].heading_styles.option_name.color).toBe('#abcdef');
    click('Use inherited color');
    expect(onChange.mock.lastCall?.[0].heading_styles.option_name.color).toBe('');
    const checkbox = host.querySelector('input[type="checkbox"]')!;
    act(() => Simulate.change(checkbox, { target: { checked: true } } as any));
    expect(onChange.mock.lastCall?.[0].heading_styles.option_name.text_decoration).toContain('bold');
    click('Move later');
    expect(onChange.mock.lastCall?.[0].plans[0].heading_elements.slice(0, 2)).toEqual(['value_label', 'name']);
  });
  it('edits option appearance, inheritance and size tokens', () => {
    const { onChange } = comparison(0);
    changeLabeled('Option name', 'Renamed'); expect(onChange.mock.lastCall?.[0].plans[0].name).toBe('Renamed');
    changeLabeled('Highlight this option', '', false); expect(onChange.mock.lastCall?.[0].plans[0].highlighted).toBe(false);
    for (const [label, field] of [['Background color', 'background_color'], ['Text color', 'text_color'], ['Border color', 'border_color']]) {
      act(() => captures.colors.find((color) => color.label === label).onChange('#123456'));
      expect(onChange.mock.lastCall?.[0].plans[0][field]).toBe('#123456');
    }
    for (const [label, field] of [['Use inherited background', 'background_color'], ['Use inherited text color', 'text_color'], ['Use inherited border color', 'border_color']]) {
      click(label); expect(onChange.mock.lastCall?.[0].plans[0][field]).toBe('');
    }
    for (const [label, field, value, expected] of [['Padding', 'padding', 10, 10], ['Border width', 'border_width', 3, 'normal'], ['Corner radius', 'border_radius', 3, 'md']]) {
      act(() => captures.sliders.find((slider) => slider.label === label).onChange(value));
      expect(onChange.mock.lastCall?.[0].plans[0][field as string]).toBe(expected);
    }
    click('Move down'); expect(onChange.mock.lastCall?.[0].plans[0].name).toBe('Two');
    click('Remove option'); expect(onChange.mock.lastCall?.[0].plans).toHaveLength(1);
  });
  it('adds and deletes options through the element list', () => {
    const { onChange, onOptionSelect } = comparison(null);
    click('Elements');
    click('+ Add option'); expect(onChange.mock.lastCall?.[0].plans).toHaveLength(3);
    expect(onOptionSelect).toHaveBeenLastCalledWith(2);
    click('Delete option:0'); expect(onChange.mock.lastCall?.[0].plans).toHaveLength(1);
    click('Edit option:1'); expect(onOptionSelect).toHaveBeenLastCalledWith(1);
  });
  it('adds, edits and removes comparison points', () => {
    const { onChange } = comparison(null);
    click('Elements'); click('Edit row Comparison details');
    click('+ Add comparison point'); expect(onChange.mock.lastCall?.[0].features).toHaveLength(2);
    const labels = [...host.querySelectorAll('label span')].map((span) => span.textContent);
    expect(labels).toContain('Comparison point label');
    changeLabeled('Comparison point label', 'Updated point'); expect(onChange.mock.lastCall?.[0].features[0].label).toBe('Updated point');
    click('Remove comparison point'); expect(onChange.mock.lastCall?.[0].features).toHaveLength(0);
  });
});


function featureGrid(target: any, data: any) {
  const onChange = vi.fn(), onTargetChange = vi.fn(), onDelete = vi.fn();
  act(() => root.render(<FeatureGridSettingsEditor plugin={featureGridManifest as any} data={data} target={target} onChange={onChange} onTargetChange={onTargetChange} onDelete={onDelete} />));
  return { onChange, onTargetChange, onDelete };
}
function lastRow(label: string) {
  const rows = captures.rows.filter((row) => row.label === label);
  expect(rows.length).toBeGreaterThan(0);
  return rows[rows.length - 1];
}
function dragBetweenRows(fromLabel: string, toLabel: string, key: string) {
  const dataTransfer = { effectAllowed: '', dropEffect: '', setData: vi.fn(), getData: () => key };
  const start = lastRow(fromLabel);
  act(() => start.onDragStart({ dataTransfer }));
  act(() => { lastRow(toLabel).onDragOver({ preventDefault() {}, dataTransfer }); lastRow(toLabel).onDragEnter({ preventDefault() {} }); });
  act(() => lastRow(toLabel).onDrop({ preventDefault() {}, dataTransfer }));
  act(() => lastRow(fromLabel).onDragEnd());
  expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', key);
}
describe('Feature Grid authored content', () => {
  it('records an explicit light background choice even when white is unchanged', () => {
    const data = { card_background_color: '#ffffff', features: [{ title: 'Authored' }] };
    const { onChange } = featureGrid({ type: 'feature', index: 0, element: 'general' }, data);
    const form = lastForm();
    act(() => form.onChange(form.data, { card_background_color: '#ffffff', _dark_colors: { card_background_color: 'theme' } }));
    const saved = JSON.parse(JSON.stringify(onChange.mock.lastCall?.[0]));
    expect(saved).toMatchObject({ card_background_color: '#ffffff', card_background_light_explicit: true, features: data.features });
    act(() => form.onChange(form.data, { card_background_color: '' }));
    expect(onChange.mock.lastCall?.[0].card_background_light_explicit).toBe(false);
  });
  it('does not mark legacy light backgrounds when only the dark choice changes', () => {
    const { onChange } = featureGrid({ type: 'feature', index: 0, element: 'general' }, { card_background_color: '#ffffff', features: [{ title: 'Authored' }] });
    const form = lastForm();
    act(() => form.onChange(form.data, { _dark_colors: { card_background_color: '#123456' } }));
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ card_background_color: '#ffffff', card_background_light_explicit: false, _dark_colors: { card_background_color: '#123456' } });
  });

  const features = [
    { title: 'First', description: 'First description', icon: 'star', icon_type: 'emoji', link_text: 'Read one', link_url: '/one' },
    { title: 'Second', description: 'Second description', icon: 'moon', icon_type: 'emoji', link_text: 'Read two', link_url: '/two' },
  ];
  const data = { section_title: 'Grid title', section_subtitle: 'Grid eyebrow', section_description: 'Grid description', features, retained: true };
  it.each(['general', 'title', 'subtitle', 'description'])('applies only the changed fields from %s settings', (type) => {
    const { onChange } = featureGrid({ type }, data);
    act(() => lastForm().onChange({ ...lastForm().data, retained: false, section_title: 'New title' }, { section_title: 'New title' }));
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ section_title: 'New title', retained: true, features });
  });
  it.each([['image', 'image_scale', 150], ['title', 'title_color', '#123456'], ['description', 'description', 'Edited description'], ['link', 'link_url', '/new']])('updates selected card %s while retaining sibling content', (element, field, value) => {
    const { onChange } = featureGrid({ type: 'feature', index: 99, element }, data);
    act(() => lastForm().onChange({ title: 'Stale title', [field]: value }, { [field]: value }));
    expect(onChange.mock.lastCall?.[0].features).toEqual([features[0], { ...features[1], [field]: value }]);
  });
  it('updates icon type and image crop without replacing the selected card', () => {
    const { onChange } = featureGrid({ type: 'feature', index: 0, element: 'icon' }, { ...data, features: [{ ...features[0], icon_type: 'image' }, features[1]] });
    act(() => captures.icons[0].onChange('new-icon'));
    expect(onChange.mock.lastCall?.[0].features[0]).toMatchObject({ title: 'First', icon: 'new-icon', icon_type: 'image' });
    act(() => captures.icons[0].onChangeWithType('moon', 'phosphor'));
    expect(onChange.mock.lastCall?.[0].features[0]).toMatchObject({ title: 'First', icon: 'moon', icon_type: 'phosphor' });
    act(() => lastForm().onChange({}, { icon_image_scale: 120 }));
    expect(onChange.mock.lastCall?.[0].features[0]).toMatchObject({ title: 'First', icon_image_scale: 120 });
  });
  it('adds a card with the existing shared element order', () => {
    const { onChange, onTargetChange } = featureGrid({ type: 'elements' }, { ...data, card_element_order: ['title', 'icon', 'description', 'link'] });
    clickSelector('[aria-label="Add feature"]');
    const next = onChange.mock.lastCall?.[0];
    expect(next.features).toHaveLength(3);
    expect(next.features.slice(0, 2)).toEqual(features);
    expect(next.features[2].element_order).toEqual(['title', 'icon', 'description', 'link']);
    expect(next.element_order).toContain('feature:2');
    expect(onTargetChange).toHaveBeenLastCalledWith({ type: 'feature', index: 2, element: 'elements' });
  });
  it.each([['Eyebrow text', 'section_subtitle'], ['Heading', 'section_title'], ['Description', 'section_description']])('removes %s without dropping the cards', (label, field) => {
    const { onChange } = featureGrid({ type: 'elements' }, data);
    click(`Delete row ${label}`);
    expect(onChange.mock.lastCall?.[0][field]).toBe('');
    expect(onChange.mock.lastCall?.[0].features).toEqual(features);
  });
  it('deletes the first card and renumbers its saved order entries', () => {
    const { onChange, onTargetChange } = featureGrid({ type: 'elements' }, { ...data, element_order: ['feature:1', 'title', 'feature:0', 'description', 'subtitle'] });
    click('Delete row Card');
    // The first visible row is the second saved card, so deleting it leaves card 0.
    expect(onChange.mock.lastCall?.[0].features).toEqual([features[0]]);
    expect(onChange.mock.lastCall?.[0].element_order).toEqual(['title', 'feature:0', 'description', 'subtitle']);
    expect(onTargetChange).toHaveBeenCalledWith({ type: 'elements' });
  });
  it.each([['Eyebrow text', 'subtitle'], ['Heading', 'title'], ['Description', 'description'], ['Card', 'feature']])('opens %s settings from the element list', (label, type) => {
    const { onTargetChange } = featureGrid({ type: 'elements' }, data);
    click(`Edit row ${label}`);
    expect(onTargetChange.mock.lastCall?.[0].type).toBe(type);
  });
  it('moves top-level content through the element drag callbacks', () => {
    const { onChange } = featureGrid({ type: 'elements' }, { ...data, element_order: ['subtitle', 'title', 'description', 'feature:0', 'feature:1'] });
    dragBetweenRows('Heading', 'Eyebrow text', 'title');
    expect(onChange.mock.lastCall?.[0].element_order.slice(0, 2)).toEqual(['title', 'subtitle']);
  });
  it('reorders card elements consistently across all cards', () => {
    const { onChange } = featureGrid({ type: 'feature', index: 0, element: 'elements' }, data);
    dragBetweenRows('Heading', 'Icon', 'title');
    const next = onChange.mock.lastCall?.[0];
    expect(next.card_element_order.slice(0, 2)).toEqual(['title', 'icon']);
    expect(next.features.map((feature: any) => feature.element_order)).toEqual([next.card_element_order, next.card_element_order]);
    expect(next.features.map((feature: any) => feature.title)).toEqual(['First', 'Second']);
  });
  it('adds image slots to the shared structure without modifying card content', () => {
    const { onChange, onTargetChange } = featureGrid({ type: 'feature', index: 0, element: 'elements' }, data);
    clickSelector('[aria-label="Add image"]');
    const next = onChange.mock.lastCall?.[0];
    expect(next.card_element_order).toContain('image');
    expect(next.features.every((feature: any) => feature.element_order.includes('image'))).toBe(true);
    expect(onTargetChange).toHaveBeenLastCalledWith({ type: 'feature', index: 0, element: 'image' });
  });
  it.each([['Icon', 'icon'], ['Heading', 'title'], ['Description', 'description'], ['Link', 'link_url']])('removes a selected card %s while preserving other cards', (label, field) => {
    const { onChange, onTargetChange } = featureGrid({ type: 'feature', index: 0, element: 'elements' }, data);
    click(`Edit row ${label}`); expect(onTargetChange.mock.lastCall?.[0]).toMatchObject({ type: 'feature', index: 0 });
    click(`Delete row ${label}`);
    expect(onChange.mock.lastCall?.[0].features[0][field]).toBe('');
    expect(onChange.mock.lastCall?.[0].features[1]).toEqual(features[1]);
  });
  it('removes the shared image slot but clears only the selected image', () => {
    const withImages = features.map((feature, index) => ({ ...feature, image: `/image-${index}.png`, image_alt: `Alt ${index}` }));
    const { onChange } = featureGrid({ type: 'feature', index: 0, element: 'elements' }, { ...data, features: withImages });
    click('Delete row Image');
    expect(onChange.mock.lastCall?.[0].features[0]).toMatchObject({ image: '', image_alt: '' });
    expect(onChange.mock.lastCall?.[0].features[1].image).toBe('/image-1.png');
    expect(onChange.mock.lastCall?.[0].card_element_order).not.toContain('image');
  });
});

describe('Footer layout and ordering', () => {
  const data = {
    logo_text: 'Brand', logo_image_url: '/logo.png', tagline: 'Tagline',
    link_columns: [{ title: 'First column', links: [{ label: 'One', url: '/one' }, { label: 'Two', url: '/two' }] }, { title: 'Second column', links: [{ label: 'Other', url: '/other' }] }],
    legal_links: [{ label: 'Privacy', url: '/privacy' }], copyright_text: 'Copyright',
    social_enabled: true, social_links: [{ platform: 'github', url: '/github' }],
    newsletter_enabled: true, divider_enabled: true,
  };
  it('moves brand content while retaining its authored order', () => {
    const { onChange } = footer({ type: 'elements' }, { ...data, brand_element_order: ['logo', 'brandName', 'description'] });
    dragBetweenRows('Description', 'Logo image', 'brand:description');
    expect(onChange.mock.lastCall?.[0].brand_element_order).toEqual(['description', 'logo', 'brandName']);
    expect(onChange.mock.lastCall?.[0].logo_text).toBe('Brand');
  });
  it('moves link columns without mixing their links', () => {
    const { onChange, onTargetChange } = footer({ type: 'elements' }, data);
    const row = captures.rows.find((row) => row.textContent === 'First column');
    act(() => row.onDrop({ preventDefault() {}, dataTransfer: { getData: () => 'link-column:1' } }));
    expect(onChange.mock.lastCall?.[0].link_columns).toEqual([...data.link_columns].reverse());
    expect(onTargetChange).toHaveBeenLastCalledWith({ type: 'links', index: 0 });
  });
  it('moves links within their own column and ignores links from another column', () => {
    const { onChange, onTargetChange } = footer({ type: 'elements' }, data);
    const row = captures.rows.find((row) => row.label === 'Link' && row.textContent === 'Two');
    act(() => row.onDrop({ preventDefault() {}, dataTransfer: { getData: () => 'link-item:1:0' } }));
    expect(onChange).not.toHaveBeenCalled();
    act(() => row.onDrop({ preventDefault() {}, dataTransfer: { getData: () => 'link-item:0:0' } }));
    expect(onChange.mock.lastCall?.[0].link_columns[0].links).toEqual([...data.link_columns[0].links].reverse());
    expect(onChange.mock.lastCall?.[0].link_columns[1]).toEqual(data.link_columns[1]);
    expect(onTargetChange).toHaveBeenLastCalledWith({ type: 'links', index: 0, linkIndex: 1 });
  });
  it('moves legal links relative to copyright', () => {
    const { onChange } = footer({ type: 'elements' }, { ...data, legal_element_order: ['copyright', 'link:0'] });
    dragBetweenRows('Legal link', 'Copyright', 'legal:link:0');
    expect(onChange.mock.lastCall?.[0].legal_element_order).toEqual(['link:0', 'copyright']);
  });
  it.each([['Brand', 'brand'], ['Link list', 'links'], ['Copyright and legal links', 'legal'], ['Social links', 'social'], ['Newsletter', 'newsletter'], ['Separator', 'separator']])('moves top-level %s relative to other footer sections', (label, key) => {
    const initial = ['brand', 'links', 'social', 'newsletter', 'separator', 'legal'];
    const { onChange } = footer({ type: 'elements' }, { ...data, element_order: initial });
    const target = key === 'brand' ? 'Copyright and legal links' : 'Brand';
    const targetKey = key === 'brand' ? 'legal' : 'brand';
    dragBetweenRows(label, target, `section:${key}`);
    const expected = [...initial]; expected.splice(expected.indexOf(key), 1); expected.splice(expected.indexOf(targetKey), 0, key);
    expect(onChange.mock.lastCall?.[0].element_order).toEqual(expected);
  });
  it('edits row columns and alignment without changing its children', () => {
    const row = { id: 'row1', type: 'row', children: ['brand', 'links'], columns: 2, justify: 'start' };
    const { onChange } = footer({ type: 'layout', id: 'row1' }, { ...data, layout_elements: [row] });
    const selects = host.querySelectorAll('select');
    act(() => Simulate.change(selects[0], { target: { value: '3' } } as any));
    expect(onChange.mock.lastCall?.[0].layout_elements).toEqual([{ ...row, columns: 3 }]);
    act(() => Simulate.change(selects[1], { target: { value: 'space-between' } } as any));
    expect(onChange.mock.lastCall?.[0].layout_elements).toEqual([{ ...row, justify: 'space-between' }]);
  });
  it('drops sections into a footer row and removes the row without deleting its children', () => {
    const row = { id: 'row1', type: 'row', children: [] };
    const { onChange, onTargetChange } = footer({ type: 'elements' }, { ...data, layout_elements: [row] });
    const brand = lastRow('Brand');
    const transfer = { setData: vi.fn(), getData: () => 'section:brand', dropEffect: '', effectAllowed: '' };
    act(() => brand.onDragStart({ dataTransfer: transfer }));
    const slots = host.querySelector('.plugin-layout-slots')!;
    act(() => { Simulate.dragOver(slots, { dataTransfer: transfer } as any); Simulate.dragEnter(slots, { dataTransfer: transfer } as any); });
    act(() => Simulate.drop(slots, { dataTransfer: transfer } as any));
    expect(onChange.mock.lastCall?.[0].layout_elements[0].children).toContain('brand');
    click('Edit row Row'); expect(onTargetChange).toHaveBeenCalledWith({ type: 'layout', id: 'row1' });
    click('Delete row Row');
    expect(onChange.mock.lastCall?.[0].layout_elements).toEqual([]);
    expect(onChange.mock.lastCall?.[0].logo_text).toBe('Brand');
  });
  it('applies a footer preset without replacing authored content', () => {
    const { onChange } = footer({ type: 'general' }, data);
    const preset = [...host.querySelectorAll<HTMLButtonElement>('.editor-style-preset')].find((button) => button.querySelector('.editor-style-preset-label')?.textContent === 'Dark')!;
    act(() => preset.click());
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ logo_text: 'Brand', background_color: '#0f172a', heading_color: '#f8fafc', link_columns: data.link_columns });
    expect(lastForm().schema.properties).not.toHaveProperty('layout');
    const custom = [...host.querySelectorAll<HTMLButtonElement>('.editor-style-preset')].find((button) => button.querySelector('.editor-style-preset-label')?.textContent === 'Custom')!;
    act(() => custom.click());
    expect(onChange).toHaveBeenCalledOnce();
    expect(lastForm().schema.properties).toHaveProperty('layout');
    click('General');
  });
});


describe('Tab and gallery ordering controls', () => {
  const items = [{ label: 'One', content: '<p>One</p>', media_type: 'video', video_url: '/one.mp4', video_title: 'Video one' }, { label: 'Two', content: '<p>Two</p>', media_type: 'image', image_url: '/two.png', image_alt: 'Image two' }];
  it('updates tab video metadata, media position and type independently', () => {
    const onChange = vi.fn();
    act(() => root.render(<TabsSettingsEditor plugin={tabsManifest as any} data={{ items, retained: true }} onChange={onChange} onDelete={vi.fn()} />));
    for (const [label, field, value] of [['Video URL', 'video_url', '/new.mp4'], ['Video title', 'video_title', 'Edited video'], ['Position', 'media_position', 'below'], ['Media type', 'media_type', 'none']]) {
      changeLabeled(label, value);
      expect(onChange.mock.lastCall?.[0].items).toEqual([{ ...items[0], [field]: value }, items[1]]);
      expect(onChange.mock.lastCall?.[0].retained).toBe(true);
    }
    changeLabeled('Alternative text', 'Edited image alt');
    expect(onChange.mock.lastCall?.[0].items[1]).toMatchObject({ label: 'Two', image_alt: 'Edited image alt' });
    const radios = host.querySelectorAll('input[type="radio"]');
    act(() => Simulate.change(radios[1]));
    expect(onChange.mock.lastCall?.[0].default_tab).toBe(1);
  });
  it('uses keyboard move controls while keeping the default tab attached to its content', () => {
    const onChange = vi.fn();
    act(() => root.render(<TabsSettingsEditor plugin={tabsManifest as any} data={{ items, default_tab: 0 }} onChange={onChange} onDelete={vi.fn()} />));
    click('Move down');
    expect(onChange.mock.lastCall?.[0].items).toEqual([items[1], items[0]]);
    expect(onChange.mock.lastCall?.[0].default_tab).toBe(1);
    const up = [...host.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent?.trim() === 'Move up' && !button.disabled)!;
    act(() => up.click());
    expect(onChange.mock.lastCall?.[0].items).toEqual([items[1], items[0]]);
  });
  it('reorders tabs by drag and keeps the selected default content', () => {
    const onChange = vi.fn();
    act(() => root.render(<TabsSettingsEditor plugin={tabsManifest as any} data={{ items, default_tab: 0 }} onChange={onChange} onDelete={vi.fn()} />));
    const handle = host.querySelector('.tabs-settings-editor__drag')!;
    const target = host.querySelectorAll('.tabs-settings-editor__item')[1];
    const dataTransfer = { setData: vi.fn(), getData: () => '0', dropEffect: '', effectAllowed: '' };
    act(() => Simulate.dragStart(handle, { dataTransfer } as any));
    act(() => { Simulate.dragOver(target, { dataTransfer } as any); Simulate.dragEnter(target, { dataTransfer } as any); });
    expect(target.className).toContain('drop-target');
    act(() => Simulate.drop(target, { dataTransfer } as any));
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ items: [items[1], items[0]], default_tab: 1 });
    act(() => Simulate.dragEnd(handle, { dataTransfer } as any));
    expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', '0');
  });
  it('reorders gallery metadata together with each image', () => {
    const images = [{ url: '/one.png', caption: 'One' }, { url: '/two.png', caption: 'Two', image_scale: 120 }];
    const onChange = vi.fn();
    act(() => root.render(<GallerySettingsEditor plugin={galleryManifest as any} data={{ images }} target={{ type: 'general' }} onTargetChange={vi.fn()} onChange={onChange} onDelete={vi.fn()} />));
    const handle = host.querySelector('.gallery-settings-editor__drag')!;
    const target = host.querySelectorAll('.gallery-settings-editor__item')[1];
    const dataTransfer = { setData: vi.fn(), getData: () => '0', dropEffect: '', effectAllowed: '' };
    act(() => Simulate.dragStart(handle, { dataTransfer } as any));
    act(() => { Simulate.dragOver(target, { dataTransfer } as any); Simulate.dragEnter(target, { dataTransfer } as any); });
    act(() => Simulate.drop(target, { dataTransfer } as any));
    expect(onChange.mock.lastCall?.[0].images).toEqual([images[1], images[0]]);
    act(() => Simulate.dragEnd(handle, { dataTransfer } as any));
    expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', '0');
    changeLabeled('Caption', 'Edited caption');
    expect(onChange.mock.lastCall?.[0].images).toEqual([{ ...images[0], caption: 'Edited caption' }, images[1]]);
  });
});


describe('FAQ sidebar editing', () => {
  const data = { heading: 'Saved heading', categories: [{ name: 'General', visible: true }, { name: 'Advanced', visible: false }], items: [{ question: 'One?', answer: '<p>One</p>', category: 'General' }, { question: 'Two?', answer: '<p>Two</p>', category: 'Advanced' }] };
  function faq() {
    const onChange = vi.fn();
    act(() => root.render(<FaqSettingsEditor plugin={faqManifest as any} data={data} onChange={onChange} />));
    return onChange;
  }
  it('updates only fields reported as changed by section and item forms', () => {
    const onChange = faq();
    act(() => lastForm().onChange({ heading: 'Stale' }, { question_color: '#abcdef' }));
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ heading: 'Saved heading', question_color: '#abcdef', items: data.items });
    click('Elements'); click('Edit row Question 1');
    expect(lastForm().data).toEqual(data.items[0]);
    act(() => lastForm().onChange({ answer: 'Stale' }, { question: 'Edited?' }));
    expect(onChange.mock.lastCall?.[0].items).toEqual([{ ...data.items[0], question: 'Edited?' }, data.items[1]]);
    expect(lastForm().uiConfig.fields.category.options).toContainEqual({ value: 'Advanced', label: 'Advanced' });
    const back = [...host.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent?.trim() === 'Elements')!;
    act(() => back.click());
    expect(host.textContent).toContain('Edit row Question 2');
  });
  it('adds and deletes questions without changing the existing answer HTML', () => {
    const onChange = faq(); click('Elements');
    click('+ Add question');
    expect(onChange.mock.lastCall?.[0].items).toHaveLength(3);
    expect(onChange.mock.lastCall?.[0].items.slice(0, 2)).toEqual(data.items);
    expect(onChange.mock.lastCall?.[0].items[2]).toMatchObject({ question: 'New question', initially_open: false });
    click('Delete row Question 1');
    expect(onChange.mock.lastCall?.[0].items).toEqual([data.items[1]]);
  });
  it('reorders questions using the keyboard controls', () => {
    const onChange = faq(); click('Elements');
    const down = [...host.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent?.trim() === 'Move down' && !button.disabled)!;
    act(() => down.click()); expect(onChange.mock.lastCall?.[0].items).toEqual([...data.items].reverse());
    const up = [...host.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent?.trim() === 'Move up' && !button.disabled)!;
    act(() => up.click()); expect(onChange.mock.lastCall?.[0].items).toEqual([...data.items].reverse());
  });
  it('renames categories in associated questions and removes category references safely', () => {
    const onChange = faq(); click('Elements');
    const categories = [...host.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent?.startsWith('Categories'))!;
    act(() => categories.click());
    const input = host.querySelector('input[value="General"]') ?? host.querySelector('input');
    act(() => Simulate.change(input!, { target: { value: 'Renamed' } } as any));
    expect(onChange.mock.lastCall?.[0].categories[0].name).toBe('Renamed');
    expect(onChange.mock.lastCall?.[0].items[0].category).toBe('Renamed');
    click('Hide'); expect(onChange.mock.lastCall?.[0].categories[0].visible).toBe(false);
    click('Show'); expect(onChange.mock.lastCall?.[0].categories[1].visible).toBe(true);
    click('Remove category');
    expect(onChange.mock.lastCall?.[0].categories).toEqual([data.categories[1]]);
    expect(onChange.mock.lastCall?.[0].items[0].category).toBe('');
    click('+ Add category');
    expect(onChange.mock.lastCall?.[0].categories).toHaveLength(3);
    expect(onChange.mock.lastCall?.[0].show_categories).toBe(true);
  });
});

describe('FAQ canvas controls', () => {
  const data = { items: [{ question: 'One?', category: '', initially_open: false }, { question: 'Two?', category: '', initially_open: true }], categories: [{ name: 'General' }, { name: 'Advanced', visible: false }] };
  it('routes item actions and preserves data when assigning a category', () => {
    const onAction = vi.fn(), onItemsChange = vi.fn();
    act(() => root.render(<FaqCanvasControls data={data} target={{ type: 'item', index: 0, container: host }} onAction={onAction} onItemsChange={onItemsChange} />));
    for (const [label, action] of [['Closed by default', 'toggle-initial'], ['Edit answer', 'edit-answer'], ['Duplicate', 'duplicate'], ['Remove', 'remove']]) {
      click(label); expect(onAction).toHaveBeenLastCalledWith(action, 0);
    }
    act(() => Simulate.change(host.querySelector('select')!, { target: { value: 'General' } } as any));
    expect(onItemsChange).toHaveBeenCalledWith([{ ...data.items[0], category: 'General' }, data.items[1]]);
    clickSelector('[aria-label="Move down"]');
    expect(onItemsChange).toHaveBeenLastCalledWith([...data.items].reverse());
    const drag = [...host.querySelectorAll('button')].find((button) => button.textContent === 'Drag')!;
    const setData = vi.fn(); act(() => Simulate.dragStart(drag, { dataTransfer: { setData } } as any));
    expect(setData).toHaveBeenCalledWith('application/x-benri-faq-item', '0');
  });
  it('moves later questions upwards', () => {
    const onItemsChange = vi.fn();
    act(() => root.render(<FaqCanvasControls data={data} target={{ type: 'item', index: 1, container: host }} onAction={vi.fn()} onItemsChange={onItemsChange} />));
    clickSelector('[aria-label="Move up"]');
    expect(onItemsChange).toHaveBeenCalledWith([...data.items].reverse());
  });
  it('routes category actions with their selected index', () => {
    const onAction = vi.fn();
    act(() => root.render(<FaqCanvasControls data={data} target={{ type: 'category', index: 1, container: host }} onAction={onAction} onItemsChange={vi.fn()} />));
    clickSelector('[aria-label="Move up"]'); expect(onAction).toHaveBeenLastCalledWith('up', 1);
    click('Show'); expect(onAction).toHaveBeenLastCalledWith('toggle-category', 1);
    click('Remove category'); expect(onAction).toHaveBeenLastCalledWith('remove-category', 1);
    act(() => root.render(<FaqCanvasControls data={data} target={{ type: 'category', index: 0, container: host }} onAction={onAction} onItemsChange={vi.fn()} />));
    clickSelector('[aria-label="Move down"]'); expect(onAction).toHaveBeenLastCalledWith('down', 0);
  });
  it('routes section actions without a question index', () => {
    const onAction = vi.fn();
    act(() => root.render(<FaqCanvasControls data={{ items: [] }} target={{ type: 'section', container: host }} onAction={onAction} onItemsChange={vi.fn()} />));
    for (const [label, action] of [['+ Add question', 'add'], ['+ Add eyebrow label', 'add-label'], ['+ Add description', 'add-description'], ['+ Add category', 'add-category']]) {
      click(label); expect(onAction).toHaveBeenLastCalledWith(action, undefined);
    }
  });
});

describe('Nested layout settings', () => {
  const block = { id: 'grid', type: 'block', plugin: 'content-grid', data: { columns: 2, retained: true }, children: [{ id: 'child', type: 'block', plugin: 'card', data: { title: 'Saved' } }] } as any;
  it.each(['grid', 'steps'])('routes %s changes and retains nested cards', (kind) => {
    const onChange = vi.fn(), onDelete = vi.fn(), onElementSelect = vi.fn(), onElementMove = vi.fn(), onElementDelete = vi.fn();
    const shared = { block, onChange, onDelete, onElementSelect, onElementMove, onElementDelete };
    act(() => root.render(kind === 'grid' ? <ContentGridSettingsEditor {...shared} gridPlugin={gridManifest as any} plugins={[cardManifest as any]} /> : <StepsSettingsEditor {...shared} plugin={stepsManifest as any} cardPlugin={cardManifest as any} />));
    act(() => lastForm().onChange({ columns: 3 }));
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ columns: 3, retained: true });
    if (kind === 'grid') { click('Toggle advanced'); expect(host.textContent).toContain('Advanced'); click('Remove whole grid'); }
    else click('Remove steps');
    expect(onDelete).toHaveBeenCalledOnce();
    click(kind === 'grid' ? 'Elements' : 'Cards');
    const nested = captures.nested[captures.nested.length - 1];
    expect(nested.children).toEqual(block.children);
    act(() => { nested.onSelect('child'); nested.onMove('child', 0); nested.onDelete('child'); });
    expect(onElementSelect).toHaveBeenCalledWith('child'); expect(onElementMove).toHaveBeenCalledWith('child', 0); expect(onElementDelete).toHaveBeenCalledWith('child');
    click('General'); expect(host.querySelector('[data-testid="form"]')).not.toBeNull();
  });
  it('routes slider nested selections, moves and deletion callbacks', () => {
    const onElementSelect = vi.fn(), onElementMove = vi.fn(), onElementDelete = vi.fn(), onTargetChange = vi.fn();
    act(() => root.render(<SliderSettingsEditor plugin={sliderManifest as any} data={{}} target={{ type: 'elements' }} onTargetChange={onTargetChange} onChange={vi.fn()} onDelete={vi.fn()} children={block.children} onElementSelect={onElementSelect} onElementMove={onElementMove} onElementDelete={onElementDelete} />));
    const nested = captures.nested[captures.nested.length - 1];
    act(() => { nested.onSelect('child'); nested.onMove('child', 1); nested.onDelete('child'); });
    expect(onElementSelect).toHaveBeenCalledWith('child'); expect(onElementMove).toHaveBeenCalledWith('child', 1); expect(onElementDelete).toHaveBeenCalledWith('child');
    click('General'); expect(onTargetChange).toHaveBeenCalledWith({ type: 'general' });
  });
  it('preserves slider data when editing advanced animation settings', () => {
    const onChange = vi.fn(), onDelete = vi.fn();
    act(() => root.render(<SliderSettingsEditor plugin={sliderManifest as any} data={{ retained: true }} target={{ type: 'general' }} onTargetChange={vi.fn()} onChange={onChange} onDelete={onDelete} />));
    click('Toggle advanced'); act(() => lastForm().onChange({ animation_css: '.slide {opacity:1}' }));
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ animation_css: '.slide {opacity:1}', retained: true });
    click('Delete Slider'); expect(onDelete).toHaveBeenCalledOnce();
  });
});
