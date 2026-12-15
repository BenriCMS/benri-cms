import { localizeSampleData } from '../utils/sampleContent';
import type { AdminLanguage } from '../contexts/AdminPreferencesContext';
import { useI18n } from '../i18n';
import { useMemo, useState } from 'react';
import type { CSSProperties, FocusEvent, MouseEvent, ReactNode } from 'react';
import {
  DndContext,
  DragEndEvent,
  useDraggable,
  useDroppable,
} from '@dnd-kit/core';
import { CollectionItem } from '../api/client';
import MediaPicker from './form/MediaPicker';
import './content/BlogPostEditor.css';
import {
  PiSparkle,
  PiCalendarDotsLight,
  PiGearSixLight,
  PiTextAaFill,
  PiTextAUnderlineBold,
  PiTextItalic,
  PiTextStrikethrough,
  PiTextUnderline,
  PiTextBBold,
} from 'react-icons/pi';

export type BlogContentBlock =
  | {
      id: string;
      type: 'paragraph';
      text: string;
      align?: TextAlign;
      style?: TextStyle;
    }
  | {
      id: string;
      type: 'heading';
      text: string;
      level: 2 | 3 | 4;
      align?: TextAlign;
      style?: TextStyle;
    }
  | {
      id: string;
      type: 'list';
      style: 'bullet' | 'numbered' | 'check';
      items: string[];
      textStyle?: TextStyle;
    }
  | {
      id: string;
      type: 'quote';
      text: string;
      citation?: string;
      variant?: 'quote' | 'pull';
      style?: TextStyle;
    }
  | { id: string; type: 'code'; code: string; language?: string }
  | { id: string; type: 'image'; url: string; alt?: string; caption?: string }
  | { id: string; type: 'gallery'; images: { url: string; alt?: string }[] }
  | {
      id: string;
      type: 'embed';
      provider: EmbedProvider;
      url: string;
      caption?: string;
    }
  | {
      id: string;
      type: 'media_text';
      imageUrl: string;
      heading?: string;
      text: string;
      imageSide?: 'left' | 'right';
    }
  | { id: string; type: 'button'; text: string; url: string; align?: TextAlign }
  | { id: string; type: 'divider' }
  | { id: string; type: 'spacer'; height: number }
  | {
      id: string;
      type: 'columns';
      columns: { heading?: string; text: string }[];
    }
  | { id: string; type: 'toc'; title?: string }
  | {
      id: string;
      type: 'author_bio';
      name?: string;
      bio?: string;
      imageUrl?: string;
    }
  | { id: string; type: 'related_posts'; title?: string }
  | {
      id: string;
      type: 'cta';
      heading: string;
      text: string;
      buttonText?: string;
      buttonUrl?: string;
    }
  | { id: string; type: 'rich_text'; html: string };

type TextAlign = 'left' | 'center' | 'right';

interface TextStyle {
  strikethrough?: boolean;
  fontSize?: number;
  color?: string;
  backgroundColor?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}
type SidebarTab = 'blocks' | 'templates' | 'media';
type EmbedProvider = 'auto' | 'youtube';

interface BlogPostEditorProps {
  item: CollectionItem | null;
  data: Record<string, any>;
  isCreating: boolean;
  error?: string | null;
  validationErrors?: Record<string, string>;
  onChange: (data: Record<string, any>) => void;
  onSave: (dataOverride?: Record<string, any>) => void;
  onCancel: () => void;
  onBack: () => void;
}

interface BlockDefinition {
  type: BlogContentBlock['type'];
  label: string;
  description: string;
  group: 'Text' | 'Media' | 'Design' | 'Blog';
  icon: string;
  create: (language?: AdminLanguage) => BlogContentBlock;
}

interface TemplateDefinition {
  label: string;
  description: string;
  blocks: () => BlogContentBlock[];
}

type BlogDragData =
  | { kind: 'blog-block'; blockType: BlogContentBlock['type'] }
  | { kind: 'blog-template'; templateLabel: string };

type BlogDropData = { kind: 'blog-drop-zone'; index: number };

const EMBED_LABELS: Record<EmbedProvider, string> = {
  auto: 'Auto-detect',
  youtube: 'YouTube',
};

