import legacyShowcaseHtml from './blogShowcaseLegacy.html?raw';
import { localizeSampleData } from '../../utils/sampleContent';
import type { AdminLanguage } from '../../contexts/AdminPreferencesContext';
import { useI18n } from '../../i18n';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CollectionItem, collectionsApi, pluginsApi } from '../../api/client';
import BlogPostEditor, {
  BlogContentBlock,
  renderBlogBlocksToHtml,
} from './BlogPostEditor';
import DynamicForm from '../form/DynamicForm';
import './CollectionEditor.css';

interface ContentPresentation {
  singularLabel: string;
  pluralLabel: string;
  description: string;
  createLabel: string;
  primaryField: string;
  summaryField?: string;
  imageField?: string;
  statusField?: string;
  authorField?: string;
  updatedField?: string;
}

interface PluginTable {
  pluginId: string;
  pluginName: string;
  pluginIcon: string;
  tableName: string;
  schema: any;
  uiConfig?: any;
}

const BLOG_SCHEMA = {
  title: 'Blog Posts',
  type: 'object',
  properties: {
    title: { type: 'string', title: 'Title' },
    slug: { type: 'string', title: 'Slug' },
    excerpt: { type: 'string', title: 'Excerpt' },
    author: { type: 'string', title: 'Author' },
    author_id: { type: 'string', title: 'Author profile' },
    tags: { type: 'string', title: 'Tags' },
    reading_time: { type: 'integer', title: 'Reading time' },
    featured_image: { type: 'string', title: 'Featured image' },
    content_blocks: { type: 'array', title: 'Content blocks' },
    content: { type: 'string', title: 'Content' },
    status: { type: 'string', title: 'Status' },
  },
  required: ['title', 'content'],
  order: [
    'title',
    'slug',
    'excerpt',
    'author_id',
    'author',
    'tags',
    'reading_time',
    'featured_image',
    'content_blocks',
    'content',
    'status',
  ],
  'x-editor': {
    singular_label: 'Post',
    plural_label: 'Blog posts',
    description: 'Create and manage articles published on your website.',
    create_label: 'New post',
    primary_field: 'title',
    summary_field: 'excerpt',
    image_field: 'featured_image',
    status_field: 'status',
    author_field: 'author',
  },
};

const BLOG_SHOWCASE_BLOCKS: BlogContentBlock[] = [
  {
    id: 'showcase-intro',
    type: 'paragraph',
    text: 'A friendly tour of the blocks, templates, media tools, and post settings available in your new blog editor.',
    align: 'center',
    style: { fontSize: 20, color: '#475569' },
  },
  {
    id: 'showcase-welcome',
    type: 'paragraph',
    text: 'This sample post is built from content blocks. Click any section in the canvas to edit it, then use the settings sidebar to adjust the selected block.',
  },
  {
    id: 'showcase-heading-tools',
    type: 'heading',
    level: 2,
    text: 'Shape your story with blocks',
    style: { bold: true },
  },
  {
    id: 'showcase-text-options',
    type: 'paragraph',
    text: 'Text blocks support alignment, size, color, highlight, bold, italic, and underline controls from the block settings panel.',
    style: { fontSize: 18, backgroundColor: '#fef3c7' },
  },
  {
    id: 'showcase-quote',
    type: 'quote',
    variant: 'pull',
    text: 'Good formatting should help the reader understand the story, not compete with it.',
    citation: 'Your Editorial Team',
    style: { fontSize: 24, italic: true },
  },
  {
    id: 'showcase-organize',
    type: 'heading',
    level: 2,
    text: 'Organize information clearly',
  },
  {
    id: 'showcase-list',
    type: 'list',
    style: 'check',
    items: [
      'Introduce the topic',
      'Explain why it matters',
      'Give the reader a useful takeaway',
    ],
  },
  {
    id: 'showcase-image',
    type: 'image',
    url: '/themes/default/assets/images/blog-editor-showcase.svg',
    alt: 'A colorful editorial workspace with text, image, quote, and code cards',
    caption: 'Images can be placed wherever they best support the story.',
  },
  {
    id: 'showcase-media-text',
    type: 'media_text',
    imageUrl: '/themes/default/assets/images/blog-editor-showcase.svg',
    heading: 'Mix words and visuals',
    text: 'Use a media and text block when an image needs a little explanation beside it.',
    imageSide: 'left',
  },
  {
    id: 'showcase-embed-heading',
    type: 'heading',
    level: 2,
    text: 'Use one flexible embed block',
  },
  {
    id: 'showcase-embed',
    type: 'embed',
    provider: 'youtube',
    url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    caption:
      'The same Embed block can handle YouTube, Vimeo, Spotify, X, and generic URLs.',
  },
  {
    id: 'showcase-code',
    type: 'code',
    code: 'const post = {\n  title: "A story worth sharing",\n  status: "published"\n};',
  },
  {
    id: 'showcase-columns',
    type: 'columns',
    columns: [
      {
        heading: 'Blocks',
        text: 'Use blocks for individual pieces of content.',
      },
      {
        heading: 'Templates',
        text: 'Use templates for ready-made article sections.',
      },
    ],
  },
  {
    id: 'showcase-cta',
    type: 'cta',
    heading: 'Your turn',
    text: 'Duplicate this sample or edit it into your first real post.',
    buttonText: 'Start writing',
    buttonUrl: '#',
  },
];

