import { localizeSampleData } from '../../utils/sampleContent';
import { initializeTemplateSiteElements } from '../../utils/templateSiteElements';
import type { AdminLanguage } from '../../contexts/AdminPreferencesContext';
import { useI18n } from '../../i18n';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable';
import SortablePageRow from './SortablePageRow';
import { Menu, MenuItem, MenuTrigger, Popover } from 'react-aria-components';
import {
  pagesApi,
  notFoundPageApi,
  templatesApi,
  Page,
  PageTemplateInfo,
  PageTemplate,
} from '../../api/client';
import { Button, ModalDialog, TextField } from '../ui';
import { useAuth } from '../../contexts/AuthContext';
import NotFoundPageCreateModal from './NotFoundPageCreateModal';
import { applyPageOrder, movePage } from './pageOrder';
import './PageList.css';

// These IDs and names identify the starter templates shipped with the default theme.
// A custom template with its own name remains authored content.
export function localizeBuiltInPageTemplate<T extends PageTemplate>(
  template: T,
  language: AdminLanguage
): T {
  const builtIn =
    (template.id === 'landing' && template.name === 'CMS Landing Page') ||
    (template.id === 'blog-page' && template.name === 'Blog Page');
  return builtIn ? localizeSampleData(template, language) : template;
}