export default function BlogPostEditor({
  data,
  error,
  validationErrors = {},
  onChange,
  onSave,
  onCancel,
  onBack,
}: BlogPostEditorProps) {
  const { text, language } = useI18n();
  const [activeTab, setActiveTab] = useState<SidebarTab>('blocks');
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [mediaUrl, setMediaUrl] = useState('');
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);

  const blocks = useMemo(() => getPostBlocks(data), [data]);
  const selectedBlock =
    blocks.find((block) => block.id === selectedBlockId) || blocks[0] || null;

  const updateData = (updates: Record<string, any>) => {
    onChange({ ...data, ...updates });
  };

  const saveWithStatus = (status: 'draft' | 'published') => {
    const nextData = { ...data, status };
    onChange(nextData);
    onSave(nextData);
  };

  const setBlocks = (nextBlocks: BlogContentBlock[]) => {
    onChange({
      ...data,
      content_blocks: nextBlocks,
      content: renderBlogBlocksToHtml(nextBlocks, data),
    });
  };

  const addBlocks = (nextBlocks: BlogContentBlock[]) => {
    const updated = [...blocks, ...nextBlocks];
    setBlocks(updated);
    setSelectedBlockId(nextBlocks[0]?.id || null);
  };

  const insertBlocks = (index: number, nextBlocks: BlogContentBlock[]) => {
    const safeIndex = Math.max(0, Math.min(index, blocks.length));
    const updated = [
      ...blocks.slice(0, safeIndex),
      ...nextBlocks,
      ...blocks.slice(safeIndex),
    ];
    setBlocks(updated);
    setSelectedBlockId(nextBlocks[0]?.id || null);
  };

  const createBlocksFromDragData = (
    dragData?: BlogDragData
  ): BlogContentBlock[] => {
    if (!dragData) return [];

    if (dragData.kind === 'blog-block') {
      const definition = BLOCK_DEFINITIONS.find(
        (block) => block.type === dragData.blockType
      );
      return definition ? [definition.create(language)] : [];
    }

    const template = TEMPLATES.find(
      (item) => item.label === dragData.templateLabel
    );
    return template ? localizeSampleData(template.blocks(), language) : [];
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const dragData = event.active.data.current as BlogDragData | undefined;
    const dropData = event.over?.data.current as BlogDropData | undefined;

    if (dropData?.kind !== 'blog-drop-zone') return;

    const nextBlocks = createBlocksFromDragData(dragData);
    if (nextBlocks.length === 0) return;

    insertBlocks(dropData.index, nextBlocks);
  };

  const updateBlock = (blockId: string, updates: Partial<BlogContentBlock>) => {
    setBlocks(
      blocks.map((block) =>
        block.id === blockId
          ? ({ ...block, ...updates } as BlogContentBlock)
          : block
      )
    );
  };

  const removeBlock = (blockId: string) => {
    const nextBlocks = blocks.filter((block) => block.id !== blockId);
    setBlocks(nextBlocks);
    setSelectedBlockId(nextBlocks[0]?.id || null);
  };

  const moveBlock = (blockId: string, direction: -1 | 1) => {
    const index = blocks.findIndex((block) => block.id === blockId);
    const targetIndex = index + direction;
    if (index < 0 || targetIndex < 0 || targetIndex >= blocks.length) return;

    const nextBlocks = [...blocks];
    const [block] = nextBlocks.splice(index, 1);
    nextBlocks.splice(targetIndex, 0, block);
    setBlocks(nextBlocks);
  };

  const addMediaBlock = (url: string) => {
    if (!url.trim()) return;
    addBlocks([createBlogBlock('image', { url: url.trim() })]);
    setMediaUrl('');
  };

  return (
    <DndContext onDragEnd={handleDragEnd}>
      <div
        className={`blog-post-editor ${inspectorCollapsed ? 'blog-post-editor--inspector-collapsed' : ''}`}
      >
        <aside className="blog-post-library">
          <div className="blog-post-library-top">
            <div>
              <h2>{text('Create a post')}</h2>
            </div>
            <button
              type="button"
              className="blog-post-close"
              onClick={onBack}
              aria-label={text('Back to posts')}
            >
              ×
            </button>
          </div>

          <div
            className="blog-post-tabs"
            role="tablist"
            aria-label={text('Post editor tools')}
          >
            {(['blocks', 'templates', 'media'] as SidebarTab[]).map((tab) => (
              <button
                key={tab}
                type="button"
                className={activeTab === tab ? 'blog-post-tab--active' : ''}
                onClick={() => setActiveTab(tab)}
              >
                {text(formatFieldLabel(tab))}
              </button>
            ))}
          </div>

          {activeTab === 'blocks' && (
            <div className="blog-post-library-panel">
              <input
                className="blog-post-search"
                placeholder={text('Search blocks')}
                aria-label={text('Search blocks')}
              />
              {(['Text', 'Media', 'Design', 'Blog'] as const).map((group) => (
                <section key={group} className="blog-post-block-group">
                  <h3>{text(group)}</h3>
                  <div className="blog-post-block-grid">
                    {BLOCK_DEFINITIONS.filter(
                      (block) => block.group === group
                    ).map((block) => (
                      <DraggableBlockCard
                        key={block.type}
                        block={block}
                        onClick={() => addBlocks([block.create(language)])}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}

          {activeTab === 'templates' && (
            <div className="blog-post-library-panel">
              <p className="blog-post-panel-note">
                {text(
                  'Templates add ready-made sections to the end of your post.'
                )}
              </p>
              <div className="blog-post-template-list">
                {TEMPLATES.map((template) => (
                  <DraggableTemplateCard
                    key={template.label}
                    template={template}
                    onClick={() =>
                      addBlocks(localizeSampleData(template.blocks(), language))
                    }
                  />
                ))}
              </div>
            </div>
          )}

          {activeTab === 'media' && (
            <div className="blog-post-library-panel">
              <p className="blog-post-panel-note">
                {text(
                  'Choose a reusable image from the media library, upload a new one, or paste an image URL.'
                )}
              </p>
              <MediaPicker
                label={text('Image')}
                value={mediaUrl}
                onChange={setMediaUrl}
                placeholder={text('Paste an image link')}
                compact
              />
              <button
                type="button"
                className="blog-post-secondary-action"
                disabled={!mediaUrl.trim()}
                onClick={() => addMediaBlock(mediaUrl)}
              >
                {text('Add selected image')}
              </button>
            </div>
          )}
        </aside>

        <main className="blog-post-workspace">
          <header className="blog-post-topbar">
            <button type="button" className="editor-back" onClick={onBack}>
              <span aria-hidden="true">←</span>
              {text('Back to blog posts')}
            </button>
            <div className="blog-post-topbar-actions">
              <button
                type="button"
                className="ui-button ui-button--secondary"
                onClick={onCancel}
              >
                {text('Cancel')}
              </button>
              <button
                type="button"
                className="ui-button ui-button--secondary"
                onClick={() => saveWithStatus('draft')}
              >
                {text('Save draft')}
              </button>
              <button
                type="button"
                className="ui-button ui-button--primary"
                onClick={() => saveWithStatus('published')}
              >
                {text('Publish')}
              </button>
            </div>
          </header>

          {error && (
            <div className="collection-error">
              <span>⚠️</span> {text(error)}
            </div>
          )}

          <article
            className="blog-post-canvas"
            aria-label={text('Post content')}
          >
            <input
              className={`blog-post-title-input ${validationErrors.title ? 'blog-post-input-error' : ''}`}
              value={String(data.title || '')}
              onChange={(event) => updateData({ title: event.target.value })}
              placeholder={text('Post title')}
              aria-label={text('Post title')}
            />
            {validationErrors.title && (
              <p className="blog-post-error-text">
                {text(validationErrors.title)}
              </p>
            )}

            {blocks.length === 0 ? (
              <BlogDropZone index={0} empty>
                <h3>{text('Start building your post')}</h3>
                <p>
                  {text(
                    'Drag a block or template here, or click one in the left sidebar.'
                  )}
                </p>
              </BlogDropZone>
            ) : (
              <div className="blog-post-block-stack">
                <BlogDropZone index={0} />
                {blocks.map((block, index) => (
                  <div key={block.id} className="blog-post-block-slot">
                    <BlogBlockPreview
                      block={block}
                      selected={selectedBlockId === block.id}
                      onSelect={() => setSelectedBlockId(block.id)}
                      onChange={(updates) => updateBlock(block.id, updates)}
                      onMoveUp={() => moveBlock(block.id, -1)}
                      onMoveDown={() => moveBlock(block.id, 1)}
                      onRemove={() => removeBlock(block.id)}
                      canMoveUp={index > 0}
                      canMoveDown={index < blocks.length - 1}
                    />
                    <BlogDropZone index={index + 1} />
                  </div>
                ))}
              </div>
            )}
          </article>
        </main>

        {inspectorCollapsed ? (
          <aside
            className="blog-post-inspector-rail"
            aria-label={text('Post settings collapsed')}
          >
            <button
              type="button"
              onClick={() => setInspectorCollapsed(false)}
              aria-label={text('Show post settings')}
            >
              <PiGearSixLight />
            </button>
            <button
              type="button"
              onClick={() => setInspectorCollapsed(false)}
              aria-label={text('Show post settings')}
            >
              <PiCalendarDotsLight />
            </button>
            <button
              type="button"
              onClick={() => setInspectorCollapsed(false)}
              aria-label={text('Show post settings')}
            >
              <PiSparkle />
            </button>
          </aside>
        ) : (
          <aside className="blog-post-inspector">
            <button
              type="button"
              className="blog-post-inspector-collapse"
              onClick={() => setInspectorCollapsed(true)}
            >
              {text('Hide settings')}
            </button>
            <section className="blog-post-inspector-card">
              <h2>{text('Post settings')}</h2>
              <label className="blog-post-field">
                <span>{text('Status')}</span>
                <select
                  value={String(data.status || 'draft')}
                  onChange={(event) =>
                    updateData({ status: event.target.value })
                  }
                >
                  <option value="draft">{text('Draft')}</option>
                  <option value="published">{text('Published')}</option>
                  <option value="archived">{text('Archived')}</option>
                </select>
              </label>
              <div className="blog-post-field">
                <MediaPicker
                  label={text('Featured image')}
                  value={String(data.featured_image || '')}
                  onChange={(value) => updateData({ featured_image: value })}
                  placeholder={text('Paste an image link')}
                  compact
                />
              </div>
              <label className="blog-post-field">
                <span>{text('Excerpt')}</span>
                <textarea
                  value={String(data.excerpt || '')}
                  onChange={(event) =>
                    updateData({ excerpt: event.target.value })
                  }
                  rows={3}
                />
              </label>
              <details className="blog-post-details">
                <summary>{text('Additional details')}</summary>
                <label className="blog-post-field">
                  <span>{text('Slug')}</span>
                  <input
                    value={String(data.slug || '')}
                    onChange={(event) =>
                      updateData({ slug: event.target.value })
                    }
                    placeholder={text('Auto-created from title')}
                  />
                  <small>
                    {text(
                      'Optional web address for this post. Leave blank to create one automatically.'
                    )}
                  </small>
                </label>
                <label className="blog-post-field">
                  <span>{text('Author')}</span>
                  <input
                    value={String(data.author || '')}
                    onChange={(event) =>
                      updateData({ author: event.target.value })
                    }
                  />
                </label>
                <label className="blog-post-field">
                  <span>{text('Tags')}</span>
                  <input
                    value={String(data.tags || '')}
                    onChange={(event) =>
                      updateData({ tags: event.target.value })
                    }
                    placeholder={text('Design, News, Guide')}
                  />
                </label>
                <label className="blog-post-field">
                  <span>{text('Time read')}</span>
                  <input
                    type="number"
                    min="1"
                    value={data.reading_time ?? ''}
                    onChange={(event) =>
                      updateData({
                        reading_time: event.target.value
                          ? Number(event.target.value)
                          : '',
                      })
                    }
                    placeholder={text('Auto-estimated')}
                  />
                </label>
              </details>
            </section>

            <section className="blog-post-inspector-card">
              <h2>
                {selectedBlock
                  ? text('{block} settings', {
                      block: text(getBlockLabel(selectedBlock.type)),
                    })
                  : text('Block settings')}
              </h2>
              {selectedBlock ? (
                <BlockSettings
                  block={selectedBlock}
                  onChange={(updates) => updateBlock(selectedBlock.id, updates)}
                />
              ) : (
                <p className="blog-post-panel-note">
                  {text('Select a block on the canvas to edit its content.')}
                </p>
              )}
            </section>
          </aside>
        )}
      </div>
    </DndContext>
  );
}

function DraggableBlockCard({
  block,
  onClick,
}: {
  block: BlockDefinition;
  onClick: () => void;
}) {
  const { text } = useI18n();
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: `blog-block-${block.type}`,
      data: {
        kind: 'blog-block',
        blockType: block.type,
      } satisfies BlogDragData,
    });

  return (
    <button
      ref={setNodeRef}
      type="button"
      className={`blog-post-block-card ${isDragging ? 'blog-post-block-card--dragging' : ''}`}
      onClick={onClick}
      title={text(block.description)}
      style={dragTransformStyle(transform)}
      {...listeners}
      {...attributes}
    >
      <span aria-hidden="true">{block.icon}</span>
      <strong>{text(block.label)}</strong>
      <small>{text('Drag in')}</small>
    </button>
  );
}

function DraggableTemplateCard({
  template,
  onClick,
}: {
  template: TemplateDefinition;
  onClick: () => void;
}) {
  const { text } = useI18n();
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: `blog-template-${template.label}`,
      data: {
        kind: 'blog-template',
        templateLabel: template.label,
      } satisfies BlogDragData,
    });

  return (
    <button
      ref={setNodeRef}
      type="button"
      className={`blog-post-template-card ${isDragging ? 'blog-post-template-card--dragging' : ''}`}
      onClick={onClick}
      style={dragTransformStyle(transform)}
      {...listeners}
      {...attributes}
    >
      <strong>{text(template.label)}</strong>
      <span>{text(template.description)}</span>
      <small>{text('Drag template into post')}</small>
    </button>
  );
}

function BlogDropZone({
  index,
  empty = false,
  children,
}: {
  index: number;
  empty?: boolean;
  children?: ReactNode;
}) {
  const { text } = useI18n();
  const { setNodeRef, isOver } = useDroppable({
    id: `blog-drop-zone-${index}`,
    data: { kind: 'blog-drop-zone', index } satisfies BlogDropData,
  });

  return (
    <div
      ref={setNodeRef}
      className={`blog-post-drop-zone ${empty ? 'blog-post-drop-zone--empty' : ''} ${isOver ? 'blog-post-drop-zone--over' : ''}`}
    >
      {children || <span>{text('Drop block here')}</span>}
    </div>
  );
}

function dragTransformStyle(
  transform: { x: number; y: number } | null
): CSSProperties | undefined {
  if (!transform) return undefined;
  return {
    transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
  };
}

function BlogBlockPreview({
  block,
  selected,
  onSelect,
  onChange,
  onMoveUp,
  onMoveDown,
  onRemove,
  canMoveUp,
  canMoveDown,
}: {
  block: BlogContentBlock;
  selected: boolean;
  onSelect: () => void;
  onChange: (updates: Partial<BlogContentBlock>) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  const { text } = useI18n();
  return (
    <section
      className={`blog-post-block-preview ${selected ? 'blog-post-block-preview--selected' : ''}`}
      onClick={onSelect}
    >
      <div className="blog-post-block-toolbar">
        <span>{getBlockLabel(block.type)}</span>
        <div>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onMoveUp();
            }}
            disabled={!canMoveUp}
          >
            ↑
          </button>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onMoveDown();
            }}
            disabled={!canMoveDown}
          >
            ↓
          </button>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onRemove();
            }}
          >
            {text('Remove')}
          </button>
        </div>
      </div>
      <EditableBlockContent block={block} onChange={onChange} />
    </section>
  );
}

