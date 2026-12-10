import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import NavbarMenuItemEditor, { changeNavigationLinkType, navigationLinkType } from './NavbarMenuItemEditor';

const locale = vi.hoisted(() => ({ language: 'en' }));
const controls = vi.hoisted(() => ({ form: null as any, select: null as any, input: null as any }));
vi.mock('../../ui/primitives', () => ({
  Input: (props: any) => { controls.input = props; return <input {...props} />; },
  NativeSelect: (props: any) => { controls.select = props; return <select {...props} />; },
}));
vi.mock('../../../i18n', async () => {
  const { default: polish } = await import('../../../locales/pl-editor');
  return { useI18n: () => ({ text: (message: string) => locale.language === 'pl' ? polish[message] || message : message }) };
});
vi.mock('../../form/DynamicForm', () => ({ default: (props: any) => { controls.form = props; return <div data-remaining-fields={Object.keys(props.schema.properties).join(',')} />; } }));

function render(item: Record<string, any>) {
  return renderToStaticMarkup(<NavbarMenuItemEditor item={item} pagePath="/about"
    sectionTargets={[{ id: 'features', label: 'Features', url: '/about#features' }]}
    schema={{ properties: { label: { type: 'string' }, url: { type: 'string' }, target: { type: 'string' }, link_type: { type: 'string' }, icon: { type: 'string' } } }}
    uiConfig={{ order: ['label', 'url', 'target', 'icon', 'link_type'] }} onChange={() => {}} />);
}

describe('navigation destination choice', () => {
  it('recognizes existing section links while keeping other URLs as URLs', () => {
    expect(navigationLinkType({ url: '#features' }, '/about')).toBe('section');
    expect(navigationLinkType({ url: '/about#features' }, '/about')).toBe('section');
    for (const url of ['/contact', 'https://other.example/#features', '/other#features', '']) {
      expect(navigationLinkType({ url }, '/about')).toBe('url');
    }
    expect(navigationLinkType({ link_type: 'url', url: '#features' }, '/about')).toBe('url');
  });

  it('clears incompatible destinations on a mode switch and retains authored menu content', () => {
    const item = { label: 'Contact', url: 'https://example.com', target: '_blank', icon: 'mail', submenu: [{ label: 'Team', url: '/team' }] };
    const section = changeNavigationLinkType(item, 'section');
    expect(section).toEqual({ ...item, link_type: 'section', url: '', target: '_self' });
    expect(changeNavigationLinkType({ ...section, url: '/about#features' }, 'url')).toEqual({ ...item, link_type: 'url', url: '', target: '_self' });
    expect(item.url).toBe('https://example.com');
  });

  it('shows section selection alone and removes duplicate URL fields from the generic form', () => {
    locale.language = 'en';
    const html = render({ url: '#features' });
    expect(html).toContain('aria-label="Scroll to section" aria-pressed="true"');
    expect(html).not.toContain('type="radio"');
    expect(html).toContain('Open URL');
    expect(html).toContain('Section to scroll to');
    expect(html).toContain('value="/about#features" selected');
    expect(html).not.toContain('URL to open');
    expect(html).not.toContain('New tab');
    expect(html).toContain('data-remaining-fields="label,icon"');
  });

  it('shows URL and tab controls alone, and retains existing unlisted section links', () => {
    locale.language = 'en';
    const html = render({ url: '/contact', target: '_blank' });
    expect(html).toContain('URL to open');
    expect(html).toContain('aria-label="New tab" aria-pressed="true"');
    expect(html).toContain('visual-select-option--selected');
    expect(html).not.toContain('Section to scroll to');
    expect(render({ url: '#authored-anchor' })).toContain('Current section (not listed): #authored-anchor');
  });

  it('retains a changed section and URL when the generic form next edits a label', () => {
    locale.language = 'en';
    const schema = { properties: { label: { type: 'string' }, url: { type: 'string' }, target: { type: 'string' }, link_type: { type: 'string' } } };
    for (const mode of ['section', 'url']) {
      let item = { label: 'First', url: mode === 'section' ? '#old' : '/old', link_type: mode, target: '_self' };
      const renderCurrent = () => renderToStaticMarkup(<NavbarMenuItemEditor item={item} pagePath="/about"
        sectionTargets={[{ id: 'features', label: 'Features', url: '/about#features' }]}
        schema={schema} uiConfig={{}} onChange={(next) => { item = next as typeof item; }} />);
      renderCurrent();
      const staleFormData = controls.form.data;
      const destination = mode === 'section' ? '/about#features' : '/new';
      const control = mode === 'section' ? controls.select : controls.input;
      control.onChange({ target: { value: destination } });
      renderCurrent();
      controls.form.onChange({ ...staleFormData, label: 'Second' }, { label: 'Second' });
      expect(item).toMatchObject({ label: 'Second', url: destination, link_type: mode, target: '_self' });
    }
  });

  it('provides the same explicit choice in Polish', () => {
    locale.language = 'pl';
    expect(render({ link_type: 'section', url: '' })).toContain('Przewiń do sekcji');
    expect(render({ link_type: 'url', url: '' })).toContain('Docelowy adres URL');
  });
});
