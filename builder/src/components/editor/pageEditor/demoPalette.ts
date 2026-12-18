import type { PageLayout, Plugin, ThemeColors } from '../../../api/client';

type ObjectValue = Record<string, any>;
const colorKey = (key: string) => key === 'color' || key === 'announcement_background' || /_color$|Color$|-color$/.test(key);
const gradient = (value: string) => value.toLowerCase().includes('-gradient(');
const image = (value: string) => /url\(|image-set\(/i.test(value);
const htmlFields = new Set(['content', 'answer', 'description', 'text', 'title', 'subtitle', 'heading', 'body', 'text_above', 'text_below']);
const fallback: Record<string, string> = { primary: '#0a74da', secondary: '#ff5722', accent: '#6366f1', background: '#ffffff', surface: '#f8fafc', border: '#e2e8f0', text_muted: '#64748b', text: '#1e293b' };

// Browser-only counterpart of core/src/site_palette.rs. Match its semantic
// roles rather than replacing every occurrence of an old hex value in content.
function role(key: string, path: string, plugin: string, object: ObjectValue): string {
  const name = key.toLowerCase();
  const context = `${path}_${name}`;
  const button = plugin === 'button' || context.includes('button') || context.includes('cta') || (key === 'color' && plugin === 'cta-section');
  const styleKey = name.startsWith('secondary_cta') ? 'secondary_cta_style' : name.startsWith('cta_') ? 'cta_style' : name.startsWith('primary_button') ? 'primary_button_style' : name.startsWith('secondary_button') ? 'secondary_button_style' : 'variant';
  const outline = ['outline', 'ghost', 'text', 'link'].includes(object[styleKey] ?? object.style);
  if (name.includes('border') || context.includes('divider') || name.includes('shadow')) return 'border';
  if (name.includes('overlay')) return 'text';
  if (name.includes('background') || ['bg_color', 'secondary_color', 'cta_color', 'secondary_cta_color'].includes(name)) {
    if (button) return outline ? 'background' : context.includes('secondary') ? 'secondary' : 'primary';
    if (context.includes('card') || plugin === 'card' || name === 'secondary_color') return 'surface';
    return context.includes('icon') || context.includes('badge') ? 'accent' : 'background';
  }
  if (button && (name.includes('text') || key === 'color')) {
    if (key === 'color' && plugin === 'cta-section') return outline ? 'background' : 'primary';
    return outline ? 'primary' : 'background';
  }
  if (['primary', 'active', 'hover', 'link'].some(part => name.includes(part))) return 'primary';
  if (name.includes('secondary')) return 'secondary';
  if (name.includes('icon') || name.includes('accent')) return 'accent';
  if (['muted', 'description', 'subtitle', 'caption'].some(part => name.includes(part))) return 'text_muted';
  return 'text';
}

/** Clone a render request before applying a demo palette. Never mutate the
 * editor's authored state or send the transformed copy to persistence APIs. */
export function applyDemoPalette<T extends { layout: PageLayout; site_elements?: ObjectValue }>(
  request: T, colors: Partial<ThemeColors>, plugins: Plugin[], baseline?: T
): T {
  const output: T = structuredClone(request);
  const color = (name: string): string => colors[name as keyof ThemeColors] || fallback[name] || fallback.text;
  const paletteGradient = () => `linear-gradient(135deg, ${color('primary')} 0%, ${color('secondary')} 100%)`;
  const richText = (html: string) => {
    const document = new DOMParser().parseFromString(html, 'text/html');
    let changed = false;
    document.body.querySelectorAll('[style], [color]').forEach(element => {
      if (element.hasAttribute('style')) {
        const source = element.getAttribute('style')!;
        const next = source.split(';').map(declaration => {
          const colon = declaration.indexOf(':');
          if (colon < 0) return declaration;
          const property = declaration.slice(0, colon);
          const value = declaration.slice(colon + 1);
          const name = property.trim().toLowerCase();
          const target = ['color', '-webkit-text-fill-color'].includes(name) ? 'text' : ['background', 'background-color'].includes(name) && !image(value) ? 'background' : name === 'border-color' ? 'border' : undefined;
          return target ? `${property}: ${color(target)}` : declaration;
        }).join(';');
        if (next !== source) { element.setAttribute('style', next); changed = true; }
      }
      if (element.hasAttribute('color')) { element.setAttribute('color', color('text')); changed = true; }
    });
    return changed ? document.body.innerHTML : html;
  };
  const object = (data: any, plugin: string, path = '', schema?: ObjectValue) => {
    if (Array.isArray(data)) { data.forEach(item => object(item, plugin, path, schema?.items)); return; }
    if (!data || typeof data !== 'object') return;
    for (const [key, field] of Object.entries(schema?.properties ?? {}) as [string, ObjectValue][]) {
      if ((colorKey(key) || (key.endsWith('_gradient') && data.background_type === 'gradient')) && !(key in data) && typeof field.default === 'string' && field.default) data[key] = field.default;
    }
    for (const key of Object.keys(data)) {
      const value = data[key];
      if (colorKey(key) && !schema?.properties?.[key]?.enum && typeof value === 'string' && value && !(plugin === 'container' && key.toLowerCase().includes('background') && (gradient(value) || image(value)))) data[key] = color(role(key, path, plugin, data));
    }
    for (const [key, value] of Object.entries(data)) {
      if (/_gradient$|Gradient$/.test(key) && typeof value === 'string' && value) data[key] = paletteGradient();
      else if (typeof value === 'string' && value.includes('<') && htmlFields.has(key)) data[key] = richText(value);
      else if (value && typeof value === 'object') object(value, plugin, `${path}_${key}`, schema?.properties?.[key]);
    }
  };
  const component = (data: any, plugin: string) => {
    if (plugin !== 'raw-html') object(data, plugin, '', plugins.find(item => item.id === plugin)?.schema);
  };
  const walk = (node: any) => {
    if (!node || typeof node !== 'object') return;
    if (node.plugin && node.data) component(node.data, node.plugin);
    for (const key of ['flex', 'flexProps', 'style']) {
      const props = node[key];
      if (!props || typeof props !== 'object') continue;
      object(props, 'container');
      for (const [name, value] of Object.entries(props)) {
        if (typeof value !== 'string' || !value) continue;
        if (['background', 'background-color', 'backgroundColor', 'background-image', 'backgroundImage'].includes(name) && !image(value)) {
          if (gradient(value)) props[name] = paletteGradient();
          else if (!['background-image', 'backgroundImage'].includes(name)) props[name] = color('background');
        } else if (['border', 'border-top', 'border-right', 'border-bottom', 'border-left'].includes(name)) {
          const tokens = value.trim().split(/\s+/).slice(0, 2);
          if (tokens.length === 2) props[name] = `${tokens.join(' ')} ${color('border')}`;
        }
      }
    }
    node.children?.forEach(walk);
  };
  const elements = (value: any) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return;
    for (const [key, data] of Object.entries(value)) {
      if (['navigation', 'navbar', 'nav-bar'].includes(key)) component(data, 'nav-bar');
      else if (key === 'footer') component(data, 'footer');
      else elements(data);
    }
  };
  walk(output.layout.root);
  elements((output.layout as PageLayout & { site_elements?: ObjectValue }).site_elements);
  elements(output.layout.localization);
  elements(output.site_elements);
  // Once a palette has been applied, subsequent authored color overrides win.
  // Match layout nodes by stable IDs so moving a section is not an override.
  const preserveOverrides = (rendered: any, current: any, previous: any): any => {
    if (Array.isArray(current) && Array.isArray(rendered)) return current.map((item, index) => {
      const old = item && typeof item === 'object' && item.id
        ? previous?.find?.((candidate: any) => candidate?.id === item.id)
        : previous?.[index];
      return preserveOverrides(rendered[index], item, old);
    });
    if (current && typeof current === 'object' && rendered && typeof rendered === 'object') {
      for (const key of Object.keys(current)) rendered[key] = preserveOverrides(rendered[key], current[key], previous?.[key]);
      return rendered;
    }
    return current !== previous ? current : rendered;
  };
  return baseline ? preserveOverrides(output, request, baseline) : output;
}