function FloatingTextToolbar({
  block,
  onChange,
}: {
  block: BlogContentBlock;
  onChange: (updates: Partial<BlogContentBlock>) => void;
}) {
  const { text } = useI18n();
  if (!isTextOptionsBlock(block)) return null;

  const style = getBlockTextStyle(block);
  const updateStyle = (updates: Partial<TextStyle>) => {
    const next = cleanTextStyle({ ...style, ...updates });
    if (block.type === 'list') {
      onChange({ textStyle: next } as any);
    } else {
      onChange({ style: next } as any);
    }
  };
  const align = 'align' in block ? block.align || 'left' : undefined;

  return (
    <div
      className="blog-post-floating-text-toolbar"
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      role="toolbar"
      aria-label={text('Text options')}
    >
      {block.type === 'heading' && (
        <select
          className="blog-post-floating-select"
          value={block.level}
          onChange={(event) =>
            onChange({ level: Number(event.target.value) as 2 | 3 | 4 } as any)
          }
          aria-label={text('Heading size')}
        >
          <option value={2}>{text('Heading 2')}</option>
          <option value={3}>{text('Heading 3')}</option>
          <option value={4}>{text('Heading 4')}</option>
        </select>
      )}

      <label className="blog-post-floating-size" aria-label={text('Text size')}>
        <span>{text('Size')}</span>
        <input
          type="number"
          min="12"
          max="96"
          value={style.fontSize ?? ''}
          onChange={(event) =>
            updateStyle({
              fontSize: event.target.value
                ? Number(event.target.value)
                : undefined,
            })
          }
          placeholder={text('Auto')}
        />
      </label>

      <div
        className="blog-post-floating-buttons"
        aria-label={text('Decoration')}
      >
        <button
          type="button"
          className={style.bold ? 'blog-post-floating-button--active' : ''}
          onClick={() => updateStyle({ bold: !style.bold })}
          aria-label={text('Bold')}
        >
          <PiTextBBold />
        </button>
        <button
          type="button"
          className={style.italic ? 'blog-post-floating-button--active' : ''}
          onClick={() => updateStyle({ italic: !style.italic })}
          aria-label={text('Italic')}
        >
          <PiTextItalic />
        </button>
        <button
          type="button"
          className={style.underline ? 'blog-post-floating-button--active' : ''}
          onClick={() => updateStyle({ underline: !style.underline })}
          aria-label={text('Underline')}
        >
          <PiTextUnderline />
        </button>
        <button
          type="button"
          className={
            style.strikethrough ? 'blog-post-floating-button--active' : ''
          }
          onClick={() => updateStyle({ strikethrough: !style.strikethrough })}
          aria-label={text('Strikethrough')}
        >
          <PiTextStrikethrough />
        </button>
      </div>

      <label className="blog-post-floating-color" title={text('Text color')}>
        <PiTextAUnderlineBold />

        <input
          type="color"
          value={style.color || '#111827'}
          onChange={(event) => updateStyle({ color: event.target.value })}
          aria-label={text('Text color')}
        />
      </label>

      <label
        className="blog-post-floating-color blog-post-floating-color--highlight"
        title={text('Highlight color')}
      >
        <PiTextAaFill />

        <input
          type="color"
          value={style.backgroundColor || '#ffffff'}
          onChange={(event) =>
            updateStyle({ backgroundColor: event.target.value })
          }
          aria-label={text('Highlight color')}
        />
      </label>
      {/* // TODO:  make it a dropdown <PiTextAlignLeft /> <PiTextAlignCenter /> <PiTextAlignRight /> <PiTextAlignJustify /> */}

      {align && (
        <div
          className="blog-post-floating-buttons"
          aria-label={text('Alignment')}
        >
          {(['left', 'center', 'right'] as TextAlign[]).map((value) => (
            <button
              key={value}
              type="button"
              className={
                align === value ? 'blog-post-floating-button--active' : ''
              }
              onClick={() => onChange({ align: value } as any)}
              aria-label={text('Align {alignment}', {
                alignment: text(
                  value === 'left'
                    ? 'Left'
                    : value === 'right'
                      ? 'Right'
                      : 'Center'
                ),
              })}
            >
              {value === 'left' ? '≡' : value === 'center' ? '≣' : '☰'}
            </button>
          ))}
        </div>
      )}

      <button
        type="button"
        className="blog-post-floating-reset"
        onClick={() => {
          if (block.type === 'list') {
            onChange({ textStyle: {} } as any);
          } else {
            onChange({ style: {} } as any);
          }
        }}
      >
        {text('Reset')}
      </button>
    </div>
  );
}

