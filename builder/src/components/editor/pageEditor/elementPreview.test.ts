import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import EditorElementRow from './EditorElementRow';
import {
  formatElementTextPreview,
  getVisualBlockText,
} from './elementPreview';

const locale = vi.hoisted(() => ({ language: 'en' }));
vi.mock('../../../contexts/AdminPreferencesContext', () => ({
  useAdminPreferences: () => ({ preferences: { language: locale.language } }),
}));

describe('visual plugin element text previews', () => {
  beforeEach(() => { locale.language = 'en'; });

  it('localizes interface labels without translating saved content previews', () => {
    locale.language = 'pl';
    const markup = renderToStaticMarkup(createElement(EditorElementRow, {
      label: 'Description', textContent: 'Page layers', onEdit: () => undefined,
    }));
    expect(markup).toContain('<span>Opis</span>');
    expect(markup).toContain('<em>Page layers</em>');
    expect(markup).toContain('aria-label="Edytuj: Opis (Page layers)"');
  });
  it('keeps short text and normalizes rich-text markup and whitespace', () => {
    expect(formatElementTextPreview('  <p>na&nbsp; Instagramie</p>  ')).toBe(
      'na Instagramie'
    );
  });

  it('shows the first 30 characters followed by an ellipsis', () => {
    expect(formatElementTextPreview('123456789012345678901234567890more')).toBe(
      '123456789012345678901234567890…'
    );
  });

  it('does not add an ellipsis to exactly 30 characters', () => {
    expect(formatElementTextPreview('123456789012345678901234567890')).toBe(
      '123456789012345678901234567890'
    );
  });

  it('omits empty and non-text values', () => {
    expect(formatElementTextPreview('  <p> </p>  ')).toBeUndefined();
    expect(formatElementTextPreview(null)).toBeUndefined();
  });

  it('does not split a unicode character when truncating', () => {
    const family = '👩‍👩‍👧‍👦';
    expect(formatElementTextPreview(`${'a'.repeat(29)}${family}more`)).toBe(
      `${'a'.repeat(29)}${family}…`
    );
  });

  it('finds representative text for nested visual plugins', () => {
    expect(getVisualBlockText('text-block', { content: '<p>Hello world</p>' })).toBe(
      '<p>Hello world</p>'
    );
    expect(
      getVisualBlockText('card', { texts: [{ text: 'Card description' }] })
    ).toBe('Card description');
    expect(
      getVisualBlockText('counter', {
        items: [{ number: '118k+', description: 'na Instagramie' }],
      })
    ).toBe('118k+ - na Instagramie');
    expect(
      getVisualBlockText('faq', {
        items: [{ question: 'How does this work?', answer: '<p>Clearly.</p>' }],
      })
    ).toBe('How does this work?');
    expect(
      getVisualBlockText('tabs', {
        items: [{ label: 'Overview', content: '<p>Introductory content.</p>' }],
      })
    ).toBe('Overview');
    expect(
      getVisualBlockText('data-table', {
        title: 'Plan comparison',
        plans: [{ name: 'Starter' }],
      })
    ).toBe('Plan comparison');
  });

  it('renders the truncated content separately in italics', () => {
    const markup = renderToStaticMarkup(
      createElement(EditorElementRow, {
        label: 'Description',
        textContent: '123456789012345678901234567890more',
        onEdit: () => undefined,
      })
    );

    expect(markup).toContain(
      '<span class="editor-element-row-preview"> (<em>123456789012345678901234567890…</em>)</span>'
    );
    expect(markup).toContain(
      'aria-label="Edit Description (123456789012345678901234567890…)"'
    );
  });
});