export const BLOG_SHOWCASE_POST = {
  title: 'Everything You Can Create with the Blog Editor',
  slug: 'blog-editor-showcase',
  content_blocks: BLOG_SHOWCASE_BLOCKS,
  content: renderBlogBlocksToHtml(BLOG_SHOWCASE_BLOCKS, {}),
  excerpt:
    'Explore blocks, templates, media, embeds, text styling, and publishing controls in one editable sample post.',
  author: 'Your Editorial Team',
  tags: 'Getting Started, Editor Guide, Inspiration',
  reading_time: 6,
  featured_image: '/themes/default/assets/images/blog-editor-showcase.svg',
  status: 'published',
};

export function createBlogShowcasePost(language: AdminLanguage) {
  const post = localizeSampleData(BLOG_SHOWCASE_POST, language);
  return {
    ...post,
    content: renderBlogBlocksToHtml(post.content_blocks, post),
  };
}

function normalizedSampleJson(value: unknown): string {
  const sort = (entry: any): any =>
    Array.isArray(entry)
      ? entry.map(sort)
      : entry && typeof entry === 'object'
        ? Object.fromEntries(
            Object.keys(entry)
              .sort()
              .map((key) => [key, sort(entry[key])])
          )
        : entry;
  return JSON.stringify(sort(value));
}

/** Recognize only the unchanged bundled example, including its legacy HTML. */
export function isPristineBlogShowcase(data: Record<string, any>): boolean {
  const { content, content_blocks, ...fields } = BLOG_SHOWCASE_POST;
  if (!Object.entries(fields).every(([key, value]) => data[key] === value))
    return false;
  // PostgreSQL applies these blog-core schema defaults to freshly seeded records.
  const seedDefaults: Record<string, unknown> = {
    seo_index: true,
    seo_follow: true,
    include_in_sitemap: true,
  };
  const knownFields = new Set([
    ...Object.keys(BLOG_SHOWCASE_POST),
    'id',
    'created_at',
    'updated_at',
    'published_at',
  ]);
  if (
    Object.entries(data).some(
      ([key, value]) =>
        !knownFields.has(key) &&
        value !== seedDefaults[key] &&
        value !== null &&
        value !== undefined &&
        value !== ''
    )
  )
    return false;
  let blocks = data.content_blocks;
  if (typeof blocks === 'string') {
    try {
      blocks = JSON.parse(blocks);
    } catch {
      return false;
    }
  }
  return (
    normalizedSampleJson(blocks) === normalizedSampleJson(content_blocks) &&
    (data.content === content || data.content === legacyShowcaseHtml)
  );
}

/** Display projection only. Applying it never writes to the collection. */
export function localizePristineBlogShowcase(
  item: CollectionItem,
  language: AdminLanguage
): CollectionItem {
  if (language !== 'pl' || !isPristineBlogShowcase(item.data)) return item;
  return {
    ...item,
    data: { ...item.data, ...createBlogShowcasePost(language) },
  };
}