function EditableBlockContent({
  block,
  onChange,
}: {
  block: BlogContentBlock;
  onChange: (updates: Partial<BlogContentBlock>) => void;
}) {
  const { text } = useI18n();
  const [editingCtaButton, setEditingCtaButton] = useState(false);
  const stopSelection = (event: MouseEvent | FocusEvent) => {
    event.stopPropagation();
  };

  if (block.type === 'paragraph') {
    return (
      <div className="blog-post-text-editor-shell">
        <FloatingTextToolbar block={block} onChange={onChange} />
        <textarea
          className={`blog-post-inline-field blog-post-inline-paragraph ${alignClass(block.align)}`}
          style={textStyleToReactStyle(block.style)}
          value={block.text}
          onClick={stopSelection}
          onFocus={stopSelection}
          onChange={(event) => onChange({ text: event.target.value } as any)}
          rows={Math.max(2, Math.min(10, block.text.split('\n').length + 1))}
          placeholder={text('Write your paragraph...')}
        />
      </div>
    );
  }

  if (block.type === 'heading') {
    const HeadingTag = `h${block.level || 2}` as 'h2' | 'h3' | 'h4';
    return (
      <div className="blog-post-text-editor-shell">
        <FloatingTextToolbar block={block} onChange={onChange} />
        <HeadingTag
          className={`blog-post-inline-heading blog-post-inline-heading--${block.level || 2} ${alignClass(block.align)}`}
        >
          <input
            style={textStyleToReactStyle(block.style)}
            value={block.text}
            onClick={stopSelection}
            onFocus={stopSelection}
            onChange={(event) => onChange({ text: event.target.value } as any)}
            placeholder={text('Section heading')}
          />
        </HeadingTag>
      </div>
    );
  }

  if (block.type === 'list') {
    return (
      <div className="blog-post-text-editor-shell">
        <FloatingTextToolbar block={block} onChange={onChange} />
        <textarea
          className="blog-post-inline-field blog-post-inline-list"
          style={textStyleToReactStyle(block.textStyle)}
          value={block.items.join('\n')}
          onClick={stopSelection}
          onFocus={stopSelection}
          onChange={(event) =>
            onChange({ items: event.target.value.split('\n') } as any)
          }
          rows={Math.max(3, block.items.length)}
          placeholder={text('One item per line')}
        />
      </div>
    );
  }

  if (block.type === 'quote') {
    return (
      <div className="blog-post-text-editor-shell">
        <FloatingTextToolbar block={block} onChange={onChange} />
        <div
          className={`blog-post-inline-quote ${block.variant === 'pull' ? 'blog-post-inline-quote--pull' : ''}`}
        >
          <textarea
            style={textStyleToReactStyle(block.style)}
            value={block.text}
            onClick={stopSelection}
            onFocus={stopSelection}
            onChange={(event) => onChange({ text: event.target.value } as any)}
            rows={3}
            placeholder={text('Add a memorable quote...')}
          />
          <input
            value={block.citation || ''}
            onClick={stopSelection}
            onFocus={stopSelection}
            onChange={(event) =>
              onChange({ citation: event.target.value } as any)
            }
            placeholder={text('Citation optional')}
          />
        </div>
      </div>
    );
  }

  if (block.type === 'code') {
    return (
      <textarea
        className="blog-post-inline-code"
        value={block.code}
        onClick={stopSelection}
        onFocus={stopSelection}
        onChange={(event) => onChange({ code: event.target.value } as any)}
        rows={Math.max(5, block.code.split('\n').length)}
        spellCheck={false}
      />
    );
  }

  if (block.type === 'image') {
    return (
      <figure className="blog-post-inline-figure">
        {block.url ? (
          <div className="blog-post-inline-image-current">
            <img src={block.url} alt={block.alt || ''} />
            <div
              className="blog-post-inline-image-edit"
              onClick={stopSelection}
              onFocus={stopSelection}
            >
              <MediaPicker
                label={text('Image')}
                value={block.url}
                onChange={(url) => onChange({ url } as any)}
                compact
              />
            </div>
          </div>
        ) : (
          <div
            className="blog-post-inline-image-picker"
            onClick={stopSelection}
            onFocus={stopSelection}
          >
            <MediaPicker
              label={text('Choose an image')}
              value={block.url}
              onChange={(url) => onChange({ url } as any)}
              placeholder={text('Paste an image link')}
              description={text(
                'Upload a new image, paste a link, or choose one from your media library.'
              )}
              compact
            />
          </div>
        )}
        <input
          value={block.caption || ''}
          onClick={stopSelection}
          onFocus={stopSelection}
          onChange={(event) => onChange({ caption: event.target.value } as any)}
          placeholder={text('Write a caption...')}
        />
      </figure>
    );
  }

  if (block.type === 'embed') {
    return (
      <div className="blog-post-inline-embed">
        <input
          value={block.url}
          onClick={stopSelection}
          onFocus={stopSelection}
          onChange={(event) => onChange({ url: event.target.value } as any)}
          placeholder={text('Paste an embed URL...')}
        />
        <div
          className="blog-post-block-render"
          dangerouslySetInnerHTML={{ __html: renderBlockToHtml(block, {}) }}
        />
      </div>
    );
  }

  if (block.type === 'media_text') {
    return (
      <div
        className={`blog-post-inline-media-text blog-post-inline-media-text--${block.imageSide || 'left'}`}
      >
        {block.imageUrl ? (
          <img src={block.imageUrl} alt="" />
        ) : (
          <div className="blog-image-placeholder">{text('Image')}</div>
        )}
        <div>
          <input
            className="blog-post-inline-subheading"
            value={block.heading || ''}
            onClick={stopSelection}
            onFocus={stopSelection}
            onChange={(event) =>
              onChange({ heading: event.target.value } as any)
            }
            placeholder={text('Heading')}
          />
          <textarea
            className="blog-post-inline-field"
            value={block.text}
            onClick={stopSelection}
            onFocus={stopSelection}
            onChange={(event) => onChange({ text: event.target.value } as any)}
            rows={4}
          />
        </div>
      </div>
    );
  }

  if (block.type === 'button') {
    return (
      <p className={alignClass(block.align)}>
        <input
          className="blog-post-inline-button"
          value={block.text}
          onClick={stopSelection}
          onFocus={stopSelection}
          onChange={(event) => onChange({ text: event.target.value } as any)}
        />
      </p>
    );
  }

  if (block.type === 'columns') {
    return (
      <div className="blog-post-inline-columns">
        {block.columns.map((column, index) => (
          <div key={index}>
            <input
              className="blog-post-inline-subheading"
              value={column.heading || ''}
              onClick={stopSelection}
              onFocus={stopSelection}
              onChange={(event) => {
                const nextColumns = [...block.columns];
                nextColumns[index] = { ...column, heading: event.target.value };
                onChange({ columns: nextColumns } as any);
              }}
              placeholder={text('Column heading')}
            />
            <textarea
              className="blog-post-inline-field"
              value={column.text}
              onClick={stopSelection}
              onFocus={stopSelection}
              onChange={(event) => {
                const nextColumns = [...block.columns];
                nextColumns[index] = { ...column, text: event.target.value };
                onChange({ columns: nextColumns } as any);
              }}
              rows={4}
            />
          </div>
        ))}
      </div>
    );
  }

  if (block.type === 'cta') {
    return (
      <div className="blog-post-inline-cta">
        <input
          className="blog-post-inline-heading-input"
          value={block.heading}
          onClick={stopSelection}
          onFocus={stopSelection}
          onChange={(event) => onChange({ heading: event.target.value } as any)}
        />
        <textarea
          className="blog-post-inline-field"
          value={block.text}
          onClick={stopSelection}
          onFocus={stopSelection}
          onChange={(event) => onChange({ text: event.target.value } as any)}
          rows={3}
        />
        <div
          className={`blog-post-inline-cta-button-row ${editingCtaButton ? 'blog-post-inline-cta-button-row--editing' : ''}`}
          onBlur={(event: FocusEvent<HTMLDivElement>) => {
            if (
              !event.currentTarget.contains(event.relatedTarget as Node | null)
            ) {
              setEditingCtaButton(false);
            }
          }}
        >
          <input
            className="blog-post-inline-button"
            value={block.buttonText || ''}
            onClick={stopSelection}
            onFocus={(event) => {
              stopSelection(event);
              setEditingCtaButton(true);
            }}
            onChange={(event) =>
              onChange({ buttonText: event.target.value } as any)
            }
            placeholder={text('Button text')}
          />
          {editingCtaButton && (
            <input
              className="blog-post-inline-button-link"
              value={block.buttonUrl || ''}
              onClick={stopSelection}
              onFocus={stopSelection}
              onChange={(event) =>
                onChange({ buttonUrl: event.target.value } as any)
              }
              placeholder={text('Button link')}
            />
          )}
        </div>
      </div>
    );
  }

  if (block.type === 'author_bio') {
    return (
      <div className="blog-post-inline-author">
        {block.imageUrl ? (
          <img src={block.imageUrl} alt="" />
        ) : (
          <div className="blog-post-inline-avatar">◎</div>
        )}
        <div>
          <input
            className="blog-post-inline-subheading"
            value={block.name || ''}
            onClick={stopSelection}
            onFocus={stopSelection}
            onChange={(event) => onChange({ name: event.target.value } as any)}
            placeholder={text('Author name')}
          />
          <textarea
            className="blog-post-inline-field"
            value={block.bio || ''}
            onClick={stopSelection}
            onFocus={stopSelection}
            onChange={(event) => onChange({ bio: event.target.value } as any)}
            rows={3}
          />
        </div>
      </div>
    );
  }

  if (block.type === 'rich_text') {
    return (
      <textarea
        className="blog-post-inline-code blog-post-inline-html"
        value={block.html}
        onClick={stopSelection}
        onFocus={stopSelection}
        onChange={(event) => onChange({ html: event.target.value } as any)}
        rows={14}
        spellCheck={false}
      />
    );
  }

  return (
    <div
      className="blog-post-block-render"
      dangerouslySetInnerHTML={{ __html: renderBlockToHtml(block, {}) }}
    />
  );
}

