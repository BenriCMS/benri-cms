import { PLUGIN_NAMES_PL, PLUGIN_DESCRIPTIONS_PL } from '../../locales/plugins';
import { useMemo, useState } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { Plugin } from '../../api/client';
import { TranslationKey, useI18n } from '../../i18n';
import './BlockPalette.css';

type ElementCategory = 'layout' | 'sections' | 'content' | 'blog' | 'advanced';
type PaletteTab = 'layout' | 'sections' | 'content';

const CATEGORY_LABELS: Record<ElementCategory, string> = {
  layout: 'Layout',
  sections: 'Sections',
  content: 'Content',
  blog: 'Blog',
  advanced: 'Advanced',
};

const CATEGORY_KEYS: Record<ElementCategory, TranslationKey> = {
  layout: 'palette.layout',
  sections: 'palette.sections',
  content: 'palette.content',
  blog: 'palette.blog',
  advanced: 'palette.advanced',
};

const PALETTE_TAB_LABELS: Record<PaletteTab, string> = {
  layout: 'Layout',
  sections: 'Sections',
  content: 'Content',
};

const PALETTE_TABS: PaletteTab[] = ['layout', 'sections', 'content'];

const PLUGIN_CATEGORIES: Record<string, ElementCategory> = {
  hero: 'sections',
  'cta-section': 'sections',
  'feature-grid': 'sections',
  steps: 'sections',
  'content-grid': 'layout',
  'text-block': 'content',
  'image-block': 'content',
  gallery: 'content',
  faq: 'content',
  tabs: 'content',
  'data-table': 'content',
  'video-embed': 'content',
  card: 'content',
  counter: 'content',
  button: 'content',
  separator: 'content',
  'blog-list': 'blog',
  'blog-post': 'blog',
  'raw-html': 'advanced',
};

const PLUGIN_DESCRIPTIONS: Record<string, string> = {
  hero: 'Large intro with headline and action',
  'cta-section': 'Focused callout with a button',
  'feature-grid': 'Short feature rows with icons',
  steps: 'Numbered cards connected into a sequence',
  'content-grid': 'A grid of cards or articles',
  'text-block': 'Rich text for copy and headings',
  'image-block': 'Image area with sizing controls',
  gallery: 'Responsive image gallery with lightbox',
  faq: 'Expandable questions with rich-text answers',
  tabs: 'Tabbed rich content with a mobile accordion',
  'data-table': 'Compare plan prices and features',
  'video-embed': 'Embedded video player',
  card: 'Single reusable card',
  counter: 'Numbers with short labels',
  button: 'Single link or action button',
  separator: 'Simple visual divider',
  'blog-list': 'List of recent blog posts',
  'blog-post': 'Single blog post view',
  'raw-html': 'Custom code for advanced use',
};

function groupPlugins(plugins: Plugin[]) {
  return plugins.reduce(
    (groups, plugin) => {
      const category = PLUGIN_CATEGORIES[plugin.id] ?? 'advanced';
      groups[category].push(plugin);
      return groups;
    },
    {
      layout: [],
      sections: [],
      content: [],
      blog: [],
      advanced: [],
    } as Record<ElementCategory, Plugin[]>
  );
}

interface BlockPaletteProps {
  plugins: Plugin[];
  isOpen: boolean;
  onToggle: () => void;
}

