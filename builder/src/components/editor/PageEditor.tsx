import axios from 'axios';
import { useSystemDark } from '../../hooks/useSystemDark';
import { ColorAppearanceContext, type ColorAppearanceMode } from '../../contexts/ColorAppearanceContext';
import { duplicateSection, pasteSection } from './pageEditor/duplicateSection';
import { SECTION_CLIPBOARD_KEY, SECTION_CLIPBOARD_LOCAL_ONLY_KEY, parseSection, serializeSection } from './pageEditor/sectionClipboard';
import AccordionSection from '../ui/AccordionSection';
import { ActionButton, Input, Textarea, NativeSelect } from '../ui/primitives';
import { getPluginLabel, useI18n } from '../../i18n';
import { useAuth } from '../../contexts/AuthContext';
import { renderDemoPreview } from './pageEditor/demoPreview';
import { applyDemoPalette } from './pageEditor/demoPalette';
import { GOOGLE_FONTS_URL, SITE_FONT_CHOICES } from '../../utils/fontCatalog';
import { migrateBenriDeveloperSection } from './pageEditor/benriStarterMigration';
import { useState, useEffect, useRef } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import {
  DndContext,
  DragOverlay,
  useSensor,
  useSensors,
  PointerSensor,
  KeyboardSensor,
  rectIntersection,
  pointerWithin,
  type CollisionDetection,
  DragStartEvent,
  DragEndEvent,
  DragOverEvent,
} from '@dnd-kit/core';
import { arrayMove } from '@dnd-kit/sortable';
import { SwitchButton, SwitchField } from 'react-aria-components';
import {
  pagesApi,
  notFoundPageApi,
  pluginsApi,
  seoApi,
  siteElementsApi,
  siteIdentityApi,
  PageLayout,
  LayoutNode,
  Plugin,
  type PageSeoSettings,
  type SeoSettings,
  type SiteElements,
  type SiteIdentity,
} from '../../api/client';
import LayoutCanvas from './LayoutCanvas';
import type {
  CardEditorTarget,
  CounterEditorTarget,
  CtaSectionEditorTarget,
  FeatureGridEditorTarget,
  FooterEditorTarget,
  GalleryEditorTarget,
  HeroEditorTarget,
  NavbarEditorTarget,
} from './LayoutCanvas';
import BlockPalette from './BlockPalette';
import ContainerEditor from './ContainerEditor';
import BlockEditor from './BlockEditor';
import LayersPanel from './LayersPanel';
import type { PageLayerPart } from './LayersPanel';
import Settings from '../screens/Settings';
import CardSettingsEditor from './pageEditor/editors/CardSettingsEditor';
import SliderSettingsEditor from './pageEditor/editors/SliderSettingsEditor';
import ContentGridSettingsEditor from './pageEditor/editors/ContentGridSettingsEditor';
import StepsSettingsEditor from './pageEditor/editors/StepsSettingsEditor';
import CounterSettingsEditor from './pageEditor/editors/CounterSettingsEditor';
import { resolvePageSeoPreview } from './pageEditor/seoPreview';
import CtaSectionSettingsEditor from './pageEditor/editors/CtaSectionSettingsEditor';
import FeatureGridSettingsEditor from './pageEditor/editors/FeatureGridSettingsEditor';
import FooterSettingsEditor from './pageEditor/editors/FooterSettingsEditor';
import HeroSettingsEditor from './pageEditor/editors/HeroSettingsEditor';
import NavbarSettingsEditor from './pageEditor/editors/NavbarSettingsEditor';
import BlogPostViewSettingsEditor from './pageEditor/editors/BlogPostViewSettingsEditor';
import GallerySettingsEditor from './pageEditor/editors/GallerySettingsEditor';
import FaqSettingsEditor from './pageEditor/editors/FaqSettingsEditor';
import TabsSettingsEditor from './pageEditor/editors/TabsSettingsEditor';
import DataTableSettingsEditor from './pageEditor/editors/DataTableSettingsEditor';
import {
  isComparisonOptionTextField,
  validateComparisonData,
  type ComparisonOptionTextField,
} from './pageEditor/dataTableUtils';
import { applyGridCardTemplate, pickCardStyleFields } from './pageEditor/cardUtils';
import { syncNavigationToFooter } from './pageEditor/siteElementSync';
import { createPageLoadScope } from './pageEditor/pageLoadScope';
import { navigationWithAppearanceFallback, navigationFromCanvas, updateLegacySiteElements } from './pageEditor/siteElementEditing';
import {
  CARD_GENERAL_FIELDS,
  CARD_ICON_STYLE_FIELDS,
  GRID_SHARED_CARD_FIELDS,
} from './pageEditor/fieldSets';
import { getDefaultsFromSchema } from './pageEditor/schemaUtils';
import { useTheme } from '../../contexts/ThemeContext';
import {
  getSliderChildBreadcrumb,
  migrateSliderNodes,
} from './pageEditor/layoutTree';
import {
  reorderSliderElement,
  sliderBreadcrumbAction,
} from './pageEditor/sliderInteractions';
import './PageEditor.css';

type SidebarView = 'editor' | 'navigation' | 'footer' | 'appearance';
const SITE_ELEMENT_PLUGIN_IDS = new Set(['nav-bar', 'footer']);
const LAYOUT_HISTORY_LIMIT = 8;

function collectComparisonErrors(node: LayoutNode): string[] {
  const errors = node.type === 'block' && node.plugin === 'data-table'
    ? validateComparisonData(node.data || {}).map((error) => error.message)
    : [];
  const children = node.type === 'container' ? node.children : node.children || [];
  return [...errors, ...children.flatMap(collectComparisonErrors)];
}

const pageCollisionDetection: CollisionDetection = (args) => {
  // The root edge zones intentionally overlap the first and last page blocks.
  // Prefer the zone under the pointer so dropping next to the global navigation
  // or footer does not get interpreted as dropping on the neighboring block.
  const pointerCollisions = pointerWithin(args);
  const rootEdgeCollision = pointerCollisions.find(
    ({ id }) => id === 'page-drop-top' || id === 'page-drop-bottom'
  );

  if (rootEdgeCollision) return [rootEdgeCollision];

  const rootContainerEdgeCollision = pointerCollisions.find(
    ({ id }) => id === 'root-drop-top' || id === 'root-drop-bottom'
  );

  if (rootContainerEdgeCollision) return [rootContainerEdgeCollision];

  const insertionZoneCollision = pointerCollisions.find(({ id }) =>
    String(id).startsWith('drop-zone-')
  );

  if (insertionZoneCollision) return [insertionZoneCollision];

  return rectIntersection(args);
};