function BlockSettings({
  block,
  onChange,
}: {
  block: BlogContentBlock;
  onChange: (updates: Partial<BlogContentBlock>) => void;
}) {
  const { text } = useI18n();
  if (block.type === 'paragraph') {
    return (
      <p className="blog-post-panel-note">
        {text('Use the toolbar above the paragraph to edit text options.')}
      </p>
    );
  }
  if (block.type === 'heading') {
    return (
      <>
        <label className="blog-post-field">
          <span>{text('Size')}</span>
          <select
            value={block.level}
            onChange={(event) =>
              onChange({
                level: Number(event.target.value) as 2 | 3 | 4,
              } as any)
            }
          >
            <option value={2}>{text('Heading 2')}</option>
            <option value={3}>{text('Heading 3')}</option>
            <option value={4}>{text('Heading 4')}</option>
          </select>
        </label>
        <p className="blog-post-panel-note">
          {text(
            'Use the toolbar above the heading for color, size, decoration, and alignment.'
          )}
        </p>
      </>
    );
  }
  if (block.type === 'list') {
    return (
      <>
        <label className="blog-post-field">
          <span>{text('List style')}</span>
          <select
            value={block.style}
            onChange={(event) =>
              onChange({ style: event.target.value as any } as any)
            }
          >
            <option value="bullet">{text('Bullet')}</option>
            <option value="numbered">{text('Numbered')}</option>
            <option value="check">{text('Checklist')}</option>
          </select>
        </label>
        <p className="blog-post-panel-note">
          {text(
            'Edit list items directly in the canvas. Use the toolbar above the list for text options.'
          )}
        </p>
      </>
    );
  }
  if (block.type === 'quote') {
    return (
      <>
        <label className="blog-post-field">
          <span>{text('Style')}</span>
          <select
            value={block.variant || 'quote'}
            onChange={(event) =>
              onChange({ variant: event.target.value as any } as any)
            }
          >
            <option value="quote">{text('Quote')}</option>
            <option value="pull">{text('Pull quote')}</option>
          </select>
        </label>
        <p className="blog-post-panel-note">
          {text(
            'Edit quote text and citation directly in the canvas. Use the toolbar above the quote for text options.'
          )}
        </p>
      </>
    );
  }
  if (block.type === 'image') {
    return (
      <>
        <div className="blog-post-field">
          <MediaPicker
            label={text('Image')}
            value={block.url}
            onChange={(url) => onChange({ url } as any)}
            compact
          />
        </div>
        <label className="blog-post-field">
          <span>{text('Alt text')}</span>
          <input
            value={block.alt || ''}
            onChange={(event) => onChange({ alt: event.target.value } as any)}
          />
        </label>
        <label className="blog-post-field">
          <span>{text('Caption')}</span>
          <input
            value={block.caption || ''}
            onChange={(event) =>
              onChange({ caption: event.target.value } as any)
            }
          />
        </label>
      </>
    );
  }
  if (block.type === 'embed') {
    return (
      <>
        <label className="blog-post-field">
          <span>{text('Embed type')}</span>
          <select
            value={block.provider}
            onChange={(event) =>
              onChange({ provider: event.target.value as EmbedProvider } as any)
            }
          >
            {Object.entries(EMBED_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="blog-post-field">
          <span>URL</span>
          <input
            value={block.url}
            onChange={(event) => onChange({ url: event.target.value } as any)}
            placeholder={text('Paste the embed URL')}
          />
        </label>
        <label className="blog-post-field">
          <span>{text('Caption')}</span>
          <input
            value={block.caption || ''}
            onChange={(event) =>
              onChange({ caption: event.target.value } as any)
            }
          />
        </label>
      </>
    );
  }
  if (block.type === 'button') {
    return (
      <>
        <label className="blog-post-field">
          <span>{text('Button text')}</span>
          <input
            value={block.text}
            onChange={(event) => onChange({ text: event.target.value } as any)}
          />
        </label>
        <label className="blog-post-field">
          <span>{text('Link')}</span>
          <input
            value={block.url}
            onChange={(event) => onChange({ url: event.target.value } as any)}
          />
        </label>
        <AlignmentField
          value={block.align || 'left'}
          onChange={(align) => onChange({ align } as any)}
        />
      </>
    );
  }
  if (block.type === 'columns') {
    return (
      <label className="blog-post-field">
        <span>{text('Columns')}</span>
        <textarea
          value={block.columns
            .map((column) => `${column.heading || ''}\n${column.text}`)
            .join('\n---\n')}
          onChange={(event) =>
            onChange({
              columns: event.target.value.split('\n---\n').map((chunk) => {
                const [heading = '', ...text] = chunk.split('\n');
                return { heading, text: text.join('\n') };
              }),
            } as any)
          }
          rows={8}
        />
      </label>
    );
  }
  if (block.type === 'spacer') {
    return (
      <label className="blog-post-field">
        <span>{text('Height')}</span>
        <input
          type="number"
          min="16"
          max="240"
          value={block.height}
          onChange={(event) =>
            onChange({ height: Number(event.target.value) } as any)
          }
        />
      </label>
    );
  }
  if (block.type === 'code') {
    return (
      <label className="blog-post-field">
        <span>{text('Code')}</span>
        <textarea
          value={block.code}
          onChange={(event) => onChange({ code: event.target.value } as any)}
          rows={8}
        />
      </label>
    );
  }
  if (block.type === 'cta') {
    return (
      <>
        <label className="blog-post-field">
          <span>{text('Heading')}</span>
          <input
            value={block.heading}
            onChange={(event) =>
              onChange({ heading: event.target.value } as any)
            }
          />
        </label>
        <label className="blog-post-field">
          <span>{text('Text')}</span>
          <textarea
            value={block.text}
            onChange={(event) => onChange({ text: event.target.value } as any)}
            rows={4}
          />
        </label>
        <label className="blog-post-field">
          <span>{text('Button text')}</span>
          <input
            value={block.buttonText || ''}
            onChange={(event) =>
              onChange({ buttonText: event.target.value } as any)
            }
          />
        </label>
        <label className="blog-post-field">
          <span>{text('Button link')}</span>
          <input
            value={block.buttonUrl || ''}
            onChange={(event) =>
              onChange({ buttonUrl: event.target.value } as any)
            }
          />
        </label>
      </>
    );
  }
  if (block.type === 'author_bio') {
    return (
      <>
        <label className="blog-post-field">
          <span>{text('Name')}</span>
          <input
            value={block.name || ''}
            onChange={(event) => onChange({ name: event.target.value } as any)}
          />
        </label>
        <label className="blog-post-field">
          <span>Bio</span>
          <textarea
            value={block.bio || ''}
            onChange={(event) => onChange({ bio: event.target.value } as any)}
            rows={4}
          />
        </label>
        <div className="blog-post-field">
          <MediaPicker
            label={text('Author image')}
            value={block.imageUrl || ''}
            onChange={(imageUrl) => onChange({ imageUrl } as any)}
            compact
          />
        </div>
      </>
    );
  }
  if (block.type === 'media_text') {
    return (
      <>
        <div className="blog-post-field">
          <MediaPicker
            label={text('Image')}
            value={block.imageUrl}
            onChange={(imageUrl) => onChange({ imageUrl } as any)}
            compact
          />
        </div>
        <label className="blog-post-field">
          <span>{text('Heading')}</span>
          <input
            value={block.heading || ''}
            onChange={(event) =>
              onChange({ heading: event.target.value } as any)
            }
          />
        </label>
        <label className="blog-post-field">
          <span>{text('Text')}</span>
          <textarea
            value={block.text}
            onChange={(event) => onChange({ text: event.target.value } as any)}
            rows={4}
          />
        </label>
        <label className="blog-post-field">
          <span>{text('Image side')}</span>
          <select
            value={block.imageSide || 'left'}
            onChange={(event) =>
              onChange({ imageSide: event.target.value as any } as any)
            }
          >
            <option value="left">{text('Left')}</option>
            <option value="right">{text('Right')}</option>
          </select>
        </label>
      </>
    );
  }
  if (block.type === 'rich_text') {
    return (
      <label className="blog-post-field">
        <span>HTML</span>
        <textarea
          value={block.html}
          onChange={(event) => onChange({ html: event.target.value } as any)}
          rows={10}
        />
      </label>
    );
  }

  return (
    <p className="blog-post-panel-note">
      {text('This block has no extra settings yet.')}
    </p>
  );
}

function AlignmentField({
  value,
  onChange,
}: {
  value: TextAlign;
  onChange: (value: TextAlign) => void;
}) {
  const { text } = useI18n();
  return (
    <label className="blog-post-field">
      <span>{text('Alignment')}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as TextAlign)}
      >
        <option value="left">{text('Left')}</option>
        <option value="center">{text('Center')}</option>
        <option value="right">{text('Right')}</option>
      </select>
    </label>
  );
}