export default function BlockPalette({
  plugins,
  isOpen,
  onToggle,
}: BlockPaletteProps) {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<PaletteTab>('layout');
  const groupedPlugins = useMemo(() => groupPlugins(plugins), [plugins]);
  const activeCategories: ElementCategory[] =
    activeTab === 'content' ? ['content', 'blog', 'advanced'] : ['sections'];

  return (
    <div className="block-palette">
      <button
        type="button"
        className="block-palette-trigger"
        onClick={onToggle}
        aria-expanded={isOpen}
      >
        <span>{t('palette.add', 'Add element')}</span>
        <span aria-hidden="true">{isOpen ? '−' : '+'}</span>
      </button>

      {isOpen && (
        <div className="block-palette-content">
          <div
            className="block-palette-tabs"
            role="tablist"
            aria-label={t('palette.types', 'Element types')}
          >
            {PALETTE_TABS.map((tab) => (
              <button
                key={tab}
                id={`block-palette-tab-${tab}`}
                type="button"
                role="tab"
                aria-selected={activeTab === tab}
                aria-controls={`block-palette-panel-${tab}`}
                className={
                  activeTab === tab ? 'block-palette-tab--active' : undefined
                }
                onClick={() => setActiveTab(tab)}
              >
                {t(CATEGORY_KEYS[tab], PALETTE_TAB_LABELS[tab])}
              </button>
            ))}
          </div>

          <div
            id={`block-palette-panel-${activeTab}`}
            role="tabpanel"
            aria-labelledby={`block-palette-tab-${activeTab}`}
            className="block-palette-panel"
          >
            {activeTab === 'layout' && (
              <div className="block-palette-section">
                <div className="block-palette-grid">
                  <DraggableLayoutItem
                    direction="row"
                    name={t('palette.row', 'Row')}
                    description={t(
                      'palette.rowHint',
                      'Arrange elements side by side'
                    )}
                  />
                  <DraggableLayoutItem
                    direction="column"
                    name={t('palette.column', 'Column')}
                    description={t(
                      'palette.columnHint',
                      'Stack elements from top to bottom'
                    )}
                  />
                  {groupedPlugins.layout.map((plugin) => (
                    <DraggableBlockItem key={plugin.id} plugin={plugin} />
                  ))}
                </div>
              </div>
            )}

            {activeTab !== 'layout' &&
              activeCategories.map((category) => {
                const categoryPlugins = groupedPlugins[category];
                if (categoryPlugins.length === 0) return null;
                return (
                  <div key={category} className="block-palette-section">
                    <div className="block-palette-section-header">
                      {t(CATEGORY_KEYS[category], CATEGORY_LABELS[category])}
                    </div>
                    <div className="block-palette-grid">
                      {categoryPlugins.map((plugin) => (
                        <DraggableBlockItem key={plugin.id} plugin={plugin} />
                      ))}
                    </div>
                  </div>
                );
              })}

            {activeTab !== 'layout' &&
              activeCategories.every(
                (category) => groupedPlugins[category].length === 0
              ) && (
                <div className="block-palette-empty">
                  {t(
                    'palette.empty',
                    `No ${PALETTE_TAB_LABELS[activeTab].toLowerCase()} elements available`
                  )}
                </div>
              )}
          </div>
        </div>
      )}
    </div>
  );
}

interface DraggableLayoutItemProps {
  direction: 'row' | 'column';
  name: string;
  description: string;
}

function DraggableLayoutItem({
  direction,
  name,
  description,
}: DraggableLayoutItemProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: `palette-${direction}`,
      data: {
        container: true,
        'container-direction': direction,
      },
    });

  const style = transform
    ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
      }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`block-palette-item block-palette-item-container ${isDragging ? 'block-palette-item--dragging' : ''}`}
      {...listeners}
      {...attributes}
    >
      <ElementPreview pluginId={direction} />
      <div className="block-palette-item-copy">
        <div className="block-palette-item-name">{name}</div>
        <div className="block-palette-item-description">{description}</div>
      </div>
    </div>
  );
}

interface DraggableBlockItemProps {
  plugin: Plugin;
}