export default function CollectionEditor() {
  const { text, language } = useI18n();
  const [pluginTables, setPluginTables] = useState<PluginTable[]>([]);
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [items, setItems] = useState<CollectionItem[]>([]);
  const [authorProfiles, setAuthorProfiles] = useState<CollectionItem[]>([]);
  const [editingItem, setEditingItem] = useState<CollectionItem | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [newItemData, setNewItemData] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [validationErrors, setValidationErrors] = useState<
    Record<string, string>
  >({});
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [customContentName, setCustomContentName] = useState('');
  const [creatingContentType, setCreatingContentType] = useState(false);
  const [seoPluginEnabled, setSeoPluginEnabled] = useState(false);

  const currentTable = pluginTables.find(
    (table) => table.tableName === selectedTable
  );
  const presentation = getContentPresentation(currentTable);
  const editorOpen = Boolean(editingItem || isCreating);
  const hasMultipleContentTypes = pluginTables.length > 1;

  const validateData = (
    data: Record<string, any>,
    schema: any
  ): Record<string, string> => {
    const errors: Record<string, string> = {};
    const required = schema?.required || [];
    const properties = schema?.properties || {};

    for (const fieldName of required) {
      const value = data[fieldName];
      const fieldSchema = properties[fieldName];
      const fieldTitle = fieldSchema?.title || formatFieldLabel(fieldName);

      if (
        value === undefined ||
        value === null ||
        (typeof value === 'string' && value.trim() === '')
      ) {
        errors[fieldName] = text('{field} is required', {
          field: text(fieldTitle),
        });
      }
    }

    return errors;
  };

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const pluginsData = await pluginsApi.list();
        setSeoPluginEnabled(
          pluginsData.some(
            (plugin) =>
              plugin.id === 'seo' &&
              plugin.installed === true &&
              plugin.enabled === true
          )
        );
        const tables: PluginTable[] = [];

        for (const plugin of pluginsData) {
          if (plugin.capabilities?.db && plugin.capabilities.db.length > 0) {
            for (const tableName of plugin.capabilities.db) {
              const tableSchema = plugin.metadata?.table_schemas?.[tableName];
              const tableUiConfig =
                plugin.metadata?.table_ui_config?.[tableName];

              if (tableSchema) {
                tables.push({
                  pluginId: plugin.id,
                  pluginName: plugin.name,
                  pluginIcon: plugin.metadata?.icon || '📦',
                  tableName,
                  schema: tableSchema,
                  uiConfig: tableUiConfig,
                });
              }
            }
          }
        }

        const collectionNames = await collectionsApi.list();
        for (const name of collectionNames) {
          if (tables.some((table) => table.tableName === name)) continue;
          const collection = await collectionsApi.get(name);
          tables.push({
            pluginId: 'custom',
            pluginName: 'Custom content',
            pluginIcon: name === 'blog_posts' ? '✍️' : '📄',
            tableName: name,
            schema: collection.schema,
          });
        }

        if (tables.some((table) => table.tableName === 'blog_authors')) {
          setAuthorProfiles(await collectionsApi.listItems('blog_authors'));
        }

        if (!tables.some((table) => table.tableName === 'blog_posts')) {
          await collectionsApi.create('blog_posts', BLOG_SCHEMA);
          tables.unshift({
            pluginId: 'default',
            pluginName: 'Built in',
            pluginIcon: '✍️',
            tableName: 'blog_posts',
            schema: BLOG_SCHEMA,
          });
        }

        const defaultBlog = tables.find(
          (table) =>
            table.tableName === 'blog_posts' &&
            (table.pluginId === 'custom' || table.pluginId === 'default')
        );
        if (defaultBlog) {
          const blogItems = await collectionsApi.listItems('blog_posts');
          if (blogItems.length === 0) {
            await collectionsApi.createItem('blog_posts', {
              id: 'blog-editor-showcase',
              data: createBlogShowcasePost(language),
            });
          }
        }

        tables.sort((a, b) =>
          a.tableName === 'blog_posts'
            ? -1
            : b.tableName === 'blog_posts'
              ? 1
              : 0
        );
        setPluginTables(tables);
        setSelectedTable('blog_posts');
      } catch (err) {
        setError('Unable to load content');
        console.error(err);
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, []);

  const createCustomContent = async () => {
    const label = customContentName.trim();
    if (!label) return;
    const tableName = slugify(label).replace(/-/g, '_');
    if (!tableName) return;

    const schema = {
      title: label,
      type: 'object',
      properties: {
        title: { type: 'string', title: 'Title' },
        description: { type: 'string', title: 'Description' },
      },
      required: ['title'],
      order: ['title', 'description'],
      'x-editor': {
        singular_label: label.replace(/s$/i, ''),
        plural_label: label,
        description: `Manage ${label.toLowerCase()} used across your website.`,
        create_label: `New ${label.replace(/s$/i, '').toLowerCase()}`,
        primary_field: 'title',
        summary_field: 'description',
      },
    };

    try {
      setCreatingContentType(true);
      setError(null);
      await collectionsApi.create(tableName, schema);
      const table: PluginTable = {
        pluginId: 'custom',
        pluginName: 'Custom content',
        pluginIcon: '📄',
        tableName,
        schema,
      };
      setPluginTables((current) => [...current, table]);
      setSelectedTable(tableName);
      setCustomContentName('');
      setShowAdvanced(false);
    } catch (err) {
      setError('Unable to create this content type. Try a different name.');
      console.error(err);
    } finally {
      setCreatingContentType(false);
    }
  };

  const refreshItems = useCallback(async () => {
    if (!selectedTable) return;
    const itemsData = await collectionsApi.listItems(selectedTable);
    setItems(itemsData);
  }, [selectedTable]);

  useEffect(() => {
    async function loadItems() {
      if (!selectedTable) return;

      try {
        setLoading(true);
        setError(null);
        try {
          await refreshItems();
        } catch {
          setItems([]);
        }
      } finally {
        setLoading(false);
      }
    }

    loadItems();
  }, [refreshItems, selectedTable]);

  const openCreateEditor = () => {
    const initialData = presentation.statusField
      ? { [presentation.statusField]: 'draft' }
      : {};
    setNewItemData(
      selectedTable === 'blog_posts'
        ? { ...initialData, title: '', content: '', content_blocks: [] }
        : initialData
    );
    setEditingItem(null);
    setIsCreating(true);
    setValidationErrors({});
    setError(null);
  };

  const closeEditor = () => {
    setEditingItem(null);
    setIsCreating(false);
    setValidationErrors({});
    setError(null);
  };

  const handleCreateItem = useCallback(
    async (dataOverride?: Record<string, any>, stayOpen = false) => {
      if (!selectedTable || !currentTable?.schema) return;

      const itemData = prepareCollectionItemData(
        selectedTable,
        dataOverride || newItemData,
        items
      );
      const errors = validateData(itemData, currentTable.schema);
      setValidationErrors(errors);

      if (Object.keys(errors).length > 0) {
        setError('Please complete the required details.');
        return false;
      }

      try {
        const id = `item-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
        await collectionsApi.createItem(selectedTable, { id, data: itemData });
        await refreshItems();
        if (stayOpen) {
          setEditingItem({ id, data: itemData });
          setNewItemData({});
          setIsCreating(false);
          setError(null);
        } else {
          closeEditor();
        }
        return true;
      } catch (err) {
        setError('Unable to create this item.');
        console.error(err);
        return false;
      }
    },
    [
      currentTable,
      items,
      newItemData,
      presentation.singularLabel,
      refreshItems,
      selectedTable,
    ]
  );

  const handleUpdateItem = useCallback(
    async (dataOverride?: Record<string, any>, stayOpen = false) => {
      if (!selectedTable || !editingItem || !currentTable?.schema) return;

      const itemData = prepareCollectionItemData(
        selectedTable,
        dataOverride || editingItem.data,
        items,
        editingItem.id
      );
      const errors = validateData(itemData, currentTable.schema);
      setValidationErrors(errors);

      if (Object.keys(errors).length > 0) {
        setError('Please complete the required details.');
        return false;
      }

      try {
        await collectionsApi.updateItem(
          selectedTable,
          editingItem.id,
          itemData
        );
        await refreshItems();
        if (stayOpen) {
          setEditingItem({ ...editingItem, data: itemData });
          setError(null);
        } else {
          closeEditor();
        }
        return true;
      } catch (err) {
        setError('Unable to save this item.');
        console.error(err);
        return false;
      }
    },
    [
      currentTable,
      editingItem,
      items,
      presentation.singularLabel,
      refreshItems,
      selectedTable,
    ]
  );

  const handleDeleteItem = useCallback(
    async (item: CollectionItem) => {
      if (!selectedTable) return;

      const itemName = getItemDisplayName(
        item,
        presentation,
        text('Untitled item')
      );
      if (
        !confirm(
          text('Delete “{name}”? This cannot be undone.', { name: itemName })
        )
      )
        return;

      try {
        await collectionsApi.deleteItem(selectedTable, item.id);
        await refreshItems();
        if (editingItem?.id === item.id) closeEditor();
      } catch (err) {
        setError('Unable to delete this item.');
        console.error(err);
      }
    },
    [editingItem?.id, presentation, refreshItems, selectedTable, text]
  );

  // Keep API records unchanged; an editor receives this clone only when opened.
  // Its active draft then remains in state when the interface language changes.
  const displayedItems = useMemo(
    () =>
      selectedTable === 'blog_posts'
        ? items.map((item) => localizePristineBlogShowcase(item, language))
        : items,
    [items, language, selectedTable]
  );

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return displayedItems.filter((item) => {
      const data = item.data;
      const matchesStatus =
        statusFilter === 'all' ||
        !presentation.statusField ||
        String(data[presentation.statusField] || 'draft') === statusFilter;
      if (!matchesStatus) return false;
      if (!query) return true;

      return (
        getItemDisplayName(item, presentation, text('Untitled item'))
          .toLowerCase()
          .includes(query) ||
        getItemPreview(item, presentation).toLowerCase().includes(query) ||
        String(data[presentation.authorField || 'author'] || '')
          .toLowerCase()
          .includes(query)
      );
    });
  }, [displayedItems, presentation, searchQuery, statusFilter, text]);

  const generateUiConfig = (schema: any) => {
    if (!schema?.properties) return {};

    const properties = schema.properties;
    const order = schema.order || Object.keys(properties);
    const fields: Record<string, any> = {};
    const groups: Record<string, any> = {};
    const editorConfig = schema['x-editor'] || {};

    for (const [key, prop] of Object.entries(properties) as [string, any][]) {
      fields[key] = {
        label: prop.title || formatFieldLabel(key),
        placeholder: prop.description || '',
      };

      if (
        key.includes('content') ||
        key.includes('description') ||
        key.includes('body')
      ) {
        fields[key].type = 'richtext';
      } else if (key === 'bio' || key.includes('summary')) {
        fields[key].type = 'textarea';
      } else if (key.includes('color')) {
        fields[key].type = 'color';
      } else if (prop.format === 'date' || prop.format === 'date-time') {
        fields[key].type = 'date';
      }
    }

    if (
      Array.isArray(editorConfig.additional_fields) &&
      editorConfig.additional_fields.length > 0
    ) {
      groups.additionalDetails = {
        label: editorConfig.additional_fields_label || 'Additional details',
        fields: editorConfig.additional_fields,
        collapsible: true,
        defaultOpen: false,
      };
    }

    return { order, fields, groups };
  };

  if (loading && !selectedTable) {
    return (
      <div className="collection-editor">
        <div className="collection-loading">
          <div className="loading-spinner" />
          <p>{text('Loading content...')}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`collection-editor ${editorOpen || !hasMultipleContentTypes ? 'collection-editor--single' : ''}`}
    >
      {!editorOpen && hasMultipleContentTypes && (
        <aside className="collection-sidebar">
          <div className="collection-sidebar-heading">
            <span className="collection-sidebar-eyebrow">
              {text('Website content')}
            </span>
            <h2 className="sidebar-title">{text('Content')}</h2>
            <p>{text('Choose what you want to create or update.')}</p>
          </div>

          {pluginTables.length === 0 ? (
            <div className="sidebar-empty">
              <p>{text('No content types are available yet.')}</p>
              <p className="sidebar-hint">
                {text('Install a content plugin to get started.')}
              </p>
            </div>
          ) : (
            <nav className="table-list" aria-label={text('Content types')}>
              {pluginTables.map((table) => {
                const tablePresentation = getContentPresentation(table);
                return (
                  <button
                    key={table.tableName}
                    className={`table-item ${selectedTable === table.tableName ? 'table-item--active' : ''}`}
                    onClick={() => {
                      setSelectedTable(table.tableName);
                      setSearchQuery('');
                      setStatusFilter('all');
                      closeEditor();
                    }}
                  >
                    <span className="table-icon">{table.pluginIcon}</span>
                    <div className="table-info">
                      <span className="table-name">
                        {text(tablePresentation.pluralLabel)}
                      </span>
                      <span className="table-plugin">
                        {text(tablePresentation.description)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </nav>
          )}
        </aside>
      )}

      <main className="collection-main">
        {!editorOpen && (
          <div className="content-type-toolbar">
            <div>
              <span className="collection-sidebar-eyebrow">
                {text('Website content')}
              </span>
              <h1>{text('Content')}</h1>
            </div>
            <button
              type="button"
              className="ui-button ui-button--secondary"
              onClick={() => setShowAdvanced((visible) => !visible)}
              aria-expanded={showAdvanced}
            >
              {text('Advanced: custom content')}
            </button>
          </div>
        )}
        {!editorOpen && showAdvanced && (
          <div className="custom-content-panel">
            <div>
              <strong>{text('Create custom content')}</strong>
              <p>
                {text(
                  'Add a reusable content type with title and description fields.'
                )}
              </p>
            </div>
            <div className="custom-content-form">
              <input
                className="search-input"
                value={customContentName}
                onChange={(event) => setCustomContentName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void createCustomContent();
                }}
                placeholder={text('e.g. Team members')}
                aria-label={text('Custom content type name')}
                autoFocus
              />
              <button
                className="ui-button ui-button--primary"
                disabled={!customContentName.trim() || creatingContentType}
                onClick={() => void createCustomContent()}
              >
                {creatingContentType
                  ? text('Creating…')
                  : text('Create content type')}
              </button>
            </div>
          </div>
        )}
        {!selectedTable ? (
          <div className="collection-empty-state">
            <div className="empty-icon">✍️</div>
            <h3>{text('Choose a content type')}</h3>
            <p>{text('Select something from the list to view and edit it.')}</p>
          </div>
        ) : editorOpen ? (
          <>
            {selectedTable === 'blog_posts' ? (
              <BlogPostEditor
                key={
                  isCreating
                    ? 'new-blog-post'
                    : editingItem?.id || 'unknown-blog-post'
                }
                item={editingItem}
                availablePosts={displayedItems}
                availableAuthors={authorProfiles}
                onCreateAuthor={async (data) => {
                  const id = `item-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
                  await collectionsApi.createItem('blog_authors', { id, data });
                  const item = { id, data };
                  setAuthorProfiles((profiles) => [...profiles, item]);
                  return item;
                }}
                data={isCreating ? newItemData : editingItem?.data || {}}
                isCreating={isCreating}
                error={error ? text(error) : null}
                validationErrors={validationErrors}
                seoPluginEnabled={seoPluginEnabled}
                onBack={closeEditor}
                onCancel={closeEditor}
                onSave={(dataOverride, options) =>
                  isCreating
                    ? handleCreateItem(dataOverride, options?.stayOpen)
                    : handleUpdateItem(dataOverride, options?.stayOpen)
                }
                onChange={(data) => {
                  if (isCreating) {
                    setNewItemData(data);
                  } else if (editingItem) {
                    setEditingItem({ ...editingItem, data });
                  }
                  if (Object.keys(validationErrors).length > 0)
                    setValidationErrors({});
                  if (error) setError(null);
                }}
              />
            ) : (
              <>
                <div className="collection-header collection-header--editor">
                  <div className="header-left">
                    <button
                      type="button"
                      className="editor-back"
                      onClick={closeEditor}
                    >
                      <span aria-hidden="true">←</span>
                      {text('Back to content')}
                    </button>
                  </div>
                </div>

                {error && (
                  <div className="collection-error">
                    <span>⚠️</span> {text(error)}
                    <button
                      onClick={() => setError(null)}
                      aria-label={text('Dismiss error')}
                    >
                      ×
                    </button>
                  </div>
                )}

                <div className="collection-content collection-content--editor">
                  <div className="editor-panel editor-panel--full">
                    <div className="editor-form editor-form-card">
                      <div className="editor-form-heading">
                        <span className="editor-form-icon" aria-hidden="true">
                          {selectedTable === 'blog_authors'
                            ? '✍️'
                            : currentTable?.pluginIcon || '📄'}
                        </span>
                        <div>
                          <h2>
                            {isCreating
                              ? text(presentation.createLabel)
                              : text('Edit item')}
                          </h2>
                          <p>{text(presentation.description)}</p>
                        </div>
                      </div>
                      <DynamicForm
                        key={
                          isCreating ? 'new-item' : editingItem?.id || 'unknown'
                        }
                        schema={currentTable?.schema}
                        uiConfig={
                          currentTable?.uiConfig ||
                          generateUiConfig(currentTable?.schema)
                        }
                        data={
                          isCreating ? newItemData : editingItem?.data || {}
                        }
                        onChange={(data) => {
                          if (isCreating) {
                            setNewItemData(data);
                          } else if (editingItem) {
                            setEditingItem({ ...editingItem, data });
                          }
                          if (Object.keys(validationErrors).length > 0)
                            setValidationErrors({});
                          if (error) setError(null);
                        }}
                        validationErrors={validationErrors}
                      />
                    </div>

                    <div className="editor-actions">
                      <button
                        className="ui-button ui-button--secondary"
                        onClick={closeEditor}
                      >
                        {text('Cancel')}
                      </button>
                      <button
                        className="ui-button ui-button--primary"
                        onClick={() => {
                          void (isCreating
                            ? handleCreateItem()
                            : handleUpdateItem());
                        }}
                      >
                        {text(
                          getSaveLabel(
                            isCreating ? newItemData : editingItem?.data || {},
                            presentation,
                            isCreating
                          )
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <header className="collection-header">
              <div className="header-left">
                {hasMultipleContentTypes && (
                  <span className="collection-header-eyebrow">
                    {text('Content')}
                  </span>
                )}
                <h1 className="collection-title">
                  <span className="title-icon">
                    {currentTable?.pluginIcon || '📂'}
                  </span>
                  {text(presentation.pluralLabel)}
                </h1>
                <p className="collection-description">
                  {text(presentation.description)}
                </p>
              </div>
              <div className="header-actions">
                <div className="search-box">
                  <input
                    type="text"
                    placeholder={text('Search content…')}
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    className="search-input"
                  />
                  {searchQuery && (
                    <button
                      className="search-clear"
                      onClick={() => setSearchQuery('')}
                      aria-label={text('Clear search')}
                    >
                      ×
                    </button>
                  )}
                </div>
                {presentation.statusField && (
                  <select
                    className="status-filter"
                    value={statusFilter}
                    onChange={(event) => setStatusFilter(event.target.value)}
                    aria-label={text('Filter by publishing status')}
                  >
                    <option value="all">{text('All statuses')}</option>
                    <option value="draft">{text('Drafts')}</option>
                    <option value="scheduled">{text('Scheduled')}</option>
                    <option value="published">{text('Published')}</option>
                    <option value="archived">{text('Archived')}</option>
                  </select>
                )}
                <button
                  className="ui-button ui-button--primary"
                  onClick={openCreateEditor}
                >
                  <span aria-hidden="true">+</span>{' '}
                  {text(presentation.createLabel)}
                </button>
              </div>
            </header>

            {error && (
              <div className="collection-error">
                <span>⚠️</span> {text(error)}
                <button
                  onClick={() => setError(null)}
                  aria-label={text('Dismiss error')}
                >
                  ×
                </button>
              </div>
            )}

            <div className="collection-content">
              <div className="items-panel">
                {loading ? (
                  <div className="items-loading">
                    <div className="loading-spinner" />
                  </div>
                ) : filteredItems.length === 0 ? (
                  <div className="items-empty">
                    {searchQuery || statusFilter !== 'all' ? (
                      <>
                        <span className="empty-icon">🔍</span>
                        <p>{text('No matching items.')}</p>
                        <button
                          className="ui-button ui-button--secondary"
                          onClick={() => {
                            setSearchQuery('');
                            setStatusFilter('all');
                          }}
                        >
                          {text('Clear filters')}
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="empty-icon">✍️</span>
                        <p>{text('No items yet.')}</p>
                        <button
                          className="ui-button ui-button--secondary"
                          onClick={openCreateEditor}
                        >
                          {text('Create the first item')}
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="items-list">
                    {filteredItems.map((item) => {
                      const image = presentation.imageField
                        ? String(item.data[presentation.imageField] || '')
                        : '';
                      const status = presentation.statusField
                        ? String(item.data[presentation.statusField] || 'draft')
                        : '';
                      const author = presentation.authorField
                        ? String(item.data[presentation.authorField] || '')
                        : '';
                      const updated = presentation.updatedField
                        ? formatDate(
                            item.data[presentation.updatedField],
                            language
                          )
                        : '';

                      return (
                        <article
                          key={item.id}
                          className="item-card"
                          onClick={() => {
                            setEditingItem({ ...item });
                            setIsCreating(false);
                          }}
                        >
                          <div
                            className={`item-thumbnail ${image ? '' : 'item-thumbnail--empty'}`}
                          >
                            {image && (
                              <img
                                src={image}
                                alt=""
                                onError={(event) => {
                                  event.currentTarget.hidden = true;
                                  event.currentTarget.parentElement?.classList.add(
                                    'item-thumbnail--empty'
                                  );
                                }}
                              />
                            )}
                            <span
                              className="item-thumbnail-fallback"
                              aria-hidden="true"
                            >
                              {currentTable?.pluginIcon || '📄'}
                            </span>
                          </div>
                          <div className="item-content">
                            <div className="item-title-row">
                              <h3 className="item-title">
                                {getItemDisplayName(
                                  item,
                                  presentation,
                                  text('Untitled item')
                                )}
                              </h3>
                              {status && (
                                <span
                                  className={`status-badge status-badge--${status}`}
                                >
                                  {text(formatFieldLabel(status))}
                                </span>
                              )}
                            </div>
                            {getItemPreview(item, presentation) && (
                              <p className="item-preview">
                                {getItemPreview(item, presentation)}
                              </p>
                            )}
                            {(author || updated) && (
                              <div className="item-meta">
                                {author && (
                                  <span>
                                    {text('By')} {author}
                                  </span>
                                )}
                                {updated && (
                                  <span>
                                    {text('Updated')} {updated}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                          <div className="item-actions">
                            <button
                              className="btn-icon btn-edit"
                              onClick={(event) => {
                                event.stopPropagation();
                                setEditingItem({ ...item });
                                setIsCreating(false);
                              }}
                              aria-label={text('Edit {title}', {
                                title: getItemDisplayName(
                                  item,
                                  presentation,
                                  text('Untitled item')
                                ),
                              })}
                            >
                              <span aria-hidden="true">✏️</span>
                              <span>{text('Edit')}</span>
                            </button>
                            <button
                              className="btn-icon btn-delete"
                              onClick={(event) => {
                                event.stopPropagation();
                                void handleDeleteItem(item);
                              }}
                              aria-label={text('Delete {title}', {
                                title: getItemDisplayName(
                                  item,
                                  presentation,
                                  text('Untitled item')
                                ),
                              })}
                            >
                              <span aria-hidden="true">🗑️</span>
                              <span>{text('Delete')}</span>
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function getContentPresentation(table?: PluginTable): ContentPresentation {
  const schemaConfig = table?.schema?.['x-editor'] || {};
  const schemaTitle =
    table?.schema?.title || formatTableName(table?.tableName || 'Content');
  const isBlogPosts = table?.tableName === 'blog_posts';

  const fallback: ContentPresentation = isBlogPosts
    ? {
        singularLabel: 'Post',
        pluralLabel: 'Blog posts',
        description: 'Create and manage articles published on your website.',
        createLabel: 'New post',
        primaryField: 'title',
        summaryField: 'excerpt',
        imageField: 'featured_image',
        statusField: 'status',
        authorField: 'author',
        updatedField: 'updated_at',
      }
    : {
        singularLabel: 'Entry',
        pluralLabel: schemaTitle,
        description: 'Manage content used across your website.',
        createLabel: 'New entry',
        primaryField: 'title',
        summaryField: 'description',
        statusField: table?.schema?.properties?.status ? 'status' : undefined,
        updatedField: table?.schema?.properties?.updated_at
          ? 'updated_at'
          : undefined,
      };

  return {
    singularLabel: schemaConfig.singular_label || fallback.singularLabel,
    pluralLabel: schemaConfig.plural_label || fallback.pluralLabel,
    description: schemaConfig.description || fallback.description,
    createLabel: schemaConfig.create_label || fallback.createLabel,
    primaryField: schemaConfig.primary_field || fallback.primaryField,
    summaryField: schemaConfig.summary_field || fallback.summaryField,
    imageField: schemaConfig.image_field || fallback.imageField,
    statusField: schemaConfig.status_field || fallback.statusField,
    authorField: schemaConfig.author_field || fallback.authorField,
    updatedField: schemaConfig.updated_field || fallback.updatedField,
  };
}

function getItemDisplayName(
  item: CollectionItem,
  presentation: ContentPresentation,
  untitledLabel: string = 'Untitled item'
): string {
  const data = item.data;
  return String(
    data[presentation.primaryField] ||
      data.title ||
      data.name ||
      data.label ||
      data.slug ||
      untitledLabel
  );
}

function getItemPreview(
  item: CollectionItem,
  presentation: ContentPresentation
): string {
  const data = item.data;
  const preview =
    (presentation.summaryField ? data[presentation.summaryField] : undefined) ||
    data.excerpt ||
    data.description ||
    data.summary ||
    data.content ||
    '';

  if (typeof preview !== 'string') return '';
  const text = preview
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 150 ? `${text.substring(0, 150)}…` : text;
}

function getSaveLabel(
  data: Record<string, any>,
  presentation: ContentPresentation,
  isCreating: boolean
): string {
  if (!presentation.statusField)
    return isCreating ? 'Create item' : 'Save changes';
  const status = data[presentation.statusField] || 'draft';
  if (status === 'published')
    return isCreating ? 'Publish item' : 'Save published changes';
  return isCreating ? 'Save draft' : 'Save changes';
}

function prepareCollectionItemData(
  tableName: string,
  data: Record<string, any>,
  items: CollectionItem[],
  currentItemId?: string
): Record<string, any> {
  if (tableName !== 'blog_posts') return data;

  const nextData = { ...data };

  if (Array.isArray(nextData.content_blocks)) {
    nextData.content = renderBlogBlocksToHtml(
      nextData.content_blocks,
      nextData
    );
  }

  if (String(nextData.slug || '').trim()) return nextData;

  const baseSlug = slugify(String(nextData.title || '')) || 'post';
  const usedSlugs = new Set(
    items
      .filter((item) => item.id !== currentItemId)
      .map((item) => String(item.data.slug || '').trim())
      .filter(Boolean)
  );

  let slug = baseSlug;
  let suffix = 2;
  while (usedSlugs.has(slug)) {
    slug = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  return { ...nextData, slug };
}

function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function formatDate(value: any, language: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(language, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

function formatTableName(name: string): string {
  return name
    .replace(/[-_]/g, ' ')
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (str) => str.toUpperCase())
    .trim();
}

function formatFieldLabel(fieldName: string): string {
  return fieldName
    .replace(/[-_]/g, ' ')
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (str) => str.toUpperCase())
    .trim();
}
