import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { translateText, getPluginLabel } from './i18n';
import EditorElementRow from './components/editor/pageEditor/EditorElementRow';
import ContainerEditor from './components/editor/ContainerEditor';
import DynamicForm from './components/form/DynamicForm';
import LayersPanel from './components/editor/LayersPanel';
import type { AdminLanguage } from './contexts/AdminPreferencesContext';

const state = vi.hoisted(() => ({ language: 'pl' as AdminLanguage }));
vi.mock('./contexts/AdminPreferencesContext', () => ({
  useAdminPreferences: () => ({ preferences: { language: state.language } }),
}));

vi.mock('./components/form/RichTextEditor', () => ({ default: () => null }));
vi.mock('./contexts/ThemeContext', () => ({
  useTheme: () => ({ themeColors: {} }),
}));

function renderLayers() {
  return renderToStaticMarkup(
    <LayersPanel
      root={{
        id: 'root',
        type: 'container',
        flex: {
          display: 'flex',
          flexDirection: 'column',
          flexWrap: 'nowrap',
          justifyContent: 'flex-start',
          alignItems: 'stretch',
        },
        children: [
          {
            id: 'row',
            type: 'container',
            flex: {
              display: 'flex',
              flexDirection: 'row',
              flexWrap: 'nowrap',
              justifyContent: 'flex-start',
              alignItems: 'stretch',
            },
            children: [],
          },
          { id: 'card', type: 'block', plugin: 'card', data: {} },
        ],
      }}
      plugins={[{ id: 'card', name: 'Card' } as any]}
      selectedNodeId={null}
      selectedPagePart={null}
      hoveredNodeId={null}
      onNodeSelect={() => {}}
      onPagePartSelect={() => {}}
      onNodeHover={() => {}}
      onNodeMove={() => {}}
    />
  );
}

describe('administration localization', () => {
  it('translates the entire connection error and retry action consistently', () => {
    const message = 'The CMS core could not be reached. Start or restart the core server, then try again.';
    expect(translateText('Unable to connect', 'pl')).toBe('Nie można nawiązać połączenia');
    expect(translateText(message, 'pl')).toBe('Nie można połączyć się z serwerem CMS. Uruchom go lub uruchom ponownie, a następnie spróbuj jeszcze raz.');
    expect(translateText('Try again', 'pl')).toBe('Spróbuj ponownie');
    expect(translateText(message, 'en')).toBe(message);
  });

  beforeEach(() => {
    state.language = 'pl';
  });

  it('renders Polish page layers including plugin and container labels', () => {
    const html = renderLayers();
    for (const label of [
      'Warstwy strony',
      'Elementy strony',
      'Ustawienia strony',
      'Nawigacja',
      'Stopka',
      'Układ strony',
      'Wiersz',
      'Karta',
      'Zwiń wszystko',
    ]) {
      expect(html).toContain(label);
    }
    expect(html).not.toContain('Page layers');
    expect(html).not.toContain('>Card<');
    expect(html).not.toContain('>container<');
  });

  it('renders English when the preference changes', () => {
    renderLayers();
    state.language = 'en';
    const html = renderLayers();
    expect(html).toContain('Page layers');
    expect(html).toContain('Page settings');
    expect(html).toContain('>Card<');
    expect(html).not.toContain('Ustawienia strony');
  });

  it('translates interface labels without translating saved text previews', () => {
    const html = renderToStaticMarkup(
      <EditorElementRow
        label="Card"
        textContent="Page layers"
        onEdit={() => {}}
      />
    );
    expect(html).toContain('Karta');
    expect(html).toContain('Page layers');
    expect(html).not.toContain('Warstwy strony');
  });

  it('keeps row layout behavior with Polish labels', () => {
    const html = renderToStaticMarkup(
      <ContainerEditor
        container={{
          id: 'row',
          type: 'container',
          children: [],
          flex: {
            display: 'flex',
            flexDirection: 'row',
            flexWrap: 'nowrap',
            justifyContent: 'flex-start',
            alignItems: 'stretch',
          },
        }}
        onUpdate={() => {}}
        onDelete={() => {}}
      />
    );
    expect(html).toContain('Wiersz');
    expect(html).not.toContain('Content orientation');
    expect(html).not.toContain('Orientacja treści');
  });

  it('translates schema labels and choices while retaining content and enum values', () => {
    const render = () =>
      renderToStaticMarkup(
        <DynamicForm
          schema={{
            type: 'object',
            properties: {
              title: {
                type: 'string',
                description: 'Text content shown on the page',
              },
              status: { type: 'string', enum: ['draft', 'published'] },
            },
          }}
          uiConfig={{
            fields: { title: { label: 'Title' }, status: { label: 'Status' } },
          }}
          data={{ title: 'Page layers', status: 'draft' }}
          onChange={() => {}}
        />
      );
    const polish = render();
    expect(polish).toContain('Tytuł');
    expect(polish).toContain('Szkic');
    expect(polish).toContain('visual-select-option--selected" title="Szkic"');
    expect(polish).toContain('value="Page layers"');
    expect(polish).toContain('Treść tekstu na stronie');
    state.language = 'en';
    const english = render();
    expect(english).toContain('Title');
    expect(english).toContain('Draft');
    expect(english).toContain('value="Page layers"');
  });

  it('translates schema help and preserves code placeholders', () => {
    expect(translateText('Number of columns in the grid', 'pl')).toBe(
      'Liczba kolumn siatki'
    );
    expect(
      translateText('Copyright text (use {year} for current year)', 'pl')
    ).toContain('{year}');
    expect(translateText('constructor', 'pl')).toBe('constructor');
    expect(getPluginLabel('constructor', 'Third-party plugin', 'pl')).toBe(
      'Third-party plugin'
    );
  });

  it('preserves unknown plugin names and interpolated user content', () => {
    expect(getPluginLabel('custom', 'My plugin', 'pl')).toBe('My plugin');
    expect(translateText('Unknown schema label', 'pl')).toBe(
      'Unknown schema label'
    );
    expect(translateText('Page layers', 'en')).toBe('Page layers');
    expect(
      translateText('{name}: {count}', 'pl', { name: 'Page layers', count: 2 })
    ).toBe('Page layers: 2');
    expect(translateText('{name}', 'pl', { name: '$& <script>' })).toBe(
      '$& <script>'
    );
    expect(translateText('{missing}', 'pl')).toBe('{missing}');
  });
});