function isTextOptionsBlock(
  block: BlogContentBlock
): block is Extract<
  BlogContentBlock,
  { type: 'paragraph' | 'heading' | 'list' | 'quote' }
> {
  return (
    block.type === 'paragraph' ||
    block.type === 'heading' ||
    block.type === 'list' ||
    block.type === 'quote'
  );
}

function getBlockTextStyle(
  block: Extract<
    BlogContentBlock,
    { type: 'paragraph' | 'heading' | 'list' | 'quote' }
  >
): TextStyle {
  return block.type === 'list' ? block.textStyle || {} : block.style || {};
}

function cleanTextStyle(style: TextStyle): TextStyle {
  const next = { ...style };
  for (const key of Object.keys(next) as (keyof TextStyle)[]) {
    if (next[key] === '' || next[key] === false || next[key] === undefined) {
      delete next[key];
    }
  }
  return next;
}

const BLOCK_DEFINITIONS: BlockDefinition[] = [
  {
    type: 'paragraph',
    label: 'Paragraph',
    description: 'A simple text paragraph.',
    group: 'Text',
    icon: '¶',
    create: (language) => createBlogBlock('paragraph', {}, language),
  },
  {
    type: 'heading',
    label: 'Heading',
    description: 'A section title.',
    group: 'Text',
    icon: 'H',
    create: (language) => createBlogBlock('heading', {}, language),
  },
  {
    type: 'list',
    label: 'List',
    description: 'Bullets, numbers, or checklist.',
    group: 'Text',
    icon: '☷',
    create: (language) => createBlogBlock('list', {}, language),
  },
  {
    type: 'quote',
    label: 'Quote',
    description: 'A quote or pull quote.',
    group: 'Text',
    icon: '❝',
    create: (language) => createBlogBlock('quote', {}, language),
  },
  {
    type: 'code',
    label: 'Code',
    description: 'A formatted code block.',
    group: 'Text',
    icon: '<>',
    create: (language) => createBlogBlock('code', {}, language),
  },
  {
    type: 'image',
    label: 'Image',
    description: 'Single image with caption.',
    group: 'Media',
    icon: '▧',
    create: (language) => createBlogBlock('image', {}, language),
  },
  {
    type: 'gallery',
    label: 'Gallery',
    description: 'A simple image grid.',
    group: 'Media',
    icon: '▦',
    create: (language) => createBlogBlock('gallery', {}, language),
  },
  {
    type: 'embed',
    label: 'Video embed',
    description: 'Embed a YouTube video.',
    group: 'Media',
    icon: '◇',
    create: (language) => createBlogBlock('embed', {}, language),
  },
  {
    type: 'rich_text',
    label: 'Raw HTML',
    description: 'Add trusted iframe or custom HTML markup.',
    group: 'Media',
    icon: '</>',
    create: (language) => createBlogBlock('rich_text', {}, language),
  },
  {
    type: 'media_text',
    label: 'Media & text',
    description: 'Image beside text.',
    group: 'Media',
    icon: '▣',
    create: (language) => createBlogBlock('media_text', {}, language),
  },
  {
    type: 'button',
    label: 'Button',
    description: 'A call-to-action button.',
    group: 'Design',
    icon: '▭',
    create: (language) => createBlogBlock('button', {}, language),
  },
  {
    type: 'divider',
    label: 'Divider',
    description: 'A horizontal separator.',
    group: 'Design',
    icon: '—',
    create: (language) => createBlogBlock('divider', {}, language),
  },
  {
    type: 'spacer',
    label: 'Spacer',
    description: 'Extra vertical space.',
    group: 'Design',
    icon: '↕',
    create: (language) => createBlogBlock('spacer', {}, language),
  },
  {
    type: 'columns',
    label: 'Columns',
    description: 'Two side-by-side text columns.',
    group: 'Design',
    icon: '▥',
    create: (language) => createBlogBlock('columns', {}, language),
  },
  {
    type: 'toc',
    label: 'Table of contents',
    description: 'A post outline from headings.',
    group: 'Blog',
    icon: '☰',
    create: (language) => createBlogBlock('toc', {}, language),
  },
  {
    type: 'author_bio',
    label: 'Author bio',
    description: 'Author card.',
    group: 'Blog',
    icon: '◎',
    create: (language) => createBlogBlock('author_bio', {}, language),
  },
  {
    type: 'related_posts',
    label: 'Related posts',
    description: 'Placeholder for related reading.',
    group: 'Blog',
    icon: '⇄',
    create: (language) => createBlogBlock('related_posts', {}, language),
  },
  {
    type: 'cta',
    label: 'CTA section',
    description: 'Promotional call-to-action.',
    group: 'Blog',
    icon: '★',
    create: (language) => createBlogBlock('cta', {}, language),
  },
];