function DraggableBlockItem({ plugin }: DraggableBlockItemProps) {
  const { language } = useI18n();
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: `palette-${plugin.id}`,
      data: {
        'plugin-id': plugin.id,
      },
    });

  const style = transform
    ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
      }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`block-palette-item ${isDragging ? 'block-palette-item--dragging' : ''}`}
      {...listeners}
      {...attributes}
    >
      <ElementPreview pluginId={plugin.id} />
      <div className="block-palette-item-copy">
        <div className="block-palette-item-name">
          {language === 'pl'
            ? (PLUGIN_NAMES_PL[plugin.id] ?? plugin.name)
            : plugin.name}
        </div>
        <div className="block-palette-item-description">
          {language === 'pl'
            ? (PLUGIN_DESCRIPTIONS_PL[plugin.id] ??
              PLUGIN_DESCRIPTIONS[plugin.id] ??
              'Element strony')
            : (PLUGIN_DESCRIPTIONS[plugin.id] ?? 'Page element')}
        </div>
      </div>
    </div>
  );
}

function ElementPreview({ pluginId }: { pluginId: string }) {
  return (
    <div className={`element-preview element-preview--${pluginId}`}>
      {renderPreview(pluginId)}
    </div>
  );
}

function renderPreview(pluginId: string) {
  switch (pluginId) {
    case 'hero':
      return (
        <>
          <span className="preview-line preview-line--wide" />
          <span className="preview-line" />
          <span className="preview-pill" />
        </>
      );
    case 'cta-section':
      return (
        <>
          <span className="preview-line preview-line--wide" />
          <span className="preview-pill" />
        </>
      );
    case 'feature-grid':
      return (
        <div className="preview-grid preview-grid--features">
          <span />
          <span />
          <span />
        </div>
      );
    case 'content-grid':
      return (
        <div className="preview-grid">
          <span />
          <span />
          <span />
          <span />
        </div>
      );
    case 'text-block':
      return (
        <>
          <span className="preview-line preview-line--wide" />
          <span className="preview-line" />
          <span className="preview-line preview-line--short" />
        </>
      );
    case 'image-block':
      return <span className="preview-image" />;
    case 'gallery':
      return (
        <div className="preview-grid">
          <span className="preview-image" />
          <span className="preview-image" />
          <span className="preview-image" />
          <span className="preview-image" />
        </div>
      );
    case 'faq':
      return (
        <div className="preview-accordion">
          <span>
            <i />
            <b>+</b>
          </span>
          <span>
            <i />
            <b>+</b>
          </span>
          <span>
            <i />
            <b>+</b>
          </span>
        </div>
      );
    case 'tabs':
      return (
        <div className="preview-tabs">
          <span />
          <span />
          <span />
          <i />
        </div>
      );
    case 'data-table':
      return (
        <div className="preview-data-table" aria-hidden="true">
          <span className="preview-data-table__feature" />
          <span />
          <span />
          <span />
          <span className="preview-data-table__feature" />
          <span />
          <span />
          <span />
          <span className="preview-data-table__feature" />
          <span />
          <span />
          <span />
        </div>
      );
    case 'video-embed':
      return (
        <span className="preview-image">
          <span className="preview-play" />
        </span>
      );
    case 'card':
      return (
        <span className="preview-card">
          <span className="preview-line" />
          <span className="preview-line preview-line--short" />
        </span>
      );
    case 'counter':
      return (
        <div className="preview-counter">
          <span>
            <strong>118k+</strong>
            <em />
          </span>
          <span>
            <strong>46k+</strong>
            <em />
          </span>
        </div>
      );
    case 'button':
      return (
        <div className="preview-button">
          <span />
        </div>
      );
    case 'separator':
      return <span className="preview-separator" />;
    case 'blog-list':
      return (
        <>
          <span className="preview-post" />
          <span className="preview-post" />
        </>
      );
    case 'blog-post':
      return (
        <>
          <span className="preview-line preview-line--wide" />
          <span className="preview-image preview-image--small" />
          <span className="preview-line preview-line--short" />
        </>
      );
    case 'raw-html':
      return <span className="preview-code">{'< />'}</span>;
    case 'row':
      return (
        <div className="preview-layout preview-layout--row">
          <span />
          <span />
        </div>
      );
    case 'column':
      return (
        <div className="preview-layout preview-layout--column">
          <span />
          <span />
        </div>
      );
    default:
      return <span className="preview-card" />;
  }
}