export default function PageList() {
  const { text, language } = useI18n();
  const { user } = useAuth();
  const [pages, setPages] = useState<Page[]>([]);
  const [loading, setLoading] = useState(true);
  const [orderSaving, setOrderSaving] = useState(false);
  const [orderLoaded, setOrderLoaded] = useState(false);
  const [orderMessage, setOrderMessage] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showNotFoundModal, setShowNotFoundModal] = useState(false);
  const [notFoundPageId, setNotFoundPageId] = useState<string | null>(null);
  const [notFoundLoaded, setNotFoundLoaded] = useState(false);
  const [newPageTitle, setNewPageTitle] = useState('');
  const [newPagePath, setNewPagePath] = useState('/');
  const [creating, setCreating] = useState(false);
  const [templates, setTemplates] = useState<PageTemplateInfo[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<string | null>(null);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const navigate = useNavigate();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const notFoundTestPath = useMemo(() => {
    const depth = Math.max(
      0,
      ...pages.map((page) => page.path.split('/').filter(Boolean).length)
    );
    const segment = `page-not-found-test-${crypto.randomUUID()}`;
    return `/${Array.from({ length: depth + 1 }, () => segment).join('/')}`;
  }, [pages]);

  useEffect(() => {
    loadPages();
    loadTemplates();
  }, []);

  const loadPages = async () => {
    try {
      const [data, settings, order] = await Promise.all([
        pagesApi.list(),
        notFoundPageApi.get().catch(() => null),
        pagesApi.getOrder().catch(() => null),
      ]);
      setPages(applyPageOrder(data, order || []));
      setOrderLoaded(order !== null);
      if (order === null)
        setOrderMessage('Could not load your page order. Reload to try again.');
      setNotFoundLoaded(settings !== null);
      setNotFoundPageId(
        settings && data.some((page) => page.id === settings.page_id)
          ? settings.page_id
          : null
      );
    } catch (error) {
      console.error('Failed to load pages:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleMovePage = async (from: number, to: number) => {
    if (orderSaving || !orderLoaded || from === to || from < 0 || to < 0)
      return;
    const previous = pages;
    const next = movePage(pages, from, to);
    setPages(next);
    setOrderSaving(true);
    setOrderMessage('Saving page order…');
    try {
      await pagesApi.saveOrder(next.map((page) => page.id));
      setOrderMessage('Page order saved for your account.');
    } catch {
      setPages(previous);
      setOrderMessage(
        'Could not save page order. Your previous order was restored.'
      );
    } finally {
      setOrderSaving(false);
    }
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    void handleMovePage(
      pages.findIndex((page) => page.id === active.id),
      pages.findIndex((page) => page.id === over.id)
    );
  };

  const loadTemplates = async () => {
    try {
      setLoadingTemplates(true);
      const data = await templatesApi.list();
      setTemplates(data.templates || []);
    } catch (error) {
      console.error('Failed to load templates:', error);
    } finally {
      setLoadingTemplates(false);
    }
  };

  const handleOpenCreateModal = () => {
    setNewPageTitle('');
    setNewPagePath('/');
    setSelectedTemplate(null);
    setShowCreateModal(true);
  };

  const getAvailablePath = (basePath: string) => {
    const existingPaths = new Set(pages.map((page) => page.path));
    if (!existingPaths.has(basePath)) {
      return basePath;
    }

    let suffix = 2;
    let candidate = `${basePath}-${suffix}`;
    while (existingPaths.has(candidate)) {
      suffix += 1;
      candidate = `${basePath}-${suffix}`;
    }
    return candidate;
  };

  const getTemplateDefaultPath = (templateId: string | null) => {
    switch (templateId) {
      case 'blog-page':
        return getAvailablePath('/blog');
      default:
        return '/';
    }
  };

  const handleSelectTemplate = (templateId: string | null) => {
    setSelectedTemplate(templateId);
    setNewPagePath((currentPath) => {
      if (
        !currentPath ||
        currentPath === '/' ||
        currentPath === getTemplateDefaultPath(selectedTemplate)
      ) {
        return getTemplateDefaultPath(templateId);
      }
      return currentPath;
    });
  };

  const handleCreatePage = async () => {
    if (!newPagePath.startsWith('/')) {
      alert(text('Route must start with /'));
      return;
    }

    try {
      setCreating(true);
      const pageId = `page-${Date.now()}`;

      // Get layout from template or use default empty layout
      let layout;
      let siteElements: PageTemplate['site_elements'];
      if (selectedTemplate) {
        try {
          const template: PageTemplate =
            await templatesApi.get(selectedTemplate);
          const localizedTemplate = localizeBuiltInPageTemplate(
            template,
            language
          );
          layout = {
            ...localizedTemplate.layout,
            title: newPageTitle || localizedTemplate.layout?.title,
          };
          siteElements = localizedTemplate.site_elements;
        } catch (error) {
          console.error('Failed to load template:', error);
          // Fallback to empty layout
          layout = createEmptyLayout(newPageTitle);
        }
      } else {
        layout = createEmptyLayout(newPageTitle);
      }

      await pagesApi.create({
        id: pageId,
        path: newPagePath,
        layout,
      });
      // The page already exists. A shared-settings failure must not invite a
      // second page creation or prevent opening the newly created page.
      try {
        await initializeTemplateSiteElements(siteElements, user?.role);
      } catch (error) {
        console.error('Failed to initialize template site elements:', error);
        alert(
          text(
            'The page was created, but its starter navigation and footer could not be initialized. Open the site navigation and footer settings to finish setup.'
          )
        );
      }
      setShowCreateModal(false);
      navigate(`/pages/${pageId}`);
    } catch (error) {
      console.error('Failed to create page:', error);
      const status = axios.isAxiosError(error)
        ? error.response?.status
        : undefined;
      const message =
        status === 500 && newPagePath === '/'
          ? 'Failed to create page. The / route already exists — please choose a different route, like /blog.'
          : status === 500
            ? `Failed to create page. The route "${newPagePath}" may already exist.`
            : 'Failed to create page';
      alert(message);
    } finally {
      setCreating(false);
    }
  };

  const createEmptyLayout = (title?: string) => ({
    title: title || undefined,
    root: {
      type: 'container' as const,
      id: `container-${Date.now()}`,
      flex: {
        display: 'flex' as const,
        flexDirection: 'column' as const,
        flexWrap: 'nowrap' as const,
        justifyContent: 'flex-start' as const,
        alignItems: 'stretch' as const,
        gap: '0',
      },
      style: {},
      children: [],
    },
  });

  const handleDeletePage = async (id: string) => {
    if (!confirm(text('Are you sure you want to delete this page?'))) {
      return;
    }

    try {
      await pagesApi.delete(id);
      await loadPages();
    } catch (error) {
      console.error('Failed to delete page:', error);
      alert(text('Failed to delete page'));
    }
  };

  const getPageDisplayName = (page: Page) => {
    if (page.title) {
      return page.title;
    }
    // Fallback to path-based name
    if (page.path === '/') return 'Home';
    return page.path.split('/').filter(Boolean).pop() || page.path;
  };

  const getTemplateIcon = (icon?: string) => {
    switch (icon) {
      case 'layout':
        return (
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
            <line x1="3" y1="9" x2="21" y2="9" />
            <line x1="9" y1="21" x2="9" y2="9" />
          </svg>
        );
      case 'file-text':
        return (
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
            <polyline points="10 9 9 9 8 9" />
          </svg>
        );
      case 'file':
      default:
        return (
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
            <polyline points="13 2 13 9 20 9" />
          </svg>
        );
    }
  };

  if (loading) {
    return <div className="page-list-loading">{text('Loading...')}</div>;
  }

  return (
    <div className="page-list">
      <div className="page-list-header">
        <div>
          <span className="page-list-eyebrow">{text('Website content')}</span>
          <h2>{text('Pages')}</h2>
          <p>{text('Create, organize, and edit the pages on your website.')}</p>
        </div>
        <MenuTrigger>
          <Button variant="primary">
            <span aria-hidden="true">+</span> {text('Create page')}{' '}
            <span aria-hidden="true">▾</span>
          </Button>
          <Popover className="page-create-popover" placement="bottom end">
            <Menu
              className="page-create-menu"
              aria-label={text('Create a page')}
              onAction={(key) => {
                if (key === 'not-found') setShowNotFoundModal(true);
                else handleOpenCreateModal();
              }}
            >
              <MenuItem id="page" className="page-create-menu-item">
                {text('Create page')}
              </MenuItem>
              {user?.role === 'admin' && notFoundLoaded && !notFoundPageId && (
                <MenuItem id="not-found" className="page-create-menu-item">
                  {text('Create not found')}
                </MenuItem>
              )}
            </Menu>
          </Popover>
        </MenuTrigger>
      </div>

      <NotFoundPageCreateModal
        isOpen={showNotFoundModal}
        onOpenChange={setShowNotFoundModal}
        onCreated={(page) => {
          setNotFoundPageId(page.id);
          setPages((current) => [...current, page]);
          setShowNotFoundModal(false);
          navigate(`/pages/${page.id}`);
        }}
      />

      <ModalDialog
        isOpen={showCreateModal}
        onOpenChange={setShowCreateModal}
        title={text('Create New Page')}
        size="wide"
        footer={
          <>
            <Button onPress={() => setShowCreateModal(false)}>
              {text('Cancel')}
            </Button>
            <Button
              onPress={handleCreatePage}
              variant="primary"
              isDisabled={creating || !newPagePath}
            >
              {creating ? text('Creating...') : text('Create Page')}
            </Button>
          </>
        }
      >
        <div className="create-page-field">
          <label>{text('Start from a template')}</label>
          <div className="template-grid">
            <button
              type="button"
              className={`template-card ${selectedTemplate === null ? 'template-card--selected' : ''}`}
              onClick={() => handleSelectTemplate(null)}
            >
              <div className="template-card-icon">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                  <line x1="12" y1="8" x2="12" y2="16" />
                  <line x1="8" y1="12" x2="16" y2="12" />
                </svg>
              </div>
              <div className="template-card-name">{text('Blank Page')}</div>
              <div className="template-card-desc">{text('An empty page.')}</div>
            </button>
            {loadingTemplates ? (
              <div className="template-loading">
                {text('Loading templates...')}
              </div>
            ) : (
              templates.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  className={`template-card ${selectedTemplate === template.id ? 'template-card--selected' : ''}`}
                  onClick={() => handleSelectTemplate(template.id)}
                >
                  <div className="template-card-icon">
                    {getTemplateIcon(template.icon)}
                  </div>
                  <div className="template-card-name">
                    {localizeBuiltInPageTemplate(template, language).name}
                  </div>
                  {template.description && (
                    <div className="template-card-desc">
                      {
                        localizeBuiltInPageTemplate(template, language)
                          .description
                      }
                    </div>
                  )}
                </button>
              ))
            )}
          </div>
        </div>

        <div className="create-page-divider" />

        <TextField
          label={text('Working name')}
          value={newPageTitle}
          onChange={setNewPageTitle}
          placeholder={text('e.g. About Us')}
          description={text('Used to identify this page in the editor.')}
        />
        <TextField
          label={text('Route (URL path)')}
          value={newPagePath}
          onChange={setNewPagePath}
          placeholder={text('e.g. /about')}
          description={text('Must start with /')}
          autoFocus
        />
      </ModalDialog>

      {pages.length > 1 && (
        <p className="page-order-hint">
          {text(
            'Drag pages into your preferred order. Your order is saved automatically.'
          )}
        </p>
      )}
      <p className="page-order-status" role="status">
        {orderMessage}
      </p>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={pages.map((page) => page.id)}
          strategy={verticalListSortingStrategy}
        >
          <div className="page-list-items">
            {pages.length === 0 ? (
              <div className="page-list-empty">
                <p>{text('No pages yet. Create your first page!')}</p>
              </div>
            ) : (
              pages.map((page) => (
                <SortablePageRow
                  key={page.id}
                  id={page.id}
                  name={getPageDisplayName(page)}
                  disabled={orderSaving || !orderLoaded || pages.length < 2}
                >
                  {(dragHandle) => (
                    <>
                      <div className="page-list-item-leading">
                        {dragHandle}
                        <span
                          className="page-list-item-icon"
                          aria-hidden="true"
                        >
                          <svg viewBox="0 0 24 24">
                            <path d="M7 3.5h7l4 4V20.5H7zM14 3.5v4h4M10 12h5M10 16h5" />
                          </svg>
                        </span>
                        <div className="page-list-item-content">
                          <h3>
                            {getPageDisplayName(page)}
                            {page.id === notFoundPageId && (
                              <span className="page-list-not-found-badge">
                                {text('Page not found')}
                              </span>
                            )}
                          </h3>
                          <p className="page-list-item-path">{page.path}</p>
                        </div>
                      </div>
                      <div className="page-list-item-actions">
                        {page.id === notFoundPageId && (
                          <a
                            className="ui-button ui-button--secondary ui-button--sm"
                            href={notFoundTestPath}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {text('Test')}
                          </a>
                        )}
                        <Button onPress={() => navigate(`/pages/${page.id}`)}>
                          {text('Edit')}
                        </Button>
                        <Button
                          isDisabled={orderSaving}
                          onPress={() => handleDeletePage(page.id)}
                          variant="danger"
                        >
                          {text('Delete')}
                        </Button>
                      </div>
                    </>
                  )}
                </SortablePageRow>
              ))
            )}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
}