const TEMPLATES: TemplateDefinition[] = [
  {
    label: 'Article intro',
    description: 'Opening heading, summary, and first paragraph.',
    blocks: () => [
      createBlogBlock('heading', { text: 'Why this topic matters', level: 2 }),
      createBlogBlock('paragraph', {
        text: 'Use this opening section to set context and tell readers what they will learn.',
      }),
    ],
  },
  {
    label: 'Image story block',
    description: 'Large image with caption and supporting text.',
    blocks: () => [
      createBlogBlock('image', {
        caption: 'Add a short caption that explains the image.',
      }),
      createBlogBlock('paragraph', {
        text: 'Explain what the reader should notice in this image.',
      }),
    ],
  },
  {
    label: 'Step-by-step section',
    description: 'Heading and numbered process.',
    blocks: () => [
      createBlogBlock('heading', { text: 'How to do it', level: 2 }),
      createBlogBlock('list', {
        style: 'numbered',
        items: [
          'Start with the goal',
          'Follow the main steps',
          'Check the final result',
        ],
      }),
    ],
  },
  {
    label: 'Pros and cons',
    description: 'Two-column comparison.',
    blocks: () => [
      createBlogBlock('columns', {
        columns: [
          { heading: 'Pros', text: 'Add the benefits here.' },
          { heading: 'Cons', text: 'Add the trade-offs here.' },
        ],
      }),
    ],
  },
  {
    label: 'FAQ section',
    description: 'Common questions and answers.',
    blocks: () => [
      createBlogBlock('heading', {
        text: 'Frequently asked questions',
        level: 2,
      }),
      createBlogBlock('columns', {
        columns: [
          { heading: 'Question one', text: 'Answer the first question.' },
          { heading: 'Question two', text: 'Answer the second question.' },
        ],
      }),
    ],
  },
  {
    label: 'Call to action',
    description: 'A focused CTA with a button.',
    blocks: () => [createBlogBlock('cta')],
  },
  {
    label: 'Video section',
    description: 'Embed and caption.',
    blocks: () => [
      createBlogBlock('heading', { text: 'Watch the walkthrough', level: 2 }),
      createBlogBlock('embed', {
        provider: 'youtube',
        caption: 'Add a short note about the video.',
      }),
    ],
  },
  {
    label: 'Final thoughts',
    description: 'Closing heading and summary.',
    blocks: () => [
      createBlogBlock('heading', { text: 'Final thoughts', level: 2 }),
      createBlogBlock('paragraph', {
        text: 'Wrap up the main idea and give readers one clear next step.',
      }),
    ],
  },
];