function createLayoutContainer(
  direction: 'row' | 'column' = 'column'
): LayoutNode {
  return {
    type: 'container',
    id: `container-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
    flex: {
      display: 'flex',
      flexDirection: direction,
      flexWrap: 'nowrap',
      justifyContent: 'flex-start',
      alignItems: 'stretch',
      gap: '1rem',
      width: '100%',
    },
    style: {},
    children: [],
  };
}

function getFooterBreadcrumbLabel(target: FooterEditorTarget): string | null {
  switch (target.type) {
    case 'brandName':
      return 'Brand name';
    case 'description':
      return 'Description';
    case 'logo':
      return 'Logo image';
    case 'links':
      return 'Link list';
    case 'social':
      return 'Social links';
    case 'newsletter':
      return 'Newsletter';
    case 'separator':
      return 'Separator';
    case 'legal':
      return 'Copyright and legal links';
    case 'layout':
      return 'Footer row';
    default:
      return null;
  }
}

function removeSiteElementBlocks(node: LayoutNode): LayoutNode {
  if (node.type === 'container') {
    return {
      ...node,
      children: node.children
        .filter(
          (child) =>
            child.type !== 'block' || !SITE_ELEMENT_PLUGIN_IDS.has(child.plugin)
        )
        .map(removeSiteElementBlocks),
    };
  }

  if (node.children) {
    return {
      ...node,
      children: node.children
        .filter(
          (child) =>
            child.type !== 'block' || !SITE_ELEMENT_PLUGIN_IDS.has(child.plugin)
        )
        .map(removeSiteElementBlocks),
    };
  }

  return node;
}

function isTextEditingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    Boolean(
      target.closest(
        'input, textarea, select, [contenteditable="true"], [role="textbox"]'
      )
    )
  );
}

function EditPanelIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function CollapsePanelIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

function PageSettingsIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 .6V20a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-.6 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-.6-1H4a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 .6-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-.6V4a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 .6 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9a1.7 1.7 0 0 0 .6 1h.1a2 2 0 1 1 0 4H20a1.7 1.7 0 0 0-.6 1Z" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m6 6 12 12" />
      <path d="m18 6-12 12" />
    </svg>
  );
}

export default function PageEditor() {
  const { text, language } = useI18n();
  const { demo } = useAuth();
  const isDemo = demo !== null;
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { themeColors, demoAppearanceCss, demoAppearance } = useTheme();
  const demoPaletteSnapshotRef = useRef<{ colors: unknown; pageId: string | undefined; request: { layout: PageLayout; site_elements: SiteElements } } | null>(null);

  const [page, setPage] = useState<{ id: string; path: string } | null>(null);
  const [isNotFoundPage, setIsNotFoundPage] = useState(false);
  const [layout, setLayout] = useState<PageLayout | null>(null);
  const layoutHistoryRef = useRef<{
    past: PageLayout[];
    current: PageLayout | null;
    future: PageLayout[];
  }>({ past: [], current: null, future: [] });
  const restoringLayoutHistoryRef = useRef(false);
  const [plugins, setPlugins] = useState<Plugin[]>([]);
  const [seoPlugin, setSeoPlugin] = useState<Plugin | null>(null);
  const [seoSiteSettings, setSeoSiteSettings] = useState<SeoSettings | null>(
    null
  );
  const [siteIdentity, setSiteIdentity] = useState<SiteIdentity | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<LayoutNode | null>(null);
  const [selectedPagePart, setSelectedPagePart] =
    useState<PageLayerPart | null>('page');
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarView, setSidebarView] = useState<SidebarView>('editor');
  const [navbarEditorTarget, setNavbarEditorTarget] =
    useState<NavbarEditorTarget>({ type: 'general' });
  const [footerEditorTarget, setFooterEditorTarget] =
    useState<FooterEditorTarget>({ type: 'general' });
  const [heroEditorTarget, setHeroEditorTarget] = useState<HeroEditorTarget>({
    type: 'general',
  });
  const [ctaSectionEditorTarget, setCtaSectionEditorTarget] =
    useState<CtaSectionEditorTarget>({ type: 'general' });
  const [featureGridEditorTarget, setFeatureGridEditorTarget] =
    useState<FeatureGridEditorTarget>({ type: 'general' });
  const [cardEditorTarget, setCardEditorTarget] = useState<CardEditorTarget>({
    type: 'general',
  });
  const [counterEditorTarget, setCounterEditorTarget] =
    useState<CounterEditorTarget>({ type: 'general' });
  const [galleryEditorTarget, setGalleryEditorTarget] =
    useState<GalleryEditorTarget>({ type: 'general' });
  const [dataTableOptionSelection, setDataTableOptionSelection] = useState<{
    nodeId: string;
    index: number;
    textField: ComparisonOptionTextField | null;
    revision: number;
  } | null>(null);
  const dataTableOptionSelectionRevision = useRef(0);
  const [siteNavigationData, setSiteNavigationData] = useState<
    Record<string, any>
  >({});
  const systemDark = useSystemDark();
  const [colorPreviewMode, setColorPreviewMode] = useState<ColorAppearanceMode | undefined>();
  const [siteFooterData, setSiteFooterData] = useState<Record<string, any>>({});
  const loadedPagePaletteRevisionRef = useRef(0);
  const loadedSitePaletteRevisionRef = useRef(0);
  const savedSiteNavigationRef = useRef<Record<string, any>>({});
  const savedSiteFooterRef = useRef<Record<string, any>>({});
  const siteNavigationEditedRef = useRef(false);
  const siteFooterEditedRef = useRef(false);
  const siteElementsLoadRef = useRef<Promise<SiteElements | null> | null>(null);
  const legacySiteElementsRef = useRef<SiteElements | undefined>();
  const pageLoadScopeRef = useRef(createPageLoadScope());
  const loadedPageIdRef = useRef<string | undefined>();
  const [siteElementsLoaded, setSiteElementsLoaded] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [demoPreviewHtml, setDemoPreviewHtml] = useState<string>();
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewRevision, setPreviewRevision] = useState(0);
  const [pagePath, setPagePath] = useState('');
  const [pageTitle, setPageTitle] = useState('');
  const [sectionClipboardStatus, setSectionClipboardStatus] = useState('');
  const latestLayoutRef = useRef(layout);
  latestLayoutRef.current = layout;

  const updateSiteNavigationData = (data: Record<string, any>) => {
    siteNavigationEditedRef.current = true;
    setSiteNavigationData(data);
    siteFooterEditedRef.current = true;
    setSiteFooterData((footer) => syncNavigationToFooter(data, footer));
  };
  const updateSiteFooterData = (data: Record<string, any>) => {
    siteFooterEditedRef.current = true;
    setSiteFooterData(data);
  };

  useEffect(() => {
    const history = layoutHistoryRef.current;

    if (restoringLayoutHistoryRef.current) {
      restoringLayoutHistoryRef.current = false;
      history.current = layout;
      return;
    }

    if (layout && history.current && layout !== history.current) {
      history.past = [...history.past, history.current].slice(
        -LAYOUT_HISTORY_LIMIT
      );
      history.future = [];
    }
    history.current = layout;
  }, [layout]);

  // DndContext state
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draggedPlugin, setDraggedPlugin] = useState<Plugin | null>(null);
  const [dragOverContainerId, setDragOverContainerId] = useState<string | null>(
    null
  );

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor)
  );

  useEffect(() => {
    loadData();
    return () => { pageLoadScopeRef.current.begin(); };
  }, [id]);

  useEffect(() => {
    let active = true;
    setIsNotFoundPage(false);
    if (id && id !== 'new') {
      notFoundPageApi
        .get()
        .then((settings) => {
          if (active) setIsNotFoundPage(settings.page_id === id);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (!loading && !siteElementsLoaded) {
      void loadSiteElements();
    }
  }, [loading, siteElementsLoaded]);

  useEffect(() => {
    if (!sidebarOpen) {
      setPaletteOpen(false);
      setSelectedNodeId(null);
      setSelectedNode(null);
      setSelectedPagePart('page');
      setHoveredNodeId(null);
      setDragOverContainerId(null);
    }
  }, [sidebarOpen]);

  const loadData = async () => {
    const load = pageLoadScopeRef.current.begin();
    loadedPageIdRef.current = undefined;
    loadedPagePaletteRevisionRef.current = 0;
    loadedSitePaletteRevisionRef.current = 0;
    setSaving(false);
    try {
      setLoading(true);
      legacySiteElementsRef.current = undefined;
      siteElementsLoadRef.current = null;
      setSiteElementsLoaded(false);
      siteNavigationEditedRef.current = false;
      siteFooterEditedRef.current = false;

      // Load plugins (only those with UI capability)
      const pluginsData = await pluginsApi.list();
      if (!load.isCurrent()) return;
      const enabledSeoPlugin =
        pluginsData.find(
          (plugin) =>
            plugin.id === 'seo' &&
            plugin.installed === true &&
            plugin.enabled === true
        ) || null;
      setSeoPlugin(enabledSeoPlugin);
      const [loadedSeoSettings, loadedIdentity] = await Promise.all([
        enabledSeoPlugin ? seoApi.getSettings().catch(() => null) : null,
        siteIdentityApi.get().catch(() => null),
      ]);
      if (!load.isCurrent()) return;
      setSeoSiteSettings(loadedSeoSettings);
      setSiteIdentity(loadedIdentity);
      const uiPlugins = pluginsData.filter(
        (plugin) =>
          plugin.capabilities?.ui !== false &&
          plugin.metadata?.global !== true &&
          (!plugin.optional || plugin.installed)
      );
      setPlugins(uiPlugins);

      // Load page if editing existing
      layoutHistoryRef.current = { past: [], current: null, future: [] };
      if (id && id !== 'new') {
        const pageData = await pagesApi.get(id);
        if (!load.isCurrent()) return;
        loadedPagePaletteRevisionRef.current = pageData.palette_revision ?? 0;
        setPage(pageData);
        setPagePath(pageData.path || '');
        setPageTitle(pageData.layout?.title || '');
        const pageLayout = pageData.layout || { root: createDefaultRoot() };
        legacySiteElementsRef.current = pageLayout.localization?.site_elements;
        setLayout({
          ...pageLayout,
          root: pageLayout.root
            ? migrateBenriDeveloperSection(migrateSliderNodes(removeSiteElementBlocks(pageLayout.root)))
            : createDefaultRoot(),
        });
      } else {
        // New page
        setPage({ id: '', path: '' });
        setPagePath('/');
        setPageTitle('');
        setLayout({ root: createDefaultRoot() });
      }
      setColorPreviewMode(undefined);
      loadedPageIdRef.current = id;
    } catch (error) {
      if (!load.isCurrent()) return;
      console.error('Failed to load data:', error);
      alert(text("Failed to load page data"));
    } finally {
      if (load.isCurrent()) setLoading(false);
    }
  };

  const loadSiteElements = (): Promise<SiteElements | null> => {
    if (loadedPageIdRef.current !== id) return Promise.resolve(null);
    if (siteElementsLoadRef.current) return siteElementsLoadRef.current;
    const load = pageLoadScopeRef.current.capture();
    const legacy = legacySiteElementsRef.current;
    const request = (async () => {
      try {
        const defaults = await siteElementsApi.get();
        if (!load.isCurrent()) return null;
        const data = { ...defaults, ...legacy };
        loadedSitePaletteRevisionRef.current = defaults.palette_revision ?? 0;
        savedSiteNavigationRef.current = data.navigation || {};
        savedSiteFooterRef.current = data.footer || {};
        if (!siteNavigationEditedRef.current) setSiteNavigationData(data.navigation || {});
        if (!siteFooterEditedRef.current) setSiteFooterData(data.footer || {});
        setSiteElementsLoaded(true);
        return data;
      } catch (error) {
        if (!load.isCurrent()) return null;
        console.error('Failed to load site elements:', error);
        return null;
      } finally {
        if (load.isCurrent()) siteElementsLoadRef.current = null;
      }
    })();
    siteElementsLoadRef.current = request;
    return request;
  };

  const createDefaultRoot = (): LayoutNode => {
    return {
      type: 'container',
      id: `container-${Date.now()}`,
      flex: {
        display: 'flex',
        flexDirection: 'column',
        flexWrap: 'nowrap',
        justifyContent: 'flex-start',
        alignItems: 'stretch',
        gap: '0',
      },
      style: {},
      children: [],
    };
  };

  const handleLayoutChange = (newRoot: LayoutNode) => {
    setLayout((prev) => ({
      ...prev,
      root: newRoot,
    }));
  };

  const handleNodeSelect = (nodeId: string | null, selectionRoot = layout?.root) => {
    if (nodeId) setPaletteOpen(false);
    setSelectedNodeId(nodeId);
    setSelectedPagePart(null);
    if (nodeId && selectionRoot) {
      const node = findNodeById(selectionRoot, nodeId);
      setSelectedNode(node || null);
      if (node?.type === 'block' && node.plugin === 'nav-bar') {
        setSidebarOpen(true);
        setSidebarView('navigation');
        setSelectedPagePart('navigation');
        setNavbarEditorTarget({ type: 'general' });
      } else if (node?.type === 'block' && node.plugin === 'footer') {
        setSidebarOpen(true);
        setSidebarView('footer');
        setSelectedPagePart('footer');
        setFooterEditorTarget({ type: 'general' });
      } else if (node?.type === 'block' && node.plugin === 'hero') {
        setSidebarOpen(true);
        setSidebarView('editor');
        setHeroEditorTarget({ type: 'general' });
      } else if (node?.type === 'block' && node.plugin === 'cta-section') {
        setSidebarOpen(true);
        setSidebarView('editor');
        setCtaSectionEditorTarget({ type: 'general' });
      } else if (node?.type === 'block' && node.plugin === 'feature-grid') {
        setSidebarOpen(true);
        setSidebarView('editor');
        setFeatureGridEditorTarget({ type: 'general' });
      } else if (node?.type === 'block' && node.plugin === 'card') {
        setSidebarOpen(true);
        setSidebarView('editor');
        const parent = findParentNode(selectionRoot, node.id);
        setCardEditorTarget(
          parent?.type === 'block' && parent.plugin === 'content-grid'
            ? { type: 'elements' }
            : { type: 'general' }
        );
      } else if (node?.type === 'block' && node.plugin === 'counter') {
        setSidebarOpen(true);
        setSidebarView('editor');
        setCounterEditorTarget({ type: 'general' });
      } else if (node?.type === 'block' && node.plugin === 'gallery') {
        setSidebarOpen(true);
        setSidebarView('editor');
        setGalleryEditorTarget({ type: 'general' });
      } else if (node?.type === 'block' && node.plugin === 'slider') {
        setSidebarOpen(true);
        setSidebarView('editor');
        setCardEditorTarget({ type: 'general' });
      } else if (node) {
        setSidebarOpen(true);
        setSidebarView('editor');
      }
    } else {
      setSelectedNode(null);
      setSelectedPagePart('page');
    }
  };

  const handleDataTableOptionSelect = (
    nodeId: string,
    optionIndex: number | null,
    textField: ComparisonOptionTextField | null = null,
  ) => {
    if (!layout?.root) return;
    const node = findNodeById(layout.root, nodeId);
    if (!node || node.type !== 'block' || node.plugin !== 'data-table') return;

    setPaletteOpen(false);
    setSidebarOpen(true);
    setSidebarView('editor');
    setSelectedPagePart(null);
    setSelectedNodeId(nodeId);
    setSelectedNode(node);
    dataTableOptionSelectionRevision.current += 1;
    setDataTableOptionSelection(
      optionIndex === null ? null : {
        nodeId,
        index: optionIndex,
        textField,
        revision: dataTableOptionSelectionRevision.current,
      }
    );
  };

  useEffect(() => {
    const handlePreviewOptionSelect = (event: Event) => {
      const detail = (event as CustomEvent<{
        nodeId?: unknown;
        optionIndex?: unknown;
        textField?: unknown;
      }>).detail;
      if (
        typeof detail?.nodeId === 'string' &&
        Number.isInteger(detail.optionIndex) &&
        Number(detail.optionIndex) >= 0
      ) {
        handleDataTableOptionSelect(
          detail.nodeId,
          Number(detail.optionIndex),
          isComparisonOptionTextField(detail.textField) ? detail.textField : null,
        );
      }
    };
    window.addEventListener('cms:comparison-option-select', handlePreviewOptionSelect);
    return () =>
      window.removeEventListener('cms:comparison-option-select', handlePreviewOptionSelect);
  });

  const handlePagePartSelect = (part: PageLayerPart) => {
    setPaletteOpen(false);
    setSidebarOpen(true);
    setSelectedNodeId(null);
    setSelectedNode(null);
    setHoveredNodeId(null);
    setSelectedPagePart(part);

    if (part === 'navigation') {
      setSidebarView('navigation');
      setNavbarEditorTarget({ type: 'general' });
    } else if (part === 'footer') {
      setSidebarView('footer');
      setFooterEditorTarget({ type: 'general' });
    } else {
      setSidebarView('editor');
    }
  };

  const handleAppearanceSettingsSelect = () => {
    setSidebarOpen(true);
    setSidebarView('appearance');
    setSelectedNodeId(null);
    setSelectedNode(null);
    setHoveredNodeId(null);
  };

  const handleEditingSidebarOpen = () => {
    setSidebarView('editor');
    setSidebarOpen(true);
  };

  const findNodeById = (node: LayoutNode, id: string): LayoutNode | null => {
    if (node.id === id) return node;
    if (node.type === 'container') {
      for (const child of node.children) {
        const found = findNodeById(child, id);
        if (found) return found;
      }
    }
    if (node.type === 'block' && node.children) {
      for (const child of node.children) {
        const found = findNodeById(child, id);
        if (found) return found;
      }
    }
    return null;
  };

  const findParentNode = (
    root: LayoutNode,
    nodeId: string
  ): LayoutNode | null => {
    const children =
      root.type === 'container' ? root.children : (root.children ?? []);
    for (const child of children) {
      if (child.id === nodeId) return root;
      const found = findParentNode(child, nodeId);
      if (found) return found;
    }
    return null;
  };

  const findParentContainer = (
    root: LayoutNode,
    nodeId: string
  ): LayoutNode | null => {
    if (root.type === 'container') {
      for (const child of root.children) {
        if (child.id === nodeId) {
          return root;
        }
        if (child.type === 'container') {
          const found = findParentContainer(child, nodeId);
          if (found) return found;
        }
        if (child.type === 'block' && child.children) {
          const found = findParentContainer(child, nodeId);
          if (found) return found;
        }
      }
    }
    if (root.type === 'block' && root.children) {
      for (const child of root.children) {
        if (child.id === nodeId) return root;
        const found = findParentContainer(child, nodeId);
        if (found) return found;
      }
    }
    return null;
  };

  const findContainerId = (nodeId: string, root: LayoutNode): string | null => {
    const node = findNodeById(root, nodeId);
    if (!node) return null;
    if (node.type === 'container') return node.id;
    const parent = findParentContainer(root, nodeId);
    return parent?.id || null;
  };

  const addNodeToContainer = (
    root: LayoutNode,
    containerId: string,
    newNode: LayoutNode,
    insertIndex?: number
  ) => {
    const addRecursive = (node: LayoutNode): LayoutNode => {
      if (node.id === containerId && node.type === 'container') {
        const children = [...node.children];
        if (insertIndex !== undefined) {
          children.splice(insertIndex, 0, newNode);
        } else {
          children.push(newNode);
        }
        return {
          ...node,
          children,
        };
      }
      if (node.type === 'container') {
        return {
          ...node,
          children: node.children.map(addRecursive),
        };
      }
      if (node.type === 'block' && node.children) {
        return { ...node, children: node.children.map(addRecursive) };
      }
      return node;
    };

    handleLayoutChange(addRecursive(root));
  };

  const moveNodeToContainer = (
    root: LayoutNode,
    nodeId: string,
    targetContainerId: string,
    insertIndex?: number
  ) => {
    // First, remove node from current location
    const removeRecursive = (node: LayoutNode): LayoutNode | null => {
      if (node.id === nodeId) return null;
      if (node.type === 'container') {
        return {
          ...node,
          children: node.children
            .map(removeRecursive)
            .filter((n): n is LayoutNode => n !== null),
        };
      }
      if (node.type === 'block' && node.children) {
        return {
          ...node,
          children: node.children
            .map(removeRecursive)
            .filter((n): n is LayoutNode => n !== null),
        };
      }
      return node;
    };

    const nodeToMove = findNodeById(root, nodeId);
    if (!nodeToMove) return;

    const rootWithoutNode = removeRecursive(root);
    if (!rootWithoutNode) return;

    // Then add to target container at specified index (or at the end if not specified)
    const addRecursive = (node: LayoutNode): LayoutNode => {
      if (node.id === targetContainerId && node.type === 'container') {
        const children = [...node.children];
        if (insertIndex !== undefined) {
          children.splice(insertIndex, 0, nodeToMove);
        } else {
          children.push(nodeToMove);
        }
        return {
          ...node,
          children,
        };
      }
      if (node.type === 'container') {
        return {
          ...node,
          children: node.children.map(addRecursive),
        };
      }
      if (node.type === 'block' && node.children) {
        return { ...node, children: node.children.map(addRecursive) };
      }
      return node;
    };

    handleLayoutChange(addRecursive(rootWithoutNode));
  };

  const insertContentGridChild = (
    root: LayoutNode,
    gridBlockId: string,
    slotIndex: number,
    child: LayoutNode
  ): LayoutNode => {
    if (
      root.type === 'block' &&
      root.id === gridBlockId &&
      (root.plugin === 'content-grid' ||
        root.plugin === 'slider' ||
        root.plugin === 'steps')
    ) {
      if (
        root.plugin === 'steps' &&
        (child.type !== 'block' || child.plugin !== 'card')
      ) {
        return root;
      }
      const children = [...(root.children ?? [])];
      const shareCardDesign =
        root.plugin === 'content-grid' &&
        root.data?.same_design_for_all_cards !== false;
      const nextChild =
        shareCardDesign && child.type === 'block' && child.plugin === 'card'
          ? {
              ...child,
              data: applyGridCardTemplate(
                root.data || {},
                child.data || {},
                GRID_SHARED_CARD_FIELDS
              ),
            }
          : child;
      children.splice(
        Math.max(0, Math.min(slotIndex, children.length)),
        0,
        nextChild
      );
      return { ...root, children };
    }
    if (root.type === 'container') {
      return {
        ...root,
        children: root.children.map((node) =>
          insertContentGridChild(node, gridBlockId, slotIndex, child)
        ),
      };
    }
    if (root.type === 'block' && root.children) {
      return {
        ...root,
        children: root.children.map((node) =>
          insertContentGridChild(node, gridBlockId, slotIndex, child)
        ),
      };
    }
    return root;
  };

  const removeLayoutNode = (
    root: LayoutNode,
    nodeId: string
  ): { root: LayoutNode; removed: LayoutNode | null } => {
    let removed: LayoutNode | null = null;
    const walk = (node: LayoutNode): LayoutNode => {
      const children =
        node.type === 'container' ? node.children : node.children;
      if (!children) return node;
      const nextChildren = children
        .filter((child) => {
          if (child.id === nodeId) {
            removed = child;
            return false;
          }
          return true;
        })
        .map(walk);
      return { ...node, children: nextChildren };
    };
    return { root: walk(root), removed };
  };

  // Drag and drop handlers
  const handleDragStart = (event: DragStartEvent) => {
    const { active } = event;
    setActiveId(active.id as string);

    // Check if dragging from palette (has data-plugin-id)
    const pluginId = active.data.current?.['plugin-id'];
    if (pluginId) {
      const plugin = plugins.find((p) => p.id === pluginId);
      setDraggedPlugin(plugin || null);
    }
  };

  const handleDragOver = (event: DragOverEvent) => {
    if (!layout?.root) return;
    const { over } = event;
    if (over) {
      const containerId = findContainerId(over.id as string, layout.root);
      setDragOverContainerId(containerId);
    } else {
      setDragOverContainerId(null);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    if (!layout?.root) return;

    const { active, over } = event;

    setActiveId(null);
    setDraggedPlugin(null);
    setDragOverContainerId(null);

    if (!over) {
      // If dropping outside, try to add to root container
      const pluginId = active.data.current?.['plugin-id'];
      const isContainer = active.data.current?.['container'];
      const containerDirection =
        active.data.current?.['container-direction'] === 'row'
          ? 'row'
          : 'column';
      if (pluginId || isContainer) {
        // Add to root container
        if (isContainer) {
          const newContainer = createLayoutContainer(containerDirection);
          addNodeToContainer(layout.root, layout.root.id, newContainer);
        } else if (pluginId) {
          // Get default values from plugin schema
          const plugin = plugins.find((p) => p.id === pluginId);
          const defaultData = plugin?.schema
            ? getDefaultsFromSchema(plugin.schema, language)
            : {};

          const newBlock: LayoutNode = {
            type: 'block',
            id: `block-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            plugin: pluginId,
            data: defaultData,
          };
          addNodeToContainer(layout.root, layout.root.id, newBlock);
        }
      }
      return;
    }

    const activeId = active.id as string;
    const overId = over.id as string;

    const gridDrop = over.data.current as
      | { type?: string; gridBlockId?: string; slotIndex?: number }
      | undefined;
    if (
      (gridDrop?.type === 'content-grid-slot' ||
        gridDrop?.type === 'steps-slot') &&
      gridDrop.gridBlockId !== undefined &&
      gridDrop.slotIndex !== undefined
    ) {
      const { gridBlockId, slotIndex } = gridDrop;
      const palettePluginId = active.data.current?.['plugin-id'] as
        | string
        | undefined;
      const isPaletteContainer = active.data.current?.['container'] === true;

      if (palettePluginId) {
        if (gridDrop.type === 'steps-slot' && palettePluginId !== 'card') return;
        const plugin = plugins.find((item) => item.id === palettePluginId);
        const defaultData = plugin?.schema
          ? getDefaultsFromSchema(plugin.schema, language)
          : {};
        const newBlock: LayoutNode = {
          type: 'block',
          id: `block-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          plugin: palettePluginId,
          data: defaultData,
        };
        handleLayoutChange(
          insertContentGridChild(layout.root, gridBlockId, slotIndex, newBlock)
        );
        return;
      }

      if (isPaletteContainer) {
        if (gridDrop.type === 'steps-slot') return;
        const direction =
          active.data.current?.['container-direction'] === 'row'
            ? 'row'
            : 'column';
        handleLayoutChange(
          insertContentGridChild(
            layout.root,
            gridBlockId,
            slotIndex,
            createLayoutContainer(direction)
          )
        );
        return;
      }

      if (activeId === layout.root.id) return;
      if (gridDrop.type === 'steps-slot') {
        const movingNode = findNodeById(layout.root, activeId);
        if (movingNode?.type !== 'block' || movingNode.plugin !== 'card') return;
      }
      const parentBefore = findParentNode(layout.root, activeId);
      let targetIndex = slotIndex;
      if (
        parentBefore?.type === 'block' &&
        parentBefore.id === gridBlockId &&
        (parentBefore.plugin === 'content-grid' ||
          parentBefore.plugin === 'slider' ||
          parentBefore.plugin === 'steps')
      ) {
        const oldIndex = (parentBefore.children ?? []).findIndex(
          (child) => child.id === activeId
        );
        if (oldIndex !== -1 && oldIndex < targetIndex) targetIndex -= 1;
      }

      const { root: rootWithoutNode, removed } = removeLayoutNode(
        layout.root,
        activeId
      );
      if (removed) {
        handleLayoutChange(
          insertContentGridChild(
            rootWithoutNode,
            gridBlockId,
            targetIndex,
            removed
          )
        );
      }
      return;
    }

    // Check if dragging from palette
    const pluginId = active.data.current?.['plugin-id'];
    const isContainer = active.data.current?.['container'];
    const containerDirection =
      active.data.current?.['container-direction'] === 'row' ? 'row' : 'column';

    // Check if dropping on drop zone between elements (format: drop-zone-{containerId}-{index})
    if (overId.startsWith('drop-zone-')) {
      // Format: drop-zone-{containerId}-{index}
      // Find the last number (index) at the end of the string
      const match = overId.match(/^drop-zone-(.+)-(\d+)$/);
      if (match) {
        const containerId = match[1];
        const dropIndex = parseInt(match[2], 10);

        if (!isNaN(dropIndex)) {
          const targetContainer = findNodeById(layout.root, containerId);
          if (targetContainer && targetContainer.type === 'container') {
            // Insert at position dropIndex (before element at index dropIndex)
            if (isContainer) {
              const newContainer = createLayoutContainer(containerDirection);
              addNodeToContainer(
                layout.root,
                containerId,
                newContainer,
                dropIndex
              );
            } else if (pluginId) {
              // Get default values from plugin schema
              const plugin = plugins.find((p) => p.id === pluginId);
              const defaultData = plugin?.schema
                ? getDefaultsFromSchema(plugin.schema, language)
                : {};

              const newBlock: LayoutNode = {
                type: 'block',
                id: `block-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
                plugin: pluginId,
                data: defaultData,
              };
              addNodeToContainer(layout.root, containerId, newBlock, dropIndex);
            } else {
              // Moving existing node
              const activeNode = findNodeById(layout.root, activeId);
              if (activeNode && activeNode.id !== layout.root.id) {
                moveNodeToContainer(
                  layout.root,
                  activeId,
                  containerId,
                  dropIndex
                );
              }
            }
            return;
          }
        }
      }
    }

    // Check if dropping on root drop zones - handle new items from palette first
    if (
      overId === 'root-drop-top' ||
      overId === 'root-drop-bottom' ||
      overId === 'page-drop-top' ||
      overId === 'page-drop-bottom'
    ) {
      const insertIndex = overId.endsWith('-top') ? 0 : undefined;

      if (isContainer) {
        const newContainer = createLayoutContainer(containerDirection);
        addNodeToContainer(
          layout.root,
          layout.root.id,
          newContainer,
          insertIndex
        );
        return;
      } else if (pluginId) {
        // Get default values from plugin schema
        const plugin = plugins.find((p) => p.id === pluginId);
        const defaultData = plugin?.schema
          ? getDefaultsFromSchema(plugin.schema, language)
          : {};

        const newBlock: LayoutNode = {
          type: 'block',
          id: `block-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          plugin: pluginId,
          data: defaultData,
        };
        addNodeToContainer(layout.root, layout.root.id, newBlock, insertIndex);
        return;
      }
      // If not from palette, fall through to handle existing nodes below
    }

    if (isContainer) {
      // Adding new container from palette
      const targetContainer = findNodeById(layout.root, overId);
      if (targetContainer && targetContainer.type === 'container') {
        const newContainer = createLayoutContainer(containerDirection);
        addNodeToContainer(layout.root, targetContainer.id, newContainer);
      } else {
        // Find parent container, or use root if not found
        const parentContainer =
          findParentContainer(layout.root, overId) || layout.root;
        const newContainer = createLayoutContainer(containerDirection);
        addNodeToContainer(layout.root, parentContainer.id, newContainer);
      }
      return;
    }

    if (pluginId) {
      // Adding new block from palette
      // Get default values from plugin schema
      const plugin = plugins.find((p) => p.id === pluginId);
      const defaultData = plugin?.schema
        ? getDefaultsFromSchema(plugin.schema, language)
        : {};

      const targetContainer = findNodeById(layout.root, overId);
      if (targetContainer && targetContainer.type === 'container') {
        const newBlock: LayoutNode = {
          type: 'block',
          id: `block-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          plugin: pluginId,
          data: defaultData,
        };
        addNodeToContainer(layout.root, targetContainer.id, newBlock);
      } else {
        // Find parent container, or use root if not found
        const parentContainer =
          findParentContainer(layout.root, overId) || layout.root;
        const newBlock: LayoutNode = {
          type: 'block',
          id: `block-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          plugin: pluginId,
          data: defaultData,
        };
        addNodeToContainer(layout.root, parentContainer.id, newBlock);
      }
      return;
    }

    // Check if dropping on root drop zones
    if (
      overId === 'root-drop-top' ||
      overId === 'root-drop-bottom' ||
      overId === 'page-drop-top' ||
      overId === 'page-drop-bottom'
    ) {
      if (!layout.root || layout.root.type !== 'container') {
        return;
      }
      const activeNode = findNodeById(layout.root, activeId);
      if (!activeNode || activeNode.id === layout.root.id) {
        return;
      }

      // Find parent of active node
      const activeParent = findParentContainer(layout.root, activeId);

      // If already in root, reorder
      if (activeParent && activeParent.id === layout.root.id) {
        const oldIndex = layout.root.children.findIndex(
          (child: LayoutNode) => child.id === activeId
        );
        const newIndex = overId.endsWith('-top')
          ? 0
          : layout.root.children.length;

        if (oldIndex !== -1) {
          const rootId = layout.root.id;
          const reorderRecursive = (node: LayoutNode): LayoutNode => {
            if (node.id === rootId && node.type === 'container') {
              const children = [...node.children];
              const [moved] = children.splice(oldIndex, 1);
              children.splice(
                newIndex > oldIndex ? newIndex - 1 : newIndex,
                0,
                moved
              );
              return {
                ...node,
                children,
              };
            }
            if (node.type === 'container') {
              return {
                ...node,
                children: node.children.map(reorderRecursive),
              };
            }
            return node;
          };
          handleLayoutChange(reorderRecursive(layout.root));
        }
      } else {
        // Move to root container - this handles both cases:
        // 1. Node is in a nested container (activeParent exists but is not root)
        // 2. Node somehow has no parent (shouldn't happen, but handle gracefully)
        const insertIndex = overId.endsWith('-top') ? 0 : undefined;
        moveNodeToContainer(layout.root, activeId, layout.root.id, insertIndex);
      }
      return;
    }

    // Moving existing node
    const activeNode = findNodeById(layout.root, activeId);
    if (!activeNode) return;

    // Don't allow moving root
    if (activeNode.id === layout.root.id) return;

    const overNode = findNodeById(layout.root, overId);
    if (!overNode) return;

    // Find parent container for active node
    const activeParent = findParentContainer(layout.root, activeId);
    if (!activeParent) return;

    // Special case: if dropping on root container itself, move to root
    if (overNode.id === layout.root.id && overNode.type === 'container') {
      // Only move if not already in root
      if (activeParent.id !== layout.root.id) {
        moveNodeToContainer(layout.root, activeId, layout.root.id);
      }
      return;
    }

    // If dropping on container
    if (overNode.type === 'container' && overNode.id !== activeId) {
      // If dropping on the same container (reordering within container)
      if (
        overNode.id === activeParent.id &&
        activeParent.type === 'container'
      ) {
        // Find the target index - if dropping on container, we need to find which child to insert before/after
        // For now, just add at the end - this case is less common
        return;
      }
      // Moving to different container
      moveNodeToContainer(layout.root, activeId, overNode.id);
      return;
    }

    // If dropping on block or container child
    const overParent = findParentContainer(layout.root, overId);
    if (!overParent) return;

    // If moving within the same container, reorder
    if (
      activeParent.id === overParent.id &&
      activeParent.type === 'container'
    ) {
      const oldIndex = activeParent.children.findIndex(
        (child) => child.id === activeId
      );
      const newIndex = activeParent.children.findIndex(
        (child) => child.id === overId
      );

      if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
        const reorderRecursive = (node: LayoutNode): LayoutNode => {
          if (node.id === activeParent.id && node.type === 'container') {
            return {
              ...node,
              children: arrayMove(node.children, oldIndex, newIndex),
            };
          }
          if (node.type === 'container') {
            return {
              ...node,
              children: node.children.map(reorderRecursive),
            };
          }
          return node;
        };
        handleLayoutChange(reorderRecursive(layout.root));
        return;
      }
    }

    // Moving to different container
    if (overParent.id !== activeParent.id && overParent.type === 'container') {
      // Find the index of the element we're dropping on
      const targetIndex = overParent.children.findIndex(
        (child) => child.id === overId
      );
      // Insert before the target element (or at the end if target not found)
      const insertIndex = targetIndex !== -1 ? targetIndex : undefined;
      moveNodeToContainer(layout.root, activeId, overParent.id, insertIndex);
    }
  };

  const handleDragCancel = () => {
    setActiveId(null);
    setDraggedPlugin(null);
    setDragOverContainerId(null);
  };

  const updateNode = (nodeId: string, updates: Partial<LayoutNode>) => {
    if (!layout?.root) return;

    const updateNodeRecursive = (node: LayoutNode): LayoutNode => {
      if (node.id === nodeId) {
        return { ...node, ...updates } as LayoutNode;
      }
      if (node.type === 'container') {
        return {
          ...node,
          children: node.children.map(updateNodeRecursive),
        };
      }
      if (node.type === 'block' && node.children) {
        return { ...node, children: node.children.map(updateNodeRecursive) };
      }
      return node;
    };

    const newRoot = updateNodeRecursive(layout.root);
    setLayout((prev) => ({ ...prev, root: newRoot }));

    // Update selected node if it was modified
    if (selectedNodeId === nodeId) {
      setSelectedNode(findNodeById(newRoot, nodeId));
    }
  };

  const updateContentGridData = (gridId: string, data: Record<string, any>) => {
    if (!layout?.root) return;
    const walk = (node: LayoutNode): LayoutNode => {
      if (
        node.type === 'block' &&
        node.id === gridId &&
        node.plugin === 'content-grid'
      ) {
        const nextGridData: Record<string, any> = { ...(node.data || {}), ...data, ...(data._dark_colors ? { _dark_colors: { ...node.data?._dark_colors, ...data._dark_colors } } : {}) };
        const shareCardDesign =
          nextGridData.same_design_for_all_cards !== false;
        return {
          ...node,
          data: nextGridData,
          children: (node.children || []).map((child) => {
            if (child.type !== 'block' || child.plugin !== 'card') return child;
            if (!shareCardDesign) return child;
            return {
              ...child,
              data: applyGridCardTemplate(
                nextGridData,
                child.data || {},
                GRID_SHARED_CARD_FIELDS
              ),
            };
          }),
        };
      }
      if (node.type === 'container')
        return { ...node, children: node.children.map(walk) };
      if (node.type === 'block' && node.children)
        return { ...node, children: node.children.map(walk) };
      return node;
    };

    const newRoot = walk(layout.root);
    setLayout((previous) => ({ ...previous, root: newRoot }));
    if (selectedNodeId) setSelectedNode(findNodeById(newRoot, selectedNodeId));
  };

  const updateSharedGridCardData = (
    gridId: string,
    cardId: string,
    cardData: Record<string, any>,
    gridData: Record<string, any>
  ) => {
    if (!layout?.root) return;
    const definedGridData = Object.fromEntries(
      Object.entries(gridData).filter(([, value]) => value !== undefined)
    );
    const walk = (node: LayoutNode): LayoutNode => {
      if (
        node.type === 'block' &&
        node.id === gridId &&
        node.plugin === 'content-grid'
      ) {
        const nextGridData: Record<string, any> = { ...(node.data || {}), ...definedGridData, ...(definedGridData._dark_colors ? { _dark_colors: { ...node.data?._dark_colors, ...definedGridData._dark_colors } } : {}) };
        const shareCardDesign =
          nextGridData.same_design_for_all_cards !== false;
        return {
          ...node,
          data: nextGridData,
          children: (node.children || []).map((child) => {
            if (child.type !== 'block' || child.plugin !== 'card') return child;
            const sourceCardData =
              child.id === cardId ? cardData : child.data || {};
            return {
              ...child,
              data: shareCardDesign
                ? applyGridCardTemplate(
                    nextGridData,
                    sourceCardData,
                    GRID_SHARED_CARD_FIELDS
                  )
                : sourceCardData,
            };
          }),
        };
      }
      if (node.type === 'container')
        return { ...node, children: node.children.map(walk) };
      if (node.type === 'block' && node.children)
        return { ...node, children: node.children.map(walk) };
      return node;
    };

    const newRoot = walk(layout.root);
    setLayout((previous) => ({ ...previous, root: newRoot }));
    if (selectedNodeId) setSelectedNode(findNodeById(newRoot, selectedNodeId));
  };

  const handleSave = async (): Promise<boolean> => {
    if (isDemo || !layout || saving || loading || loadedPageIdRef.current !== id) return false;
    const load = pageLoadScopeRef.current.capture();

    const comparisonErrors = collectComparisonErrors(layout.root || {
      type: 'container',
      id: 'legacy-root',
      flex: { display: 'flex', flexDirection: 'column', flexWrap: 'nowrap', justifyContent: 'flex-start', alignItems: 'stretch' },
      children: (layout.blocks || []).map((block) => ({ type: 'block' as const, ...block })),
    });
    if (comparisonErrors.length > 0) {
      alert(text('Please fix the plan comparison before saving:') + '\n\n' + comparisonErrors.map((error) => text(error)).join('\n'));
      return false;
    }

    // Validate path
    if (!pagePath.startsWith('/')) {
      alert(text("Path must start with /"));
      return false;
    }

    let siteElementsSaved = false;
    let saveStage: 'site' | 'page' = 'site';
    try {
      setSaving(true);
      const navigationEditedAtSave = siteNavigationEditedRef.current;
      const footerEditedAtSave = siteFooterEditedRef.current;
      const loadedSiteElements = siteElementsLoaded ? null : await loadSiteElements();
      if (!load.isCurrent()) return false;
      if (!siteElementsLoaded && !loadedSiteElements) {
        alert(text("Could not load navigation and footer settings. Please try saving again."));
        return false;
      }
      const navigationData = loadedSiteElements && !navigationEditedAtSave
        ? loadedSiteElements.navigation
        : siteNavigationData;
      const footerData = loadedSiteElements && !footerEditedAtSave
        ? loadedSiteElements.footer
        : siteFooterData;

      const siteElementChanges: Partial<SiteElements> = {};
      if (JSON.stringify(navigationData) !== JSON.stringify(savedSiteNavigationRef.current)) {
        siteElementChanges.navigation = navigationData;
      }
      if (JSON.stringify(footerData) !== JSON.stringify(savedSiteFooterRef.current)) {
        siteElementChanges.footer = footerData;
      }
      if (Object.keys(siteElementChanges).length > 0 && !layout.localization?.site_elements) {
        await siteElementsApi.update(siteElementChanges, { paletteRevision: loadedSitePaletteRevisionRef.current });
        if (!load.isCurrent()) return false;
        if (siteElementChanges.navigation) savedSiteNavigationRef.current = navigationData;
        if (siteElementChanges.footer) savedSiteFooterRef.current = footerData;
        siteElementsSaved = true;
      }
      saveStage = 'page';

      // Include title in layout
      const layoutWithTitle: PageLayout = {
        ...layout,
        title: pageTitle || undefined,
        ...(layout.localization?.site_elements ? {
          localization: { ...layout.localization, site_elements: updateLegacySiteElements(layout.localization.site_elements, navigationData, footerData, navigationEditedAtSave, footerEditedAtSave) },
        } : {}),
      };

      if (id === 'new' || !id) {
        // Create new page
        const pageId = `page-${Date.now()}`;
        await pagesApi.create({
          id: pageId,
          path: pagePath,
          layout: layoutWithTitle,
        });
        if (!load.isCurrent()) return false;
        navigate(`/pages/${pageId}`);
      } else {
        // Update existing page
        await pagesApi.update(id, layoutWithTitle, pagePath, loadedPagePaletteRevisionRef.current);
        if (!load.isCurrent()) return false;
        setPage((prev) => (prev ? { ...prev, path: pagePath } : null));
      }
      return true;
    } catch (error) {
      if (!load.isCurrent()) return false;
      console.error('Failed to save page:', error);
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        const conflictMessage = text('This draft conflicts with the current site settings. Your draft is still open. Copy any unsaved changes before reloading the editor.');
        alert(siteElementsSaved
          ? text('Site settings were saved, but the page could not be saved.') + '\n\n' + conflictMessage
          : conflictMessage);
        return false;
      }
      alert(saveStage === 'site'
        ? text("Failed to save navigation or footer settings. The page was not saved.")
        : siteElementsSaved
          ? text("Site settings were saved, but the page could not be saved.")
          : text("Failed to save page. Please try again."));
      return false;
    } finally {
      if (load.isCurrent()) setSaving(false);
    }
  };

  const renderingRequest = (request: { layout: PageLayout; site_elements: SiteElements }) => {
    if (!isDemo || !demoAppearance || !demoAppearance.paletteChanged) return request;
    if (!siteElementsLoaded || loadedPageIdRef.current !== id) return applyDemoPalette(request, demoAppearance.config.colors, plugins);
    const snapshot = demoPaletteSnapshotRef.current;
    if (!snapshot || snapshot.colors !== demoAppearance.config.colors || snapshot.pageId !== id) {
      demoPaletteSnapshotRef.current = { colors: demoAppearance.config.colors, pageId: id, request: structuredClone(request) };
    }
    return applyDemoPalette(request, demoAppearance.config.colors, plugins, demoPaletteSnapshotRef.current!.request);
  };

  const handlePreview = async () => {
    if (isDemo) {
      if (!layout || !id || previewLoading) return;
      try {
        setPreviewLoading(true);
        const elements = siteElementsLoaded
          ? { navigation: siteNavigationData, footer: siteFooterData }
          : await loadSiteElements();
        if (!elements) throw new Error('Missing site elements');
        const html = await renderDemoPreview({
          page_id: id, path: pagePath,
          ...renderingRequest({
            layout: { ...layout, title: pageTitle || undefined },
            site_elements: { ...elements, navigation: navigationWithAppearanceFallback(elements.navigation, layout.appearance) },
          }),
        });
        const previewDocument = new DOMParser().parseFromString(html, 'text/html');
        if (demoAppearanceCss) {
          const style = previewDocument.createElement('style');
          style.textContent = demoAppearanceCss;
          previewDocument.head.append(style);
        }
        if (SITE_FONT_CHOICES.some(font => font.id === demoAppearance?.config.site_font)) {
          const link = previewDocument.createElement('link');
          link.rel = 'stylesheet';
          link.href = GOOGLE_FONTS_URL;
          previewDocument.head.append(link);
        }
        setDemoPreviewHtml('<!doctype html>' + previewDocument.documentElement.outerHTML);
        setPreviewOpen(true);
      } catch {
        alert(text('Could not open the preview. Please try again.'));
      } finally {
        setPreviewLoading(false);
      }
      return;
    }
    if (await handleSave()) {
      setPreviewRevision(Date.now());
      setPreviewOpen(true);
    }
  };

  useEffect(() => {
    const handleSaveShortcut = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        event.altKey ||
        event.shiftKey ||
        !(event.ctrlKey || event.metaKey) ||
        event.key.toLowerCase() !== 's'
      ) {
        return;
      }

      event.preventDefault();
      void handleSave();
    };

    window.addEventListener('keydown', handleSaveShortcut);
    return () => window.removeEventListener('keydown', handleSaveShortcut);
  });

  const handleCopySection = async () => {
    const currentRoot = latestLayoutRef.current?.root;
    if (!currentRoot || !selectedNodeId || selectedNodeId === currentRoot.id) return;
    const section = findNodeById(currentRoot, selectedNodeId);
    if (!section) return;
    const serialized = serializeSection(section);
    let copied = false;
    try {
      sessionStorage.setItem(SECTION_CLIPBOARD_KEY, serialized);
      sessionStorage.setItem(SECTION_CLIPBOARD_LOCAL_ONLY_KEY, 'true');
      copied = true;
    } catch { /* Clipboard may still be available. */ }
    try {
      await navigator.clipboard.writeText(serialized);
      copied = true;
      try { sessionStorage.removeItem(SECTION_CLIPBOARD_LOCAL_ONLY_KEY); } catch { /* Storage is optional. */ }
    } catch { /* Same-tab copy works without clipboard permission. */ }
    setSectionClipboardStatus(copied ? 'Section copied. Open another page and choose Paste section.' : 'Could not copy this section.');
  };

  const handlePasteSection = async () => {
    if (!layout?.root) return;
    const pasteScope = pageLoadScopeRef.current.capture();
    let section: LayoutNode | null = null;
    try {
      if (sessionStorage.getItem(SECTION_CLIPBOARD_LOCAL_ONLY_KEY) === 'true') {
        section = parseSection(sessionStorage.getItem(SECTION_CLIPBOARD_KEY) || '');
      }
    } catch { /* Storage is optional. */ }
    if (!section) {
      try { section = parseSection(await navigator.clipboard.readText()); } catch { /* Fall back to the last section copied in this tab. */ }
    }
    if (!section) {
      try { section = parseSection(sessionStorage.getItem(SECTION_CLIPBOARD_KEY) || ''); } catch { /* Storage is optional. */ }
    }
    if (!pasteScope.isCurrent()) return;
    if (!section) {
      setSectionClipboardStatus('Copy a section in BenriCMS before pasting it here.');
      return;
    }
    const knownPlugins = new Set(plugins.map(plugin => plugin.id));
    const supported = (node: LayoutNode): boolean => (node.type !== 'block' || knownPlugins.has(node.plugin)) && (node.children ?? []).every(supported);
    if (!supported(section)) {
      setSectionClipboardStatus('This section uses a component that is unavailable on this website.');
      return;
    }
    const currentRoot = latestLayoutRef.current?.root;
    if (!currentRoot) return;
    const result = pasteSection(currentRoot, section, selectedNodeId || undefined);
    if (!result) return;
    handleLayoutChange(result.root);
    handleNodeSelect(result.copy.id, result.root);
    setSidebarOpen(true);
    setPaletteOpen(false);
    setSectionClipboardStatus('Section pasted.');
  };

  const handleDuplicateSection = () => {
    if (!layout?.root || !selectedNodeId) return;
    const result = duplicateSection(layout.root, selectedNodeId);
    if (!result) return;
    handleLayoutChange(result.root);
    handleNodeSelect(result.copy.id, result.root);
    setPaletteOpen(false);
  };

  const handleDeleteNode = (nodeId: string) => {
    if (!layout?.root) return;
    if (nodeId === layout.root.id) {
      alert(text("Cannot delete root container"));
      return;
    }

    if (
      !confirm(
        text("Remove this whole block from the page? This cannot be undone after you save.")
      )
    ) {
      return;
    }

    const deleteNodeRecursive = (node: LayoutNode): LayoutNode | null => {
      if (node.type === 'container') {
        const filteredChildren = node.children
          .filter((child) => child.id !== nodeId)
          .map(deleteNodeRecursive)
          .filter((n): n is LayoutNode => n !== null);

        return {
          ...node,
          children: filteredChildren,
        };
      }
      if (node.type === 'block' && node.children) {
        const filteredChildren = node.children
          .filter((child) => child.id !== nodeId)
          .map(deleteNodeRecursive)
          .filter((n): n is LayoutNode => n !== null);
        return { ...node, children: filteredChildren };
      }
      return node.id === nodeId ? null : node;
    };

    const newRoot = deleteNodeRecursive(layout.root);
    if (newRoot) {
      setLayout((prev) => ({ ...prev, root: newRoot }));
      if (selectedNodeId === nodeId) {
        handleNodeSelect(null);
      } else if (selectedNodeId) {
        setSelectedNode(findNodeById(newRoot, selectedNodeId));
      }
    }
  };

  const restoreLayoutFromHistory = (nextLayout: PageLayout) => {
    restoringLayoutHistoryRef.current = true;
    layoutHistoryRef.current.current = nextLayout;
    setLayout(nextLayout);

    if (selectedNodeId && nextLayout.root) {
      const restoredSelection = findNodeById(nextLayout.root, selectedNodeId);
      setSelectedNode(restoredSelection);
      if (!restoredSelection) {
        setSelectedNodeId(null);
        setSelectedPagePart('page');
      }
    }
  };

  const undoLayoutChange = () => {
    const history = layoutHistoryRef.current;
    const previousLayout = history.past[history.past.length - 1];
    if (!previousLayout || !history.current) return;

    history.past = history.past.slice(0, -1);
    history.future = [history.current, ...history.future].slice(
      0,
      LAYOUT_HISTORY_LIMIT
    );
    restoreLayoutFromHistory(previousLayout);
  };

  const redoLayoutChange = () => {
    const history = layoutHistoryRef.current;
    const nextLayout = history.future[0];
    if (!nextLayout || !history.current) return;

    history.future = history.future.slice(1);
    history.past = [...history.past, history.current].slice(
      -LAYOUT_HISTORY_LIMIT
    );
    restoreLayoutFromHistory(nextLayout);
  };

  useEffect(() => {
    const handleLayoutHistoryShortcut = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        event.defaultPrevented ||
        event.altKey ||
        event.shiftKey ||
        isTextEditingTarget(event.target) ||
        !(event.ctrlKey || event.metaKey)
      ) {
        return;
      }

      const key = event.key.toLowerCase();
      if (key === 'z') {
        event.preventDefault();
        undoLayoutChange();
      } else if (key === 'y') {
        event.preventDefault();
        redoLayoutChange();
      }
    };

    window.addEventListener('keydown', handleLayoutHistoryShortcut);
    return () =>
      window.removeEventListener('keydown', handleLayoutHistoryShortcut);
  }, [selectedNodeId]);

  useEffect(() => {
    const handleSectionDeleteShortcut = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        (event.key !== 'Delete' && event.key !== 'Backspace') ||
        isTextEditingTarget(event.target) ||
        !sidebarOpen ||
        sidebarView !== 'editor' ||
        !selectedNodeId ||
        selectedNodeId === layout?.root?.id
      ) {
        return;
      }

      event.preventDefault();
      handleDeleteNode(selectedNodeId);
    };

    window.addEventListener('keydown', handleSectionDeleteShortcut);
    return () =>
      window.removeEventListener('keydown', handleSectionDeleteShortcut);
  }, [layout, selectedNodeId, sidebarOpen, sidebarView]);

  const handleMoveNode = (
    nodeId: string,
    targetParentId: string,
    targetIndex: number
  ) => {
    if (!layout?.root) return;
    if (nodeId === layout.root.id) {
      alert(text("Cannot move root container"));
      return;
    }

    const result = reorderSliderElement(
      layout.root,
      targetParentId,
      nodeId,
      targetIndex,
      selectedNodeId
    );
    if (result.root === layout.root) return;
    setLayout((prev) => ({ ...prev, root: result.root }));
    setSelectedNode(result.selectedNode);
  };

  if (loading) {
    return <div className="page-editor-loading">{text("Loading...")}</div>;
  }

  if (!layout) {
    return <div className="page-editor-error">{text("Failed to load layout")}</div>;
  }

  const demoRendering = renderingRequest({
    layout,
    site_elements: { navigation: navigationWithAppearanceFallback(siteNavigationData, layout.appearance), footer: siteFooterData },
  });

  const updatePageSeo = (updates: Partial<PageSeoSettings>) => {
    setLayout((current) =>
      current
        ? {
            ...current,
            seo: {
              ...current.seo,
              ...updates,
            },
          }
        : current
    );
  };

  const seoPreview = resolvePageSeoPreview(
    layout.seo,
    pageTitle,
    pagePath,
    seoSiteSettings,
    layout.browser_title,
    siteIdentity?.title,
    {
      title: text('Untitled page'),
      description: text('Add a page description to preview how this result may appear.'),
    }
  );

  const selectedPlugin =
    selectedNode?.type === 'block'
      ? plugins.find((p) => p.id === selectedNode.plugin)
      : undefined;
  const selectedNodeParent =
    selectedNode && layout?.root
      ? findParentNode(layout.root, selectedNode.id)
      : null;
  const selectedNodeParentLabel =
    selectedNodeParent?.type === 'container'
      ? selectedNodeParent.flex.flexDirection.startsWith('row')
        ? text("Row")
        : text("Column")
      : undefined;
  const selectedSliderBreadcrumb =
    selectedNode && layout?.root
      ? getSliderChildBreadcrumb(layout.root, selectedNode.id)
      : null;
  const selectedNodeIsSliderChild = Boolean(selectedSliderBreadcrumb);
  const selectedCardIsInGrid =
    selectedNode?.type === 'block' &&
    selectedNode.plugin === 'card' &&
    selectedNodeParent?.type === 'block' &&
    selectedNodeParent.plugin === 'content-grid';
  const selectedCardUsesSharedGridDesign =
    selectedCardIsInGrid &&
    selectedNodeParent?.type === 'block' &&
    selectedNodeParent.data?.same_design_for_all_cards !== false;

  // Check if selected plugin uses inline editing
  const selectedPluginUsesInlineEditing =
    selectedPlugin?.ui_config?.inline_editing === true;

  const activeNode =
    activeId && layout?.root ? findNodeById(layout.root, activeId) : null;
  const navigationPlugin = plugins.find((p) => p.id === 'nav-bar');
  const footerPlugin = plugins.find((p) => p.id === 'footer');
  const contentPlugins = plugins.filter(
    (plugin) => !SITE_ELEMENT_PLUGIN_IDS.has(plugin.id)
  );
  const handleNavbarElementSelect = (target: NavbarEditorTarget) => {
    setPaletteOpen(false);
    setSidebarOpen(true);
    setSidebarView('navigation');
    setSelectedPagePart('navigation');
    setSelectedNodeId(null);
    setSelectedNode(null);
    setNavbarEditorTarget(target);
  };

  const handleFooterElementSelect = (target: FooterEditorTarget) => {
    setPaletteOpen(false);
    setSidebarOpen(true);
    setSidebarView('footer');
    setSelectedPagePart('footer');
    setSelectedNodeId(null);
    setSelectedNode(null);
    setFooterEditorTarget(target);
  };

  const handleHeroElementSelect = (
    nodeId: string,
    target: HeroEditorTarget
  ) => {
    if (!layout?.root) return;
    const node = findNodeById(layout.root, nodeId);
    if (!node || node.type !== 'block' || node.plugin !== 'hero') return;

    setPaletteOpen(false);
    setSidebarOpen(true);
    setSidebarView('editor');
    setSelectedNodeId(nodeId);
    setSelectedNode(node);
    setHeroEditorTarget(target);
  };

  const handleCardElementSelect = (
    nodeId: string,
    target: CardEditorTarget
  ) => {
    if (!layout?.root) return;
    const node = findNodeById(layout.root, nodeId);
    if (
      !node ||
      node.type !== 'block' ||
      (node.plugin !== 'card' && node.plugin !== 'slider')
    )
      return;

    setPaletteOpen(false);
    setSidebarOpen(true);
    setSidebarView('editor');
    setSelectedPagePart(null);
    setSelectedNodeId(nodeId);
    setSelectedNode(node);
    setCardEditorTarget(target);
  };

  const handleCounterElementSelect = (
    nodeId: string,
    target: CounterEditorTarget
  ) => {
    if (!layout?.root) return;
    const node = findNodeById(layout.root, nodeId);
    if (!node || node.type !== 'block' || node.plugin !== 'counter') return;

    setPaletteOpen(false);
    setSidebarOpen(true);
    setSidebarView('editor');
    setSelectedPagePart(null);
    setSelectedNodeId(nodeId);
    setSelectedNode(node);
    setCounterEditorTarget(target);
  };

  const handleCtaSectionElementSelect = (
    nodeId: string,
    target: CtaSectionEditorTarget
  ) => {
    if (!layout?.root) return;
    const node = findNodeById(layout.root, nodeId);
    if (!node || node.type !== 'block' || node.plugin !== 'cta-section') return;

    setPaletteOpen(false);
    setSidebarOpen(true);
    setSidebarView('editor');
    setSelectedNodeId(nodeId);
    setSelectedNode(node);
    setCtaSectionEditorTarget(target);
  };

  const handleFeatureGridElementSelect = (
    nodeId: string,
    target: FeatureGridEditorTarget
  ) => {
    if (!layout?.root) return;
    const node = findNodeById(layout.root, nodeId);
    if (!node || node.type !== 'block' || node.plugin !== 'feature-grid')
      return;

    setPaletteOpen(false);
    setSidebarOpen(true);
    setSidebarView('editor');
    setSelectedPagePart(null);
    setSelectedNodeId(nodeId);
    setSelectedNode(node);
    setFeatureGridEditorTarget(target);
  };

  const handleGalleryElementSelect = (
    nodeId: string,
    target: GalleryEditorTarget
  ) => {
    if (!layout?.root) return;
    const node = findNodeById(layout.root, nodeId);
    if (!node || node.type !== 'block' || node.plugin !== 'gallery') return;

    setPaletteOpen(false);
    setSidebarOpen(true);
    setSidebarView('editor');
    setSelectedPagePart(null);
    setSelectedNodeId(nodeId);
    if (selectedNodeId !== nodeId) setSelectedNode(node);
    setGalleryEditorTarget(target);
  };

  const colorAppearanceEnabled = siteNavigationData.appearance?.enabled === true;
  const defaultColorMode = siteNavigationData.appearance?.default_mode;
  const followsDarkAppearance = defaultColorMode === 'dark' ||
    (defaultColorMode !== 'light' && systemDark);

  return (
    <ColorAppearanceContext.Provider value={{
      enabled: colorAppearanceEnabled,
      mode: colorPreviewMode || (colorAppearanceEnabled && followsDarkAppearance ? 'dark' : 'light'),
      previewMode: colorAppearanceEnabled ? colorPreviewMode : undefined,
      setMode: setColorPreviewMode,
    }}>
    <DndContext
      sensors={sensors}
      collisionDetection={pageCollisionDetection}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div className={isDemo ? "page-editor page-editor--demo" : "page-editor"}>
        <div className="page-editor-header">
          <div className="page-editor-header-left">
            <ActionButton
              onClick={() => navigate('/pages')}
              variant="secondary" size="sm"
            >
               {text("← Back")} </ActionButton>
            <div className="page-editor-heading">
              <span>
                {id === 'new'
                  ? text("Create page")
                  : isNotFoundPage
                    ? text("Page not found design")
                    : text("Page editor")}
              </span>
              <h2>
                {id === 'new' ? text("New page") : pageTitle || text("Untitled page")}
              </h2>
              {id !== 'new' && <small>{page?.path || id}</small>}
            </div>
          </div>
          <div className="page-editor-header-right">
            <ActionButton size="sm" onClick={handlePasteSection} disabled={!layout?.root}>{text("Paste section")}</ActionButton>
            <ActionButton
              onClick={() => void handlePreview()}
              variant="secondary" size="sm"
              disabled={id === 'new' || !id || saving || previewLoading}
              title={text("Preview Page")}
            >
              {previewLoading ? text("Preparing preview…") : saving ? text("Saving…") : text("👁️ Preview")}
            </ActionButton>
            <ActionButton
              onClick={handleSave}
              disabled={isDemo || saving}
              title={isDemo ? text("Pages cannot be saved in the demo.") : undefined}
              variant="primary"
            >
              {saving ? text("Saving...") : text("Save Page")}
            </ActionButton>
          </div>
        </div>

        {sectionClipboardStatus && <p className="section-copy-status" role="status">{text(sectionClipboardStatus)}</p>}

        {previewOpen && id && id !== 'new' && (
          <div
            className="preview-modal-overlay"
            onClick={() => setPreviewOpen(false)}
          >
            <div className="preview-modal" onClick={(e) => e.stopPropagation()}>
              <div className="preview-modal-header">
                <h3>{text("Page Preview")}</h3>
                <div className="preview-modal-actions">
                  {isDemo ? (
                    <ActionButton variant="secondary" size="sm" disabled title={text('Preview is only available in this popup in the demo.')}>
                      {text('Open in New Tab ↗')}
                    </ActionButton>
                  ) : (
                  <a
                    href={`/api/preview/${id}?revision=${previewRevision}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-slot="button" data-variant="secondary" data-size="sm"
                  >
                     {text("Open in New Tab ↗")} </a>
                  )}
                  <ActionButton
                    onClick={() => setPreviewOpen(false)}
                    variant="secondary" size="sm"
                  >
                     {text("✕ Close")} </ActionButton>
                </div>
              </div>
              <div className="preview-modal-content">
                <iframe
                  src={isDemo ? undefined : `/api/preview/${id}?revision=${previewRevision}`}
                  srcDoc={isDemo ? demoPreviewHtml : undefined}
                  sandbox={isDemo ? 'allow-scripts allow-same-origin' : undefined}
                  title={text("Page Preview")}
                  className="preview-modal-iframe"
                />
              </div>
            </div>
          </div>
        )}

        <div className="page-editor-content">
          {!sidebarOpen && (
            <button
              type="button"
              className="page-editor-sidebar-toggle page-editor-sidebar-toggle--outside"
              onClick={handleEditingSidebarOpen}
              aria-label={text("Show editing sidebar")}
              title={text("Show editing sidebar")}
            >
              <EditPanelIcon />
            </button>
          )}
          <div
            className={`page-editor-sidebar ${sidebarOpen ? 'page-editor-sidebar--open' : 'page-editor-sidebar--closed'}`}
          >
            <div className="page-editor-sidebar-nav">
              <button
                type="button"
                className={`page-editor-sidebar-icon-button ${sidebarView === 'appearance' ? 'page-editor-sidebar-icon-button--active' : ''}`}
                onClick={
                  sidebarView === 'appearance'
                    ? () => handlePagePartSelect('page')
                    : handleAppearanceSettingsSelect
                }
                aria-label={
                  sidebarView === 'appearance'
                    ? text("Close site appearance settings")
                    : text("Site appearance settings")
                }
                title={
                  sidebarView === 'appearance'
                    ? text("Close site appearance settings")
                    : text("Site appearance settings")
                }
              >
                {sidebarView === 'appearance' ? (
                  <CloseIcon />
                ) : (
                  <PageSettingsIcon />
                )}
              </button>
              {sidebarOpen && (
                <button
                  type="button"
                  className="page-editor-sidebar-toggle page-editor-sidebar-toggle--inside"
                  onClick={() => setSidebarOpen(false)}
                  aria-label={text("Hide editing sidebar")}
                  title={text("Hide editing sidebar")}
                >
                  <CollapsePanelIcon />
                </button>
              )}
            </div>

            {sidebarView === 'navigation' ? (
              <div className="page-editor-sidebar-content page-editor-sidebar-content--fixed-actions">
                <div className="page-part-editor">
                  <div className="page-part-editor-header">
                    <button
                      type="button"
                      className="page-part-editor-breadcrumb-link"
                      onClick={() => handlePagePartSelect('page')}
                    >
                       {text("Layers")} </button>
                    <span
                      className="page-part-editor-breadcrumb-separator"
                      aria-hidden="true"
                    >
                      /
                    </span>
                    {navbarEditorTarget.type === 'menuItem' ? (
                      <>
                        <button
                          type="button"
                          className="page-part-editor-breadcrumb-link"
                          onClick={() =>
                            setNavbarEditorTarget({ type: 'elements' })
                          }
                        >
                           {text("Navigation")} </button>
                        <span
                          className="page-part-editor-breadcrumb-separator"
                          aria-hidden="true"
                        >
                          /
                        </span>
                        <h3 aria-current="page">{text("Menu Item")}</h3>
                      </>
                    ) : (
                      <h3 aria-current="page">{text("Navigation")}</h3>
                    )}
                  </div>
                  {navigationPlugin ? (
                    <NavbarSettingsEditor
                      pageRoot={layout?.root}
                      pagePath={pagePath}
                      plugin={navigationPlugin}
                      data={siteNavigationData}
                      appearanceFallback={layout?.appearance}
                      target={navbarEditorTarget}
                      onTargetChange={setNavbarEditorTarget}
                      onChange={updateSiteNavigationData}
                      hiddenOnPage={layout?.hideNavigation === true}
                      onHiddenOnPageChange={(hideNavigation) =>
                        setLayout((current) =>
                          current ? { ...current, hideNavigation } : current
                        )
                      }
                      onSave={() => {
                        void handleSave();
                      }}
                      saving={saving}
                    />
                  ) : (
                    <div className="page-editor-sidebar-empty">
                      <p>{text("Navigation plugin is not available")}</p>
                    </div>
                  )}
                </div>
              </div>
            ) : sidebarView === 'footer' ? (
              <div className="page-editor-sidebar-content">
                <div className="page-part-editor">
                  <div className="page-part-editor-header">
                    <button
                      type="button"
                      className="page-part-editor-breadcrumb-link"
                      onClick={() => handlePagePartSelect('page')}
                    >
                       {text("Layers")} </button>
                    <span
                      className="page-part-editor-breadcrumb-separator"
                      aria-hidden="true"
                    >
                      /
                    </span>
                    {getFooterBreadcrumbLabel(footerEditorTarget) ? (
                      <>
                        <button
                          type="button"
                          className="page-part-editor-breadcrumb-link"
                          onClick={() =>
                            setFooterEditorTarget({ type: 'elements' })
                          }
                        >
                           {text("Footer")} </button>
                        <span
                          className="page-part-editor-breadcrumb-separator"
                          aria-hidden="true"
                        >
                          /
                        </span>
                        <h3 aria-current="page">
                          {text(getFooterBreadcrumbLabel(footerEditorTarget) || "")}
                        </h3>
                      </>
                    ) : (
                      <h3 aria-current="page">{text("Footer")}</h3>
                    )}
                  </div>
                  {footerPlugin ? (
                    <FooterSettingsEditor
                      plugin={footerPlugin}
                      data={siteFooterData}
                      target={footerEditorTarget}
                      onTargetChange={setFooterEditorTarget}
                      onChange={updateSiteFooterData}
                      hiddenOnPage={layout?.hideFooter === true}
                      onHiddenOnPageChange={(hideFooter) =>
                        setLayout((current) =>
                          current ? { ...current, hideFooter } : current
                        )
                      }
                      onSave={() => {
                        void handleSave();
                      }}
                      saving={saving}
                    />
                  ) : (
                    <div className="page-editor-sidebar-empty">
                      <p>{text("Footer plugin is not available")}</p>
                    </div>
                  )}
                </div>
              </div>
            ) : sidebarView === 'appearance' ? (
              <div className="page-editor-sidebar-content">
                <div className="page-part-editor">
                  <div className="page-part-editor-header">
                    <h3>{text("Site appearance")}</h3>
                  </div>
                  <Settings embedded onIdentityChange={setSiteIdentity} />
                </div>
              </div>
            ) : (
              <>
                {layout?.root && (
                  <LayersPanel
                    root={layout.root}
                    plugins={contentPlugins}
                    selectedNodeId={selectedNodeId}
                    selectedPagePart={selectedPagePart}
                    hoveredNodeId={hoveredNodeId}
                    onNodeSelect={handleNodeSelect}
                    onPagePartSelect={handlePagePartSelect}
                    onNodeHover={setHoveredNodeId}
                    onNodeMove={handleMoveNode}
                  />
                )}
                <BlockPalette
                  plugins={contentPlugins}
                  isOpen={paletteOpen}
                  onToggle={() => setPaletteOpen((open) => !open)}
                />
                <div
                  className={`page-editor-sidebar-content ${
                    paletteOpen
                      ? 'page-editor-sidebar-content--palette-open'
                      : ''
                  }`}
                >
                  {selectedPagePart === 'page' ? (
                    <div className="page-settings-panel page-settings-panel--sidebar">
                      <div className="page-settings-section">
                        <div className="page-settings-section-title">{text("Page")}</div>
                        <div className="page-settings-fields">
                          <div className="page-settings-field">
                            <label htmlFor="page-path">{text("Route (URL path)")}</label>
                            <Input
                              id="page-path"
                              type="text"
                              value={pagePath}
                              onChange={(e) => setPagePath(e.target.value)}
                              placeholder="/about"
                            />
                            <span className="page-settings-hint">
                               {text("Must start with /")} </span>
                          </div>
                          <div className="page-settings-field">
                            <label htmlFor="page-title">{text("Working name")}</label>
                            <Input
                              id="page-title"
                              type="text"
                              value={pageTitle}
                              onChange={(e) => setPageTitle(e.target.value)}
                              placeholder={text("About Us")}
                            />
                            <span className="page-settings-hint">
                               {text("Used to identify this page in the editor.")} </span>
                          </div>
                          <div className="page-settings-field">
                            <label htmlFor="page-browser-title">{text("Browser title")}</label>
                            <Input
                              id="page-browser-title"
                              type="text"
                              maxLength={200}
                              value={layout.browser_title || ''}
                              onChange={(event) => {
                                const browser_title = event.target.value;
                                setLayout((current) =>
                                  current ? { ...current, browser_title } : current
                                );
                              }}
                              placeholder={
                                (seoPlugin && layout.seo?.title?.trim()) || siteIdentity?.title || text("Use website title")
                              }
                              aria-describedby="page-browser-title-hint"
                            />
                            <span id="page-browser-title-hint" className="page-settings-hint">
                              {seoPlugin && layout.seo?.title?.trim()
                                ? text("Optional public title for this page. Leave empty to use the search title.")
                                : text("Optional public title for this page. Leave empty to use the website title.")}
                            </span>
                          </div>
                        </div>
                      </div>
                      {seoPlugin && (
                      <div className="page-settings-section page-plugin-settings-card page-plugin-settings-card--seo">
                        <AccordionSection title="SEO">
                        <div className="page-plugin-settings-header">
                          <span className="page-plugin-settings-icon" aria-hidden="true">
                            {seoPlugin.metadata?.icon || '⌕'}
                          </span>
                          <div>
                            <div className="page-plugin-settings-name">
                              SEO
                              <span>{text("Plugin")}</span>
                            </div>
                            <p>{text("Search appearance supplied by the SEO plugin.")}</p>
                          </div>
                          <Link
                            className="page-plugin-settings-link"
                            to="/plugins/seo"
                            title={text("Configure site-wide SEO defaults")}
                          >
                             {text("Configure")} </Link>
                        </div>
                        <div className="page-settings-fields">
                          <div className="page-settings-field">
                            <label htmlFor="seo-title">{text("Search title")}</label>
                            <Input
                              id="seo-title"
                              type="text"
                              maxLength={200}
                              value={layout.seo?.title || ''}
                              onChange={(event) =>
                                updatePageSeo({ title: event.target.value })
                              }
                              placeholder={
                                layout.browser_title || siteIdentity?.title || pageTitle || text("Use website title")
                              }
                            />
                            {layout.browser_title?.trim() && (
                              <span className="page-settings-hint">
                                {text("The Browser title overrides this title.")}
                              </span>
                            )}
                          </div>
                          <div className="page-settings-field">
                            <label htmlFor="seo-description">{text("Search description")}</label>
                            <Textarea
                              id="seo-description"
                              rows={4}
                              maxLength={500}
                              value={layout.seo?.description || ''}
                              onChange={(event) =>
                                updatePageSeo({ description: event.target.value })
                              }
                              placeholder={text("Inherit the site default")}
                            />
                            <span className="page-settings-hint">
                              {layout.seo?.description?.length || 0}/500
                            </span>
                          </div>
                          <div className="page-settings-field">
                            <label htmlFor="seo-social-title">{text("Social title")}</label>
                            <Input
                              id="seo-social-title"
                              type="text"
                              maxLength={200}
                              value={layout.seo?.social_title || ''}
                              onChange={(event) =>
                                updatePageSeo({ social_title: event.target.value })
                              }
                              placeholder={text("Inherit the effective search title")}
                            />
                          </div>
                          <div className="page-settings-field">
                            <label htmlFor="seo-social-description">
                               {text("Social description")} </label>
                            <Textarea
                              id="seo-social-description"
                              rows={3}
                              maxLength={500}
                              value={layout.seo?.social_description || ''}
                              onChange={(event) =>
                                updatePageSeo({
                                  social_description: event.target.value,
                                })
                              }
                              placeholder={text("Inherit the effective search description")}
                            />
                            <span className="page-settings-hint">
                              {layout.seo?.social_description?.length || 0}/500
                            </span>
                          </div>
                          <div className="page-settings-field">
                            <label htmlFor="seo-canonical">{text("Canonical URL")}</label>
                            <Input
                              id="seo-canonical"
                              type="url"
                              value={layout.seo?.canonical_url || ''}
                              onChange={(event) =>
                                updatePageSeo({ canonical_url: event.target.value })
                              }
                              placeholder={text("Generated from the public site URL")}
                            />
                          </div>
                          <div className="page-settings-field">
                            <label htmlFor="seo-social-image">{text("Social image")}</label>
                            <Input
                              id="seo-social-image"
                              type="text"
                              value={layout.seo?.social_image || ''}
                              onChange={(event) =>
                                updatePageSeo({ social_image: event.target.value })
                              }
                              placeholder="/uploads/social-card.jpg"
                            />
                          </div>
                          <div className="page-seo-preview" aria-label={text("Search result preview")}>
                            <span>{seoPreview.canonical}</span>
                            <strong>{seoPreview.title}</strong>
                            <p>{seoPreview.description}</p>
                          </div>
                          <div className="page-seo-social-preview" aria-label={text("Social sharing preview")}>
                            {seoPreview.socialImage && (
                              <div
                                className="page-seo-social-preview-image"
                                style={{
                                  backgroundImage: `url(${seoPreview.socialImage})`,
                                }}
                                role="img"
                                aria-label={text("Effective social sharing image")}
                              />
                            )}
                            <div>
                              <small>{seoSiteSettings?.site_name || 'Social preview'}</small>
                              <strong>{seoPreview.socialTitle}</strong>
                              <p>{seoPreview.socialDescription}</p>
                            </div>
                          </div>
                          <div className="page-settings-field">
                            <label htmlFor="seo-index">{text("Indexing")}</label>
                            <NativeSelect
                              id="seo-index"
                              value={
                                layout.seo?.index === undefined
                                  ? 'inherit'
                                  : layout.seo.index
                                    ? 'index'
                                    : 'noindex'
                              }
                              onChange={(event) =>
                                updatePageSeo({
                                  index:
                                    event.target.value === 'inherit'
                                      ? undefined
                                      : event.target.value === 'index',
                                })
                              }
                            >
                              <option value="inherit">{text("Use site default")}</option>
                              <option value="index">{text("Allow indexing")}</option>
                              <option value="noindex">{text("Prevent indexing")}</option>
                            </NativeSelect>
                          </div>
                          <div className="page-settings-field">
                            <label htmlFor="seo-follow">{text("Link following")}</label>
                            <NativeSelect
                              id="seo-follow"
                              value={
                                layout.seo?.follow === undefined
                                  ? 'inherit'
                                  : layout.seo.follow
                                    ? 'follow'
                                    : 'nofollow'
                              }
                              onChange={(event) =>
                                updatePageSeo({
                                  follow:
                                    event.target.value === 'inherit'
                                      ? undefined
                                      : event.target.value === 'follow',
                                })
                              }
                            >
                              <option value="inherit">{text("Use site default")}</option>
                              <option value="follow">{text("Allow link following")}</option>
                              <option value="nofollow">{text("Prevent link following")}</option>
                            </NativeSelect>
                          </div>
                          <div className="page-settings-field">
                            <label htmlFor="seo-sitemap-inclusion">{text("Sitemap inclusion")}</label>
                            <NativeSelect
                              id="seo-sitemap-inclusion"
                              value={
                                layout.seo?.include_in_sitemap === undefined
                                  ? 'inherit'
                                  : layout.seo.include_in_sitemap
                                    ? 'include'
                                    : 'exclude'
                              }
                              onChange={(event) =>
                                updatePageSeo({
                                  include_in_sitemap:
                                    event.target.value === 'inherit'
                                      ? undefined
                                      : event.target.value === 'include',
                                })
                              }
                            >
                              <option value="inherit">{text("Use plugin default")}</option>
                              <option value="include">{text("Include in sitemap")}</option>
                              <option value="exclude">{text("Exclude from sitemap")}</option>
                            </NativeSelect>
                          </div>
                          <div className="page-settings-field">
                            <label htmlFor="seo-sitemap-priority">{text("Sitemap priority")}</label>
                            <Input
                              id="seo-sitemap-priority"
                              type="number"
                              min="0"
                              max="1"
                              step="0.1"
                              value={layout.seo?.sitemap_priority ?? ''}
                              onChange={(event) =>
                                updatePageSeo({
                                  sitemap_priority: event.target.value
                                    ? Number(event.target.value)
                                    : undefined,
                                })
                              }
                              placeholder="0.5"
                            />
                            <span className="page-settings-hint">
                               {text("Optional hint from 0.0 to 1.0")} </span>
                          </div>
                          <div className="page-settings-field">
                            <label htmlFor="seo-change-frequency">{text("Change frequency")}</label>
                            <NativeSelect
                              id="seo-change-frequency"
                              value={layout.seo?.change_frequency || ''}
                              onChange={(event) =>
                                updatePageSeo({
                                  change_frequency:
                                    (event.target.value || undefined) as
                                      | PageSeoSettings['change_frequency']
                                      | undefined,
                                })
                              }
                            >
                              <option value="">{text("Not specified")}</option>
                              <option value="always">{text("Always")}</option>
                              <option value="hourly">{text("Hourly")}</option>
                              <option value="daily">{text("Daily")}</option>
                              <option value="weekly">{text("Weekly")}</option>
                              <option value="monthly">{text("Monthly")}</option>
                              <option value="yearly">{text("Yearly")}</option>
                              <option value="never">{text("Never")}</option>
                            </NativeSelect>
                          </div>
                        </div>
                        </AccordionSection>
                      </div>
                      )}
                      <div className="page-settings-section page-settings-section--advanced">
                        <div className="page-settings-section-title">
                           {text("Page layers")} </div>
                        <div className="page-settings-switches">
                          <SwitchField
                            isSelected={layout.hideNavigation === true}
                            onChange={(hideNavigation) =>
                              setLayout((current) =>
                                current
                                  ? { ...current, hideNavigation }
                                  : current
                              )
                            }
                          >
                            <SwitchButton className="page-settings-switch">
                              <span
                                className="page-settings-switch-control"
                                aria-hidden="true"
                              >
                                <span className="page-settings-switch-thumb" />
                              </span>
                              <span>
                                <span className="page-settings-switch-label">
                                   {text("Hide navigation on this page")} </span>
                                <span className="page-settings-switch-hint">
                                   {text("The site navigation remains available on other pages.")} </span>
                              </span>
                            </SwitchButton>
                          </SwitchField>
                          <SwitchField
                            isSelected={layout.hideFooter === true}
                            onChange={(hideFooter) =>
                              setLayout((current) =>
                                current ? { ...current, hideFooter } : current
                              )
                            }
                          >
                            <SwitchButton className="page-settings-switch">
                              <span
                                className="page-settings-switch-control"
                                aria-hidden="true"
                              >
                                <span className="page-settings-switch-thumb" />
                              </span>
                              <span>
                                <span className="page-settings-switch-label">
                                   {text("Hide footer on this page")} </span>
                                <span className="page-settings-switch-hint">
                                   {text("The site footer remains available on other pages.")} </span>
                              </span>
                            </SwitchButton>
                          </SwitchField>
                        </div>
                      </div>
                    </div>
                  ) : selectedNode && layout.root ? (
                    <>
                      {selectedNode.id !== layout.root.id && selectedNodeParent?.type === 'container' && (
                        <div className="section-copy-actions">
                          <ActionButton size="sm" onClick={handleDuplicateSection}>{text("Duplicate section")}</ActionButton>
                          <ActionButton size="sm" onClick={handleCopySection}>{text("Copy section")}</ActionButton>
                        </div>
                      )}
                      {selectedNodeIsSliderChild && selectedSliderBreadcrumb && (
                          <div className="layout-child-breadcrumb">
                            <button
                              type="button"
                              className="page-part-editor-breadcrumb-link"
                              onClick={() => {
                                const action = sliderBreadcrumbAction(
                                  selectedSliderBreadcrumb.sliderId,
                                  'slider'
                                );
                                handleNodeSelect(action.selectedNodeId);
                                setCardEditorTarget({ type: action.editorTarget });
                              }}
                            >
                               {text("Slider")} </button>
                            <span
                              className="page-part-editor-breadcrumb-separator"
                              aria-hidden="true"
                            >
                              /
                            </span>
                            <button
                              type="button"
                              className="page-part-editor-breadcrumb-link"
                              onClick={() => {
                                const action = sliderBreadcrumbAction(
                                  selectedSliderBreadcrumb.sliderId,
                                  'slide'
                                );
                                handleNodeSelect(action.selectedNodeId);
                                setCardEditorTarget({ type: action.editorTarget });
                              }}
                            >
                               {text("Slide")} </button>
                            <span
                              className="page-part-editor-breadcrumb-separator"
                              aria-hidden="true"
                            >
                              /
                            </span>
                            <span
                              className="layout-child-breadcrumb-current"
                              aria-current="page"
                            >
                              {selectedNode.type === 'block'
                                ? getPluginLabel(selectedNode.plugin, selectedPlugin?.name || selectedNode.plugin, language)
                                : selectedNode.flex.flexDirection.startsWith(
                                      'row'
                                    )
                                  ? text("Row")
                                  : text("Column")}
                            </span>
                          </div>
                        )}
                      {selectedNode.type === 'block' &&
                        selectedNode.plugin !== 'card' &&
                        selectedNode.plugin !== 'slider' &&
                        selectedNode.plugin !== 'hero' &&
                        selectedNode.plugin !== 'cta-section' &&
                        selectedNode.plugin !== 'feature-grid' &&
                        selectedNode.plugin !== 'counter' &&
                        selectedNodeParent?.type === 'container' && (
                          <div className="layout-child-breadcrumb">
                            <button
                              type="button"
                              className="page-part-editor-breadcrumb-link"
                              onClick={() =>
                                handleNodeSelect(selectedNodeParent.id)
                              }
                            >
                              {selectedNodeParent.flex.flexDirection.startsWith(
                                'row'
                              )
                                ? text("Row")
                                : text("Column")}
                            </button>
                            <span
                              className="page-part-editor-breadcrumb-separator"
                              aria-hidden="true"
                            >
                              /
                            </span>
                            <span
                              className="layout-child-breadcrumb-current"
                              aria-current="page"
                            >
                              {getPluginLabel(selectedNode.plugin, selectedPlugin?.name || selectedNode.plugin, language)}
                            </span>
                          </div>
                        )}
                      {selectedNode.type === 'container' ? (
                        <ContainerEditor
                          container={selectedNode}
                          isRoot={selectedNode.id === layout.root.id}
                          onUpdate={(flex, style) => {
                            updateNode(selectedNode.id, { flex, style });
                          }}
                          onDelete={() => handleDeleteNode(selectedNode.id)}
                          plugins={contentPlugins}
                          onElementSelect={handleNodeSelect}
                          onElementMove={(nodeId, targetIndex) =>
                            handleMoveNode(nodeId, selectedNode.id, targetIndex)
                          }
                          onElementDelete={handleDeleteNode}
                        />
                      ) : selectedPluginUsesInlineEditing ? (
                        <div className="page-editor-sidebar-inline-info">
                          <div className="inline-info-header">
                            <span className="inline-info-icon">
                              {selectedPlugin?.metadata?.icon || '📝'}
                            </span>
                            <span className="inline-info-title">
                              {getPluginLabel(selectedNode.plugin, selectedPlugin?.name || selectedNode.plugin, language)}
                            </span>
                          </div>
                          <p className="inline-info-text">
                             {text("This block uses inline editing. Click on the block in the canvas to edit it directly.")} </p>
                          <ActionButton
                            onClick={() => handleDeleteNode(selectedNode.id)}
                            variant="danger" size="sm"
                          >
                             {text("Delete Block")} </ActionButton>
                        </div>
                      ) : selectedNode.plugin === 'hero' && selectedPlugin ? (
                        <HeroSettingsEditor
                          plugin={selectedPlugin}
                          data={selectedNode.data || {}}
                          target={heroEditorTarget}
                          onTargetChange={setHeroEditorTarget}
                          parentLabel={selectedNodeParentLabel}
                          onParentSelect={
                            selectedNodeParent
                              ? () => handleNodeSelect(selectedNodeParent.id)
                              : undefined
                          }
                          onChange={(data) =>
                            updateNode(selectedNode.id, { data })
                          }
                          onDelete={() => handleDeleteNode(selectedNode.id)}
                        />
                      ) : selectedNode.plugin === 'cta-section' &&
                        selectedPlugin ? (
                        <CtaSectionSettingsEditor
                          plugin={selectedPlugin}
                          data={selectedNode.data || {}}
                          target={ctaSectionEditorTarget}
                          onTargetChange={setCtaSectionEditorTarget}
                          parentLabel={selectedNodeParentLabel}
                          onParentSelect={
                            selectedNodeParent
                              ? () => handleNodeSelect(selectedNodeParent.id)
                              : undefined
                          }
                          onChange={(data) =>
                            updateNode(selectedNode.id, { data })
                          }
                          onDelete={() => handleDeleteNode(selectedNode.id)}
                        />
                      ) : selectedNode.plugin === 'feature-grid' &&
                        selectedPlugin ? (
                        <FeatureGridSettingsEditor
                          plugin={selectedPlugin}
                          data={selectedNode.data || {}}
                          target={featureGridEditorTarget}
                          onTargetChange={setFeatureGridEditorTarget}
                          parentLabel={selectedNodeParentLabel}
                          onParentSelect={
                            selectedNodeParent
                              ? () => handleNodeSelect(selectedNodeParent.id)
                              : undefined
                          }
                          onChange={(data) =>
                            updateNode(selectedNode.id, { data })
                          }
                          onDelete={() => handleDeleteNode(selectedNode.id)}
                        />
                      ) : selectedNode.plugin === 'content-grid' &&
                        selectedPlugin ? (
                        <ContentGridSettingsEditor
                          block={selectedNode}
                          gridPlugin={selectedPlugin}
                          plugins={contentPlugins}
                          onElementSelect={handleNodeSelect}
                          onElementMove={(nodeId, targetIndex) =>
                            handleMoveNode(nodeId, selectedNode.id, targetIndex)
                          }
                          onElementDelete={handleDeleteNode}
                          onChange={(data) =>
                            updateContentGridData(selectedNode.id, data)
                          }
                          onDelete={() => handleDeleteNode(selectedNode.id)}
                        />
                      ) : selectedNode.plugin === 'steps' && selectedPlugin ? (
                        <StepsSettingsEditor
                          block={selectedNode}
                          plugin={selectedPlugin}
                          cardPlugin={plugins.find(
                            (plugin) => plugin.id === 'card'
                          )}
                          onElementSelect={handleNodeSelect}
                          onElementMove={(nodeId, targetIndex) =>
                            handleMoveNode(nodeId, selectedNode.id, targetIndex)
                          }
                          onElementDelete={handleDeleteNode}
                          onChange={(data) =>
                            updateNode(selectedNode.id, { data })
                          }
                          onDelete={() => handleDeleteNode(selectedNode.id)}
                        />
                      ) : selectedNode.plugin === 'slider' && selectedPlugin ? (
                        <SliderSettingsEditor
                          plugin={selectedPlugin}
                          data={selectedNode.data || {}}
                          target={cardEditorTarget}
                          onTargetChange={setCardEditorTarget}
                          parentLabel={selectedNodeParentLabel}
                          onParentSelect={
                            selectedNodeParent
                              ? () => handleNodeSelect(selectedNodeParent.id)
                              : undefined
                          }
                          children={selectedNode.children ?? []}
                          plugins={contentPlugins}
                          onElementSelect={handleNodeSelect}
                          onElementMove={(nodeId, targetIndex) =>
                            handleMoveNode(nodeId, selectedNode.id, targetIndex)
                          }
                          onElementDelete={handleDeleteNode}
                          onChange={(data) =>
                            updateNode(selectedNode.id, { data })
                          }
                          onDelete={() => handleDeleteNode(selectedNode.id)}
                        />
                      ) : selectedNode.plugin === 'card' && selectedPlugin ? (
                        <CardSettingsEditor
                          plugin={selectedPlugin}
                          data={selectedNode.data || {}}
                          target={cardEditorTarget}
                          onTargetChange={setCardEditorTarget}
                          onChange={(data) => {
                            if (
                              selectedCardUsesSharedGridDesign &&
                              selectedNodeParent?.type === 'block'
                            ) {
                              if (cardEditorTarget.type === 'image') {
                                updateSharedGridCardData(
                                  selectedNodeParent.id,
                                  selectedNode.id,
                                  data,
                                  {
                                    image_padding: data.image_padding,
                                    image_border_radius: data.image_border_radius,
                                  }
                                );
                                return;
                              }
                              if (cardEditorTarget.type === 'button') {
                                updateSharedGridCardData(
                                  selectedNodeParent.id,
                                  selectedNode.id,
                                  data,
                                  {
                                    buttons: data.buttons,
                                    button_text: '',
                                    button_url: '',
                                    button_action: '',
                                  }
                                );
                                return;
                              }
                              if (cardEditorTarget.type === 'icon') {
                                const sharedIcon = pickCardStyleFields(data, CARD_ICON_STYLE_FIELDS);
                                updateSharedGridCardData(
                                  selectedNodeParent.id,
                                  selectedNode.id,
                                  data,
                                  sharedIcon
                                );
                                return;
                              }
                              if (cardEditorTarget.type === 'heading') {
                                updateSharedGridCardData(
                                  selectedNodeParent.id,
                                  selectedNode.id,
                                  data,
                                  {
                                    title_level: data.title_level,
                                    title_size: data.title_size,
                                    title_color: data.title_color,
                                    title_font_family: data.title_font_family,
                                    title_text_decoration:
                                      data.title_text_decoration,
                                    ...pickCardStyleFields(data, ['title_color']),
                                  }
                                );
                                return;
                              }
                              if (cardEditorTarget.type === 'text') {
                                updateSharedGridCardData(
                                  selectedNodeParent.id,
                                  selectedNode.id,
                                  data,
                                  {
                                    texts: data.texts,
                                    description_size: data.description_size,
                                    description_color: data.description_color,
                                    ...pickCardStyleFields(data, ['description_color']),
                                  }
                                );
                                return;
                              }
                              if (cardEditorTarget.type === 'badge') {
                                updateNode(selectedNode.id, { data });
                                return;
                              }
                            }
                            updateNode(selectedNode.id, { data });
                          }}
                          onGeneralChange={
                            selectedCardUsesSharedGridDesign &&
                            selectedNodeParent?.type === 'block'
                              ? (data) => {
                                  const sharedGeneral = pickCardStyleFields(data, CARD_GENERAL_FIELDS);
                                  updateContentGridData(
                                    selectedNodeParent.id,
                                    sharedGeneral
                                  );
                                }
                              : undefined
                          }
                          onStructureChange={
                            selectedCardUsesSharedGridDesign &&
                            selectedNodeParent?.type === 'block'
                              ? (data) =>
                                  updateContentGridData(
                                    selectedNodeParent.id,
                                    data
                                  )
                              : undefined
                          }
                          onDelete={() => handleDeleteNode(selectedNode.id)}
                          contentOnly={selectedCardIsInGrid}
                          parentLabel={
                            selectedCardIsInGrid
                              ? text("Grid")
                              : selectedNodeParent?.type === 'container'
                              ? selectedNodeParent.flex.flexDirection.startsWith(
                                  'row'
                                )
                                ? text("Row")
                                : text("Column")
                              : undefined
                          }
                          onParentSelect={
                            selectedNodeParent &&
                            (selectedCardIsInGrid ||
                              selectedNodeParent.type === 'container')
                              ? () => handleNodeSelect(selectedNodeParent.id)
                              : undefined
                          }
                        />
                      ) : selectedNode.plugin === 'counter' &&
                        selectedPlugin ? (
                        <CounterSettingsEditor
                          plugin={selectedPlugin}
                          data={selectedNode.data || {}}
                          target={counterEditorTarget}
                          onTargetChange={setCounterEditorTarget}
                          parentLabel={selectedNodeParentLabel}
                          onParentSelect={
                            selectedNodeParent
                              ? () => handleNodeSelect(selectedNodeParent.id)
                              : undefined
                          }
                          onChange={(data) =>
                            updateNode(selectedNode.id, { data })
                          }
                          onDelete={() => handleDeleteNode(selectedNode.id)}
                        />
                      ) : selectedNode.plugin === 'blog-post' &&
                        selectedPlugin ? (
                        <BlogPostViewSettingsEditor
                          plugin={selectedPlugin}
                          data={selectedNode.data || {}}
                          onChange={(data) =>
                            updateNode(selectedNode.id, { data })
                          }
                          onDelete={() => handleDeleteNode(selectedNode.id)}
                        />
                      ) : selectedNode.plugin === 'gallery' && selectedPlugin ? (
                        <GallerySettingsEditor
                          plugin={selectedPlugin}
                          data={selectedNode.data || {}}
                          target={galleryEditorTarget}
                          onTargetChange={setGalleryEditorTarget}
                          onChange={(data) =>
                            updateNode(selectedNode.id, { data })
                          }
                          onDelete={() => handleDeleteNode(selectedNode.id)}
                        />
                      ) : selectedNode.plugin === 'faq' && selectedPlugin ? (
                        <FaqSettingsEditor
                          plugin={selectedPlugin}
                          data={selectedNode.data || {}}
                          onChange={(data) =>
                            updateNode(selectedNode.id, { data })
                          }
                        />
                      ) : selectedNode.plugin === 'tabs' && selectedPlugin ? (
                        <TabsSettingsEditor
                          plugin={selectedPlugin}
                          data={selectedNode.data || {}}
                          onChange={(data) =>
                            updateNode(selectedNode.id, { data })
                          }
                          onDelete={() => handleDeleteNode(selectedNode.id)}
                        />
                      ) : selectedNode.plugin === 'data-table' && selectedPlugin ? (
                        <DataTableSettingsEditor
                          plugin={selectedPlugin}
                          data={selectedNode.data || {}}
                          selectedOptionIndex={dataTableOptionSelection?.nodeId === selectedNode.id ? dataTableOptionSelection.index : null}
                          selectedOptionTextField={dataTableOptionSelection?.nodeId === selectedNode.id ? dataTableOptionSelection.textField : null}
                          selectedOptionRevision={dataTableOptionSelection?.nodeId === selectedNode.id ? dataTableOptionSelection.revision : 0}
                          onOptionSelect={(index) => handleDataTableOptionSelect(selectedNode.id, index)}
                          onChange={(data) =>
                            updateNode(selectedNode.id, { data })
                          }
                          onDelete={() => handleDeleteNode(selectedNode.id)}
                        />
                      ) : (
                        <BlockEditor
                          block={selectedNode}
                          plugin={selectedPlugin}
                          onUpdate={(data) => {
                            updateNode(selectedNode.id, { data });
                          }}
                          onDelete={() => handleDeleteNode(selectedNode.id)}
                        />
                      )}
                    </>
                  ) : (
                    <div className="page-editor-sidebar-empty">
                      <p>{text("Select a container or block to edit")}</p>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="page-editor-main">
            <div
              className="page-editor-canvas"
              style={{
                backgroundColor: themeColors.background || '#ffffff',
                '--page-background': themeColors.background || '#ffffff',
              } as React.CSSProperties}
            >
              {layout.root && (
                <LayoutCanvas
                  root={demoRendering.layout.root!}
                  plugins={plugins}
                  selectedNodeId={sidebarOpen ? selectedNodeId : null}
                  selectedSitePart={sidebarOpen ? selectedPagePart : null}
                  hoveredNodeId={sidebarOpen ? hoveredNodeId : null}
                  dragOverContainerId={sidebarOpen ? dragOverContainerId : null}
                  siteNavigationData={demoRendering.site_elements.navigation}
                  siteFooterData={demoRendering.site_elements.footer}
                  hideNavigation={layout.hideNavigation}
                  hideFooter={layout.hideFooter}
                  isEditingEnabled={sidebarOpen}
                  onNodeSelect={handleNodeSelect}
                  onNodeHover={setHoveredNodeId}
                  onLayoutChange={handleLayoutChange}
                  onBlockUpdate={(nodeId, data) => {
                    const currentRoot = layout.root;
                    if (!currentRoot) return;
                    const node = findNodeById(currentRoot, nodeId);
                    const parent = findParentNode(currentRoot, nodeId);
                    if (
                      node?.type === 'block' &&
                      node.plugin === 'card' &&
                      parent?.type === 'block' &&
                      parent.plugin === 'content-grid' &&
                      parent.data?.same_design_for_all_cards !== false
                    ) {
                      updateSharedGridCardData(parent.id, nodeId, data, {
                        layout_elements: data.layout_elements,
                        element_order: data.element_order,
                      });
                      return;
                    }
                    updateNode(nodeId, { data });
                  }}
                  onNavbarDataChange={(data) => updateSiteNavigationData(navigationFromCanvas(data, siteNavigationData))}
                  onFooterDataChange={updateSiteFooterData}
                  onNavbarElementSelect={handleNavbarElementSelect}
                  onFooterElementSelect={handleFooterElementSelect}
                  onHeroElementSelect={handleHeroElementSelect}
                  onCtaSectionElementSelect={handleCtaSectionElementSelect}
                  onFeatureGridElementSelect={handleFeatureGridElementSelect}
                  onCardElementSelect={handleCardElementSelect}
                  onCounterElementSelect={handleCounterElementSelect}
                  galleryEditorTarget={galleryEditorTarget}
                  onGalleryElementSelect={handleGalleryElementSelect}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      <DragOverlay>
        {activeNode ? (
          <div className="layout-canvas-drag-overlay">
            <div className="layout-canvas-drag-overlay-item">
              <div className="layout-canvas-drag-overlay-item-content">
                {activeNode.type === 'container'
                  ? activeNode.flex.flexDirection.startsWith('row')
                    ? text("Row")
                    : text("Column")
                  : text("Block")}
              </div>
            </div>
          </div>
        ) : draggedPlugin ? (
          <div className="layout-canvas-drag-overlay-plugin">
            <div className="layout-canvas-drag-overlay-plugin-content">
              {getPluginLabel(draggedPlugin.id, draggedPlugin.name, language)}
            </div>
          </div>
        ) : activeId && activeId.toString().startsWith('palette-') ? (
          <div className="layout-canvas-drag-overlay-plugin">
            <div className="layout-canvas-drag-overlay-plugin-content">
              {activeId === 'palette-row'
                ? text("Row")
                : activeId === 'palette-column'
                  ? text("Column")
                  : text("Block")}
            </div>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
    </ColorAppearanceContext.Provider>
  );
}