export function createBlogBlock<T extends BlogContentBlock['type']>(
  type: T,
  overrides: Partial<Extract<BlogContentBlock, { type: T }>> = {},
  language: AdminLanguage = 'en'
): Extract<BlogContentBlock, { type: T }> {
  const id = `post-block-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const base: BlogContentBlock = (() => {
    switch (type) {
      case 'paragraph':
        return { id, type, text: 'Write your paragraph here.' };
      case 'heading':
        return { id, type, text: 'Section heading', level: 2 };
      case 'list':
        return {
          id,
          type,
          style: 'bullet',
          items: ['First item', 'Second item', 'Third item'],
        };
      case 'quote':
        return {
          id,
          type,
          text: 'Add a memorable quote here.',
          variant: 'quote',
        };
      case 'code':
        return { id, type, code: 'const example = true;' };
      case 'image':
        return { id, type, url: '', alt: '', caption: '' };
      case 'gallery':
        return { id, type, images: [] };
      case 'embed':
        return { id, type, provider: 'auto', url: '', caption: '' };
      case 'media_text':
        return {
          id,
          type,
          imageUrl: '',
          heading: 'Media and text',
          text: 'Describe the image or idea here.',
          imageSide: 'left',
        };
      case 'button':
        return { id, type, text: 'Read more', url: '#', align: 'left' };
      case 'divider':
        return { id, type };
      case 'spacer':
        return { id, type, height: 48 };
      case 'columns':
        return {
          id,
          type,
          columns: [
            { heading: 'First column', text: 'Add text here.' },
            { heading: 'Second column', text: 'Add text here.' },
          ],
        };
      case 'toc':
        return { id, type, title: 'In this article' };
      case 'author_bio':
        return { id, type, name: '', bio: 'Add a short author bio.' };
      case 'related_posts':
        return { id, type, title: 'Related reading' };
      case 'cta':
        return {
          id,
          type,
          heading: 'Ready to take the next step?',
          text: 'Invite readers to do something useful next.',
          buttonText: 'Get started',
          buttonUrl: '#',
        };
      case 'rich_text':
        return { id, type, html: '' };
    }
  })();

  return { ...localizeSampleData(base, language), ...overrides } as Extract<
    BlogContentBlock,
    { type: T }
  >;
}

function getPostBlocks(data: Record<string, any>): BlogContentBlock[] {
  if (Array.isArray(data.content_blocks)) {
    const blocks = data.content_blocks.filter(isBlogBlock);
    if (blocks.length > 0) return blocks;
  }
  if (typeof data.content_blocks === 'string') {
    try {
      const parsed = JSON.parse(data.content_blocks);
      if (Array.isArray(parsed)) {
        const blocks = parsed.filter(isBlogBlock);
        if (blocks.length > 0) return blocks;
      }
    } catch {
      // Fall through to legacy content.
    }
  }
  if (typeof data.content === 'string' && data.content.trim()) {
    return [createBlogBlock('rich_text', { html: data.content })];
  }
  return [];
}

function isBlogBlock(value: any): value is BlogContentBlock {
  return (
    value &&
    typeof value === 'object' &&
    typeof value.id === 'string' &&
    typeof value.type === 'string'
  );
}

export function renderBlogBlocksToHtml(
  blocks: BlogContentBlock[],
  postData: Record<string, any> = {}
): string {
  return blocks.map((block) => renderBlockToHtml(block, postData)).join('\n');
}

function renderBlockToHtml(
  block: BlogContentBlock,
  postData: Record<string, any>
): string {
  switch (block.type) {
    case 'paragraph':
      return `<p class="${alignClass(block.align)}"${styleAttr(block.style)}>${escapeHtml(block.text)}</p>`;
    case 'heading': {
      const level = block.level || 2;
      return `<h${level} class="${alignClass(block.align)}"${styleAttr(block.style)}>${escapeHtml(block.text)}</h${level}>`;
    }
    case 'list': {
      const tag = block.style === 'numbered' ? 'ol' : 'ul';
      const items = block.items
        .filter(Boolean)
        .map(
          (item) =>
            `<li${block.style === 'check' ? ' data-list="unchecked"' : ''}>${escapeHtml(item)}</li>`
        )
        .join('');
      return `<${tag}${styleAttr(block.textStyle)}>${items}</${tag}>`;
    }
    case 'quote':
      return `<blockquote class="${block.variant === 'pull' ? 'blog-pullquote' : ''}"${styleAttr(block.style)}>${escapeHtml(block.text)}${block.citation ? `<cite>${escapeHtml(block.citation)}</cite>` : ''}</blockquote>`;
    case 'code':
      return `<pre><code>${escapeHtml(block.code)}</code></pre>`;
    case 'image':
      return `<figure>${block.url ? `<img src="${escapeAttr(block.url)}" alt="${escapeAttr(block.alt || '')}">` : '<div class="blog-image-placeholder">Image</div>'}${block.caption ? `<figcaption>${escapeHtml(block.caption)}</figcaption>` : ''}</figure>`;
    case 'gallery':
      return `<div class="blog-gallery">${block.images.map((image) => `<img src="${escapeAttr(image.url)}" alt="${escapeAttr(image.alt || '')}">`).join('')}</div>`;
    case 'embed': {
      const embed = renderEmbed(block);
      return `<figure class="blog-embed">${embed}${block.caption ? `<figcaption>${escapeHtml(block.caption)}</figcaption>` : ''}</figure>`;
    }
    case 'media_text':
      return `<section class="blog-media-text blog-media-text--${block.imageSide || 'left'}">${block.imageUrl ? `<img src="${escapeAttr(block.imageUrl)}" alt="">` : '<div class="blog-image-placeholder">Image</div>'}<div>${block.heading ? `<h3>${escapeHtml(block.heading)}</h3>` : ''}<p>${escapeHtml(block.text)}</p></div></section>`;
    case 'button':
      return `<p class="${alignClass(block.align)}"><a class="blog-button" href="${escapeAttr(block.url)}">${escapeHtml(block.text)}</a></p>`;
    case 'divider':
      return '<hr>';
    case 'spacer':
      return `<div style="height:${Math.max(16, Math.min(240, Number(block.height) || 48))}px"></div>`;
    case 'columns':
      return `<section class="blog-columns">${block.columns.map((column) => `<div>${column.heading ? `<h3>${escapeHtml(column.heading)}</h3>` : ''}<p>${escapeHtml(column.text)}</p></div>`).join('')}</section>`;
    case 'toc':
      return `<nav class="blog-table-of-contents"><strong>${escapeHtml(block.title || 'In this article')}</strong><p>Table of contents will be generated from headings.</p></nav>`;
    case 'author_bio':
      return `<section class="blog-author-bio">${block.imageUrl ? `<img src="${escapeAttr(block.imageUrl)}" alt="">` : ''}<div><strong>${escapeHtml(block.name || postData.author || 'Author')}</strong><p>${escapeHtml(block.bio || '')}</p></div></section>`;
    case 'related_posts':
      return `<section class="blog-related-posts"><h2>${escapeHtml(block.title || 'Related reading')}</h2><p>Related posts will appear here.</p></section>`;
    case 'cta':
      return `<section class="blog-cta"><h2>${escapeHtml(block.heading)}</h2><p>${escapeHtml(block.text)}</p>${block.buttonText ? `<a class="blog-button" href="${escapeAttr(block.buttonUrl || '#')}">${escapeHtml(block.buttonText)}</a>` : ''}</section>`;
    case 'rich_text':
      return block.html;
  }
}

function renderEmbed(
  block: Extract<BlogContentBlock, { type: 'embed' }>
): string {
  const url = block.url.trim();
  if (!url)
    return '<div class="blog-embed-placeholder">Paste an embed URL</div>';

  const provider =
    block.provider === 'auto' ? detectEmbedProvider(url) : block.provider;
  if (!provider)
    return '<div class="blog-embed-placeholder">Enter a YouTube URL</div>';
  const embedUrl = getEmbedUrl(provider, url);
  if (!embedUrl)
    return '<div class="blog-embed-placeholder">Enter a valid YouTube URL</div>';
  if (provider === 'youtube') {
    return `<iframe class="blog-video-embed" src="${escapeAttr(embedUrl)}" frameborder="0" scrolling="no" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen loading="lazy"></iframe>`;
  }
  return '<div class="blog-embed-placeholder">Enter a YouTube URL</div>';
}

function detectEmbedProvider(
  url: string
): Exclude<EmbedProvider, 'auto'> | null {
  if (/youtu\.?be|youtube\.com/.test(url)) return 'youtube';
  return null;
}

function getEmbedUrl(provider: EmbedProvider, url: string): string {
  if (provider === 'youtube') {
    const id = url.match(/(?:v=|youtu\.be\/|embed\/)([A-Za-z0-9_-]+)/)?.[1];
    return id ? `https://www.youtube-nocookie.com/embed/${id}` : '';
  }
  return url;
}

function getBlockLabel(type: BlogContentBlock['type']): string {
  return (
    BLOCK_DEFINITIONS.find((block) => block.type === type)?.label ||
    formatFieldLabel(type)
  );
}

function textStyleToReactStyle(
  style?: TextStyle
): Record<string, string | number> | undefined {
  if (!style || Object.keys(style).length === 0) return undefined;
  const textDecoration = [
    style.underline && 'underline',
    style.strikethrough && 'line-through',
  ].filter(Boolean).join(' ');
  return {
    ...(style.fontSize ? { fontSize: `${style.fontSize}px` } : {}),
    ...(style.color ? { color: style.color } : {}),
    ...(style.backgroundColor
      ? { backgroundColor: style.backgroundColor }
      : {}),
    ...(style.bold ? { fontWeight: 700 } : {}),
    ...(style.italic ? { fontStyle: 'italic' } : {}),
    ...(textDecoration ? { textDecoration } : {}),
  };
}

function styleAttr(style?: TextStyle): string {
  if (!style || Object.keys(style).length === 0) return '';
  const textDecoration = [
    style.underline && 'underline',
    style.strikethrough && 'line-through',
  ].filter(Boolean).join(' ');
  const declarations = [
    style.fontSize ? `font-size: ${style.fontSize}px` : '',
    style.color ? `color: ${escapeAttr(style.color)}` : '',
    style.backgroundColor
      ? `background-color: ${escapeAttr(style.backgroundColor)}`
      : '',
    style.bold ? 'font-weight: 700' : '',
    style.italic ? 'font-style: italic' : '',
    textDecoration ? `text-decoration: ${textDecoration}` : '',
  ]
    .filter(Boolean)
    .join('; ');

  return declarations ? ` style="${declarations}"` : '';
}

function alignClass(align?: TextAlign): string {
  return align && align !== 'left' ? `ql-align-${align}` : '';
}

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/`/g, '&#096;');
}

function formatFieldLabel(fieldName: string): string {
  return fieldName
    .replace(/[-_]/g, ' ')
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (str) => str.toUpperCase())
    .trim();
}
