import { captureFeatureGridEditingSession } from './pageEditor/featureGridEditingSession';
import { getDefaultsFromSchema } from './pageEditor/schemaUtils';
import { translateSampleText } from '../../utils/sampleContent';
import { getPluginLabel, useI18n } from '../../i18n';
import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { useDroppable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import {
  LayoutNode,
  Plugin,
  FlexProperties,
  themesApi,
} from '../../api/client';
import { useTheme } from '../../contexts/ThemeContext';
import DynamicForm from '../form/DynamicForm';
import RichTextEditor from '../form/RichTextEditor';
import {
  getCardTexts,
  getDefaultCardElementOrder,
  updateCardText,
} from './pageEditor/cardUtils';
import { movePluginElement } from './pageEditor/layoutElements';
import {
  galleryImageModeAfterClick,
  moveGalleryImage,
} from './pageEditor/galleryUtils';
import {
  isComparisonOptionTextField,
  updateComparisonText,
  type ComparisonTextField,
} from './pageEditor/dataTableUtils';
import { CANVAS_IMAGE_EDITOR_CSS, installCanvasImageEditing } from './pageEditor/canvasImageEditing';
import { installFeatureGridInlineEditing } from './pageEditor/featureGridInlineEditing';
import { loadRevisionedPluginCss } from './pageEditor/pagePluginCssCache';
import {
  sliderCanvasWidth,
  sliderHeightPixels,
  sliderRadiusPixels,
  sliderPresetVisibleSlides,
  sliderSpacingPixels,
} from './pageEditor/sliderLayout';
import './LayoutCanvas.css';

function loadPagePluginCss(themeRevision: number): Promise<string> {
  return loadRevisionedPluginCss(themeRevision, themesApi.getPagePluginCss);
}

const PAGE_PREVIEW_BASE_CSS = `
  :host {
    --theme-primary: #2563eb;
    --theme-secondary: #7c3aed;
    --theme-accent: #06b6d4;
    --theme-background: #ffffff;
    --theme-surface: #f8fafc;
    --theme-surface-elevated: #ffffff;
    --theme-text: #0f172a;
    --theme-text-muted: #64748b;
    --theme-border: #e2e8f0;
    --theme-error: #dc2626;
    --theme-success: #16a34a;
    --theme-warning: #d97706;
    --theme-font-heading: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    --theme-font-body: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    --theme-font-mono: ui-monospace, SFMono-Regular, "SF Mono", Consolas, "Liberation Mono", monospace;
    --theme-spacing-xs: 0.25rem;
    --theme-spacing-sm: 0.5rem;
    --theme-spacing-md: 1rem;
    --theme-spacing-lg: 1.5rem;
    --theme-spacing-xl: 2.5rem;
    --theme-spacing-2xl: 4rem;
    --theme-spacing-3xl: 6rem;
  }
`;

export type NavbarEditorTarget =
  | { type: 'appearance' }
  | { type: 'general' }
  | { type: 'elements' }
  | { type: 'logo' }
  | { type: 'brand' }
  | { type: 'menuItem'; index: number }
  | { type: 'cta'; variant: 'primary' | 'secondary' }
  | { type: 'additionalCta'; index: number }
  | { type: 'divider'; index: number };

export type FooterEditorTarget =
  | { type: 'general' }
  | { type: 'elements' }
  | { type: 'layout'; id: string }
  | { type: 'brandName' }
  | { type: 'description' }
  | { type: 'logo' }
  | { type: 'links'; index?: number; linkIndex?: number }
  | { type: 'social'; index?: number }
  | { type: 'newsletter' }
  | { type: 'separator' }
  | { type: 'legal'; item?: 'copyright' | 'link'; index?: number };

export type HeroEditorTarget =
  | { type: 'general' }
  | { type: 'elements' }
  | { type: 'image' }
  | { type: 'icon' }
  | { type: 'eyebrow' }
  | { type: 'title' }
  | { type: 'subtitle' }
  | { type: 'description' }
  | { type: 'cta'; variant: 'primary' | 'secondary' };

function getHeroDefaultElementOrder(data: Record<string, any>): string[] {
  const order: string[] = [];
  if (data.image_enabled || data.image_url?.trim()) order.push('image');
  if (data.icon?.trim()) order.push('icon');
  if (data.eyebrow?.trim()) order.push('eyebrow');
  if (data.subtitle?.trim()) order.push('tagline');
  if (data.title?.trim()) order.push('heading');
  if (data.description?.trim()) order.push('text');
  if (data.primary_button_text?.trim()) order.push('button:primary');
  if (data.secondary_button_text?.trim()) order.push('button:secondary');
  return order;
}

function moveHeroElementInData(
  data: Record<string, any>,
  fromKey: string,
  toKey: string
): Record<string, any> {
  return {
    ...data,
    ...movePluginElement(
      data,
      fromKey,
      toKey,
      getHeroDefaultElementOrder(data)
    ),
  };
}

function getHeroEditableTextField(elementKey: string): string | null {
  if (elementKey === 'eyebrow') return 'eyebrow';
  if (elementKey === 'tagline') return 'subtitle';
  if (elementKey === 'heading') return 'title';
  if (elementKey === 'text') return 'description';
  if (elementKey === 'button:primary') return 'primary_button_text';
  if (elementKey === 'button:secondary') return 'secondary_button_text';
  return null;
}

function getHeroTargetForElementKey(
  elementKey: string
): HeroEditorTarget | null {
  if (elementKey === 'image') return { type: 'image' };
  if (elementKey === 'icon') return { type: 'icon' };
  if (elementKey === 'eyebrow') return { type: 'eyebrow' };
  if (elementKey === 'heading') return { type: 'title' };
  if (elementKey === 'tagline') return { type: 'subtitle' };
  if (elementKey === 'text') return { type: 'description' };
  if (elementKey === 'button:primary')
    return { type: 'cta', variant: 'primary' };
  if (elementKey === 'button:secondary')
    return { type: 'cta', variant: 'secondary' };
  return null;
}

export type CtaSectionEditorTarget =
  | { type: 'general' }
  | { type: 'elements' }
  | { type: 'badge' }
  | { type: 'eyebrow' }
  | { type: 'headline' }
  | { type: 'description' }
  | { type: 'button'; index: number }
  | { type: 'image' }
  | { type: 'video' }
  | { type: 'media' };

function getCtaSectionDefaultElementOrder(data: Record<string, any>): string[] {
  const buttons = Array.isArray(data.buttons) ? data.buttons : [];
  const order: string[] = [];
  if (
    data.badge_text?.trim() ||
    data.badge_icon ||
    data.badge_icon_left ||
    data.badge_icon_right
  ) order.push('badge');
  if (data.eyebrow?.trim()) order.push('eyebrow');
  if (data.headline?.trim()) order.push('headline');
  if (data.description?.trim()) order.push('description');
  buttons.forEach((button: any, index: number) => {
    if (button?.text?.trim()) order.push(`button:${index}`);
  });
  const mediaType = data.split_media_type ||
    (data.split_image?.trim() ? 'image' : 'video');
  if (data.layout === 'split' && mediaType === 'image' && data.split_image?.trim()) order.push('image');
  if (data.layout === 'split' && mediaType === 'video' && data.split_video_url?.trim())
    order.push('video');
  return order;
}

function moveCtaSectionElementInData(
  data: Record<string, any>,
  fromKey: string,
  toKey: string
): Record<string, any> {
  return {
    ...data,
    ...movePluginElement(
      data,
      fromKey,
      toKey,
      getCtaSectionDefaultElementOrder(data)
    ),
  };
}

function getCtaSectionEditableTextField(elementKey: string): string | null {
  if (elementKey === 'badge') return 'badge_text';
  if (elementKey === 'eyebrow') return 'eyebrow';
  if (elementKey === 'headline') return 'headline';
  if (elementKey === 'description') return 'description';
  if (elementKey === 'video') return 'split_video_title';
  if (elementKey.startsWith('button:')) return 'buttons';
  return null;
}

function getCtaSectionTargetForElementKey(
  elementKey: string
): CtaSectionEditorTarget | null {
  if (elementKey === 'badge') return { type: 'badge' };
  if (elementKey === 'eyebrow') return { type: 'eyebrow' };
  if (elementKey === 'headline') return { type: 'headline' };
  if (elementKey === 'description') return { type: 'description' };
  if (elementKey === 'image') return { type: 'image' };
  if (elementKey === 'video') return { type: 'video' };
  if (elementKey.startsWith('button:')) {
    const index = Number(elementKey.replace('button:', ''));
    if (Number.isFinite(index)) return { type: 'button', index };
  }
  return null;
}

function isPluginElementEditorEvent(event: React.SyntheticEvent): boolean {
  const nativeEvent = event.nativeEvent as Event & {
    composedPath?: () => EventTarget[];
  };
  const path =
    typeof nativeEvent.composedPath === 'function'
      ? nativeEvent.composedPath()
      : [];

  return path.some((target) => {
    if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement))
      return false;
    return Boolean(
      target.closest(
        '[data-hero-element-key], [data-cta-section-element-key], [data-navbar-element-key], [data-footer-element-key], [data-counter-field], [data-card-element-key], [data-slider-element-key], [data-feature-grid-element-key], [data-feature-grid-item-element-key], [data-gallery-image-index], [data-faq-item-index], [data-faq-editor-control]'
      )
    );
  });
}

function getFeatureGridTargetFromEvent(
  event: React.SyntheticEvent
): FeatureGridEditorTarget | null {
  const nativeEvent = event.nativeEvent as Event & {
    composedPath?: () => EventTarget[];
  };
  const path =
    typeof nativeEvent.composedPath === 'function'
      ? nativeEvent.composedPath()
      : [];
  const elements = path.filter(
    (target): target is HTMLElement =>
      typeof HTMLElement !== 'undefined' && target instanceof HTMLElement
  );
  const card = elements.find(
    (element) =>
      element.classList.contains('feature-grid__item') ||
      element.dataset.featureGridElementKey?.startsWith('feature:')
  );
  if (card) {
    const renderedIndex = Number(card.dataset.index);
    const featureIndex = Number.isInteger(renderedIndex) ? renderedIndex : 0;
    const keyedElement = elements.find(
      (element) => element.dataset.featureGridItemElementKey
    );
    const elementKey = keyedElement?.dataset.featureGridItemElementKey;
    if (
      elementKey === 'icon' ||
      elementKey === 'image' ||
      elementKey === 'title' ||
      elementKey === 'description' ||
      elementKey === 'link'
    ) {
      return { type: 'feature', index: featureIndex, element: elementKey };
    }
    return { type: 'feature', index: featureIndex, element: 'general' };
  }

  const sectionElement = elements.find(
    (element) => element.dataset.featureGridElementKey
  );
  const sectionKey = sectionElement?.dataset.featureGridElementKey;
  if (sectionKey === 'title') return { type: 'title' };
  if (sectionKey === 'subtitle') return { type: 'subtitle' };
  if (sectionKey === 'description') return { type: 'description' };
  return null;
}

export type FeatureGridEditorTarget =
  | { type: 'general' }
  | { type: 'elements' }
  | { type: 'title' }
  | { type: 'subtitle' }
  | { type: 'description' }
  | {
      type: 'feature';
      index: number;
      element:
        | 'general'
        | 'elements'
        | 'icon'
        | 'image'
        | 'title'
        | 'description'
        | 'link';
    };

export type CardEditorTarget =
  | { type: 'general' }
  | { type: 'elements' }
  | { type: 'slide' }
  | { type: 'image'; index?: number }
  | { type: 'icon' }
  | { type: 'heading'; index?: number }
  | { type: 'text'; index?: number }
  | { type: 'badge'; index?: number }
  | { type: 'button'; index?: number }
  | { type: 'link'; index?: number };

export type CounterEditorTarget =
  | { type: 'general' }
  | { type: 'elements' }
  | { type: 'text'; index: number; field: 'number' | 'description' };

export type GalleryEditorTarget =
  | { type: 'general' }
  | { type: 'image'; index: number; mode: 'selected' | 'crop' };

function fontImportInstallKey(importRule: string): string {
  let hash = 5381;
  for (let i = 0; i < importRule.length; i += 1) {
    hash = (hash * 33) ^ importRule.charCodeAt(i);
  }
  return `fi-${(hash >>> 0).toString(16)}`;
}

function getNavbarDefaultElementOrder(data: Record<string, any>): string[] {
  const menuItems = Array.isArray(data.menu_items) ? data.menu_items : [];
  const order: string[] = [];
  if (data.logo_image_url?.trim()) order.push('logo:image');
  if (data.logo_text?.trim()) order.push('logo:brand');
  menuItems.forEach((item: any, index: number) => {
    if (item?.label?.trim()) order.push(`menu:${index}`);
  });
  if (data.appearance?.enabled) order.push('appearance');
  if (data.cta_enabled) order.push('cta:primary');
  if (data.secondary_cta_enabled) order.push('cta:secondary');
  const additionalCtas = Array.isArray(data.additional_ctas)
    ? data.additional_ctas
    : [];
  additionalCtas.forEach((_cta: any, index: number) =>
    order.push(`cta:additional:${index}`)
  );
  const dividers = Array.isArray(data.dividers) ? data.dividers : [];
  dividers.forEach((_divider: any, index: number) =>
    order.push(`divider:${index}`)
  );
  return order;
}

function getNavbarNormalizedElementOrder(data: Record<string, any>): string[] {
  const visible = getNavbarDefaultElementOrder(data);
  const savedOrder = Array.isArray(data.element_order)
    ? data.element_order
    : [];
  const normalized = savedOrder.filter(
    (key: string, index: number) =>
      visible.includes(key) && savedOrder.indexOf(key) === index
  );
  visible.forEach((key) => {
    if (!normalized.includes(key)) normalized.push(key);
  });
  return normalized;
}

function moveNavbarElementInData(
  data: Record<string, any>,
  fromKey: string,
  toKey: string
): Record<string, any> {
  if (fromKey === toKey) return data;
  const order = getNavbarNormalizedElementOrder(data);
  const fromIndex = order.indexOf(fromKey);
  const toIndex = order.indexOf(toKey);
  if (fromIndex < 0 || toIndex < 0) return data;
  const nextOrder = [...order];
  const [movedKey] = nextOrder.splice(fromIndex, 1);
  nextOrder.splice(toIndex, 0, movedKey);
  return { ...data, element_order: nextOrder };
}

function getFooterDefaultElementOrder(data: Record<string, any>): string[] {
  const order: string[] = [];
  if (
    data.logo_text?.trim() ||
    data.tagline?.trim() ||
    data.logo_image_url?.trim()
  )
    order.push('brand');
  if (Array.isArray(data.link_columns) && data.link_columns.length)
    order.push('links');
  if (data.social_enabled && data.social_links?.length) order.push('social');
  if (data.newsletter_enabled) order.push('newsletter');
  if (data.divider_enabled) order.push('separator');
  if (data.copyright_text?.trim() || data.legal_links?.length)
    order.push('legal');
  return order;
}

function moveFooterElementInData(
  data: Record<string, any>,
  fromKey: string,
  toKey: string
): Record<string, any> {
  return {
    ...data,
    ...movePluginElement(
      data,
      fromKey,
      toKey,
      getFooterDefaultElementOrder(data)
    ),
  };
}

function moveCardElementInData(
  data: Record<string, any>,
  fromKey: string,
  toKey: string
): Record<string, any> {
  return {
    ...data,
    ...movePluginElement(
      data,
      fromKey,
      toKey,
      getDefaultCardElementOrder(data)
    ),
  };
}

function getFeatureGridCardElementOrder(
  feature: Record<string, any>,
  sharedOrder: unknown
): string[] {
  const saved =
    Array.isArray(sharedOrder) && sharedOrder.length > 0
      ? sharedOrder
      : Array.isArray(feature.element_order)
        ? feature.element_order
        : [];
  const order = ['icon'];
  if (feature.image || saved.includes('image')) order.push('image');
  order.push('title', 'description', 'link');
  return order;
}

function moveFeatureGridCardElementInData(
  data: Record<string, any>,
  featureIndex: number,
  fromKey: string,
  toKey: string
): Record<string, any> {
  const features = Array.isArray(data.features) ? data.features : [];
  const feature = features[featureIndex];
  if (!feature) return data;
  const moved = movePluginElement(
    {
      element_order:
        (Array.isArray(data.card_element_order) &&
        data.card_element_order.length > 0
          ? data.card_element_order
          : features[0]?.element_order) || feature.element_order,
    },
    fromKey,
    toKey,
    getFeatureGridCardElementOrder(
      feature,
      Array.isArray(data.card_element_order) &&
        data.card_element_order.length > 0
        ? data.card_element_order
        : features[0]?.element_order
    )
  );
  const nextOrder = moved.element_order;
  return {
    ...data,
    card_element_order: nextOrder,
    features: features.map((item: Record<string, any>) => ({
      ...item,
      element_order: nextOrder,
    })),
  };
}

interface LayoutCanvasProps {
  root: LayoutNode;
  plugins: Plugin[];
  selectedNodeId: string | null;
  selectedSitePart?: string | null;
  hoveredNodeId: string | null;
  dragOverContainerId: string | null;
  siteNavigationData?: Record<string, any>;
  siteFooterData?: Record<string, any>;
  hideNavigation?: boolean;
  hideFooter?: boolean;
  isEditingEnabled?: boolean;
  onNodeSelect: (nodeId: string | null) => void;
  onNodeHover: (nodeId: string | null) => void;
  onLayoutChange: (newRoot: LayoutNode) => void;
  onBlockUpdate?: (nodeId: string, data: Record<string, any>) => void;
  onNavbarDataChange?: (data: Record<string, any>) => void;
  onFooterDataChange?: (data: Record<string, any>) => void;
  onNavbarElementSelect?: (target: NavbarEditorTarget) => void;
  onFooterElementSelect?: (target: FooterEditorTarget) => void;
  onHeroElementSelect?: (nodeId: string, target: HeroEditorTarget) => void;
  onCtaSectionElementSelect?: (
    nodeId: string,
    target: CtaSectionEditorTarget
  ) => void;
  onFeatureGridElementSelect?: (
    nodeId: string,
    target: FeatureGridEditorTarget
  ) => void;
  onCardElementSelect?: (nodeId: string, target: CardEditorTarget) => void;
  onCounterElementSelect?: (
    nodeId: string,
    target: CounterEditorTarget
  ) => void;
  galleryEditorTarget?: GalleryEditorTarget;
  onGalleryElementSelect?: (
    nodeId: string,
    target: GalleryEditorTarget
  ) => void;
}

export default function LayoutCanvas({
  root,
  plugins,
  selectedNodeId,
  selectedSitePart,
  hoveredNodeId,
  dragOverContainerId,
  siteNavigationData = {},
  siteFooterData = {},
  hideNavigation = false,
  hideFooter = false,
  isEditingEnabled = true,
  onNodeSelect,
  onNodeHover,
  onLayoutChange: _onLayoutChange,
  onBlockUpdate,
  onNavbarDataChange,
  onFooterDataChange,
  onNavbarElementSelect,
  onFooterElementSelect,
  onHeroElementSelect,
  onCtaSectionElementSelect,
  onFeatureGridElementSelect,
  onCardElementSelect,
  onCounterElementSelect,
  galleryEditorTarget,
  onGalleryElementSelect,
}: LayoutCanvasProps) {
  const { language } = useI18n();
  const hasNavigationBlock =
    root.type === 'container' &&
    root.children.some(
      (child) => child.type === 'block' && child.plugin === 'nav-bar'
    );
  const hasFooterBlock =
    root.type === 'container' &&
    root.children.some(
      (child) => child.type === 'block' && child.plugin === 'footer'
    );
  const navPlugin = plugins.find((plugin) => plugin.id === 'nav-bar');
  const footerPlugin = plugins.find((plugin) => plugin.id === 'footer');
  const showsGlobalNavigation =
    !hideNavigation && !hasNavigationBlock && Boolean(navPlugin);
  const showsGlobalFooter =
    !hideFooter && !hasFooterBlock && Boolean(footerPlugin);

  return (
    <div
      className={`layout-canvas ${isEditingEnabled ? 'layout-canvas--editing' : 'layout-canvas--preview'}`}
    >
      {showsGlobalNavigation && navPlugin && (
        <div
          className="layout-global-block layout-global-block--navigation"
          onClick={
            isEditingEnabled
              ? () => onNavbarElementSelect?.({ type: 'general' })
              : undefined
          }
        >
          <BlockContentRenderer
            block={{
              type: 'block',
              id: 'global-navigation',
              plugin: 'nav-bar',
              data: {
                ...getDefaultsFromSchema(navPlugin.schema, language),
                ...siteNavigationData,
                appearance_language: language,
              },
            }}
            plugin={navPlugin}
            selected={selectedSitePart === 'navigation'}
            isEditingEnabled={isEditingEnabled}
            onNavbarDataChange={onNavbarDataChange}
            onNavbarElementSelect={onNavbarElementSelect}
            onFooterElementSelect={onFooterElementSelect}
          />
        </div>
      )}
      {isEditingEnabled && showsGlobalNavigation && (
        <CanvasBoundaryDropZone id="page-drop-top" />
      )}
      <div className="layout-page-content">
        <SortableContext
          items={getAllNodeIds(root)}
          strategy={verticalListSortingStrategy}
        >
          <LayoutNodeRenderer
            node={root}
            plugins={plugins}
            selectedNodeId={selectedNodeId}
            hoveredNodeId={hoveredNodeId}
            dragOverContainerId={dragOverContainerId}
            siteNavigationData={siteNavigationData}
            siteFooterData={siteFooterData}
            isEditingEnabled={isEditingEnabled}
            onNodeSelect={onNodeSelect}
            onNodeHover={onNodeHover}
            onBlockUpdate={onBlockUpdate}
            onNavbarDataChange={onNavbarDataChange}
            onNavbarElementSelect={onNavbarElementSelect}
            onFooterElementSelect={onFooterElementSelect}
            onHeroElementSelect={onHeroElementSelect}
            onCtaSectionElementSelect={onCtaSectionElementSelect}
            onFeatureGridElementSelect={onFeatureGridElementSelect}
            onCardElementSelect={onCardElementSelect}
            onCounterElementSelect={onCounterElementSelect}
            galleryEditorTarget={galleryEditorTarget}
            onGalleryElementSelect={onGalleryElementSelect}
            level={0}
            isRoot={true}
          />
        </SortableContext>
      </div>
      {isEditingEnabled && showsGlobalFooter && (
        <CanvasBoundaryDropZone id="page-drop-bottom" />
      )}
      {showsGlobalFooter && footerPlugin && (
        <div
          className="layout-global-block layout-global-block--footer"
          onClick={
            isEditingEnabled
              ? () => onFooterElementSelect?.({ type: 'general' })
              : undefined
          }
        >
          <BlockContentRenderer
            block={{
              type: 'block',
              id: 'global-footer',
              plugin: 'footer',
              data: {
                ...getDefaultsFromSchema(footerPlugin.schema, language),
                ...siteFooterData,
              },
            }}
            plugin={footerPlugin}
            selected={selectedSitePart === 'footer'}
            isEditingEnabled={isEditingEnabled}
            onFooterDataChange={onFooterDataChange}
            onFooterElementSelect={onFooterElementSelect}
          />
        </div>
      )}
    </div>
  );
}

function CanvasBoundaryDropZone({ id }: { id: string }) {
  const { setNodeRef, isOver } = useDroppable({
    id,
    data: { type: 'page-boundary-drop-zone' },
  });

  return (
    <div
      ref={setNodeRef}
      className={`layout-canvas-boundary-drop-zone ${
        id.endsWith('-top')
          ? 'layout-canvas-boundary-drop-zone--top'
          : 'layout-canvas-boundary-drop-zone--bottom'
      }${isOver ? ' layout-canvas-boundary-drop-zone--over' : ''}`}
    />
  );
}


function isRichTextEmpty(value: unknown): boolean {
  if (typeof value !== 'string' || value.trim() === '') return true;
  if (/<(img|video|iframe|audio|embed|object)\b/i.test(value)) return false;

  return (
    value
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;|&#160;/gi, '')
      .trim() === ''
  );
}

// Helper functions
function getAllNodeIds(node: LayoutNode): string[] {
  const ids = [node.id];
  if (node.type === 'container') {
    for (const child of node.children) {
      ids.push(...getAllNodeIds(child));
    }
  }
  if (node.type === 'block' && node.children) {
    for (const child of node.children) {
      ids.push(...getAllNodeIds(child));
    }
  }
  return ids;
}

function contentGridGapCss(value: unknown): string {
  const gap = String(value ?? '').trim();
  if (!gap) return 'var(--theme-spacing-lg, 1.5rem)';
  if (['none', 'xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl'].includes(gap)) {
    return gap === 'none' ? '0' : `var(--theme-spacing-${gap})`;
  }
  return gap;
}

function cardHasTopBadge(data: Record<string, any> | undefined): boolean {
  const badges = Array.isArray(data?.badges) ? data.badges : [];
  return badges.some((badge) => {
    const hasContent = ['text', 'icon', 'icon_left', 'icon_right'].some(
      (field) => String(badge?.[field] ?? '').trim()
    );
    return hasContent && badge?.area === 'card-top';
  });
}

function withReservedCardTopBadgeRow(node: LayoutNode): LayoutNode {
  if (node.type !== 'block' || node.plugin !== 'card') return node;
  return {
    ...node,
    data: {
      ...(node.data || {}),
      _reserve_card_top_badge_row: true,
    },
  };
}

function ContentGridEmptySlot({
  gridBlockId,
  slotIndex,
  label = 'Drop an element here',
  kind = 'content-grid-slot',
}: {
  gridBlockId: string;
  slotIndex: number;
  label?: string;
  kind?: 'content-grid-slot' | 'steps-slot';
}) {
  const { text } = useI18n();
  const { setNodeRef, isOver } = useDroppable({
    id: `cgs-${gridBlockId}-${slotIndex}`,
    data: { type: kind, gridBlockId, slotIndex },
  });

  return (
    <div
      ref={setNodeRef}
      className={`layout-content-grid-empty-slot${isOver ? ' layout-content-grid-empty-slot--over' : ''}`}
    >
      <span className="layout-content-grid-empty-slot-icon">+</span>
      <span>{text(label)}</span>
    </div>
  );
}

function SliderReorderSlot({
  sliderBlockId,
  slotIndex,
}: {
  sliderBlockId: string;
  slotIndex: number;
}) {
  const { text } = useI18n();
  const { setNodeRef, isOver } = useDroppable({
    id: `slider-slot-${sliderBlockId}-${slotIndex}`,
    data: {
      type: 'content-grid-slot',
      gridBlockId: sliderBlockId,
      slotIndex,
    },
  });

  return (
    <div
      ref={setNodeRef}
      className={`layout-slider-reorder-slot${isOver ? ' layout-slider-reorder-slot--over' : ''}`}
      aria-label={text("Move slide to position {position}", { position: slotIndex + 1 })}
    />
  );
}

function LayoutContainerEmptySlot({
  containerId,
  slotIndex,
}: {
  containerId: string;
  slotIndex: number;
}) {
  const { text } = useI18n();
  const { setNodeRef, isOver } = useDroppable({
    id: `drop-zone-${containerId}-${slotIndex}`,
    data: { type: 'drop-zone' },
  });

  return (
    <div
      ref={setNodeRef}
      className={`layout-container-empty-slot${isOver ? ' layout-container-empty-slot--over' : ''}`}
    >
      <span className="layout-container-empty-slot-icon">+</span>
      <span>{text("Drop an element here")}</span>
    </div>
  );
}

function ContentGridCanvasBody({
  block,
  plugins,
  selectedNodeId,
  hoveredNodeId,
  dragOverContainerId,
  isEditingEnabled,
  onNodeSelect,
  onNodeHover,
  onBlockUpdate,
  onNavbarDataChange,
  onNavbarElementSelect,
  onFooterElementSelect,
  onHeroElementSelect,
  onCtaSectionElementSelect,
  onFeatureGridElementSelect,
  onCardElementSelect,
  onCounterElementSelect,
  galleryEditorTarget,
  onGalleryElementSelect,
  level,
  steps = false,
}: {
  block: LayoutNode & { type: 'block' };
  plugins: Plugin[];
  selectedNodeId: string | null;
  hoveredNodeId: string | null;
  dragOverContainerId: string | null;
  isEditingEnabled: boolean;
  onNodeSelect: (nodeId: string | null) => void;
  onNodeHover: (nodeId: string | null) => void;
  onBlockUpdate?: (nodeId: string, data: Record<string, any>) => void;
  onNavbarDataChange?: (data: Record<string, any>) => void;
  onNavbarElementSelect?: (target: NavbarEditorTarget) => void;
  onFooterElementSelect?: (target: FooterEditorTarget) => void;
  onHeroElementSelect?: (nodeId: string, target: HeroEditorTarget) => void;
  onCtaSectionElementSelect?: (
    nodeId: string,
    target: CtaSectionEditorTarget
  ) => void;
  onFeatureGridElementSelect?: (
    nodeId: string,
    target: FeatureGridEditorTarget
  ) => void;
  onCardElementSelect?: (nodeId: string, target: CardEditorTarget) => void;
  onCounterElementSelect?: (
    nodeId: string,
    target: CounterEditorTarget
  ) => void;
  galleryEditorTarget?: GalleryEditorTarget;
  onGalleryElementSelect?: (
    nodeId: string,
    target: GalleryEditorTarget
  ) => void;
  level: number;
  steps?: boolean;
}) {
  const { text } = useI18n();
  const columnCount = Math.max(
    1,
    Math.min(
      4,
      parseInt(String(block.data?.columns ?? (steps ? '3' : '2')), 10) ||
        (steps ? 3 : 2)
    )
  );
  const children = block.children ?? [];
  const reserveCardTopBadgeRows = !steps && children.some(
    (child) =>
      child.type === 'block' &&
      child.plugin === 'card' &&
      cardHasTopBadge(child.data)
  );
  const slotCount = isEditingEnabled
    ? Math.max(columnCount, children.length + 1)
    : children.length;

  return (
    <div
      className={
        steps
          ? 'layout-content-grid-canvas-wrap layout-steps-canvas-wrap'
          : 'layout-content-grid-canvas-wrap'
      }
      style={{
        paddingTop: block.data?.padding_top
          ? contentGridGapCss(block.data.padding_top)
          : undefined,
        paddingBottom: block.data?.padding_bottom
          ? contentGridGapCss(block.data.padding_bottom)
          : undefined,
        paddingLeft: block.data?.padding_horizontal
          ? contentGridGapCss(block.data.padding_horizontal)
          : undefined,
        paddingRight: block.data?.padding_horizontal
          ? contentGridGapCss(block.data.padding_horizontal)
          : undefined,
      }}
    >
      <div
        className={
          steps
            ? `layout-content-grid-canvas layout-steps-canvas layout-steps-canvas--cols-${columnCount} layout-steps-canvas--number-${block.data?.number_position || 'center'} layout-steps-canvas--connector-${block.data?.connector || 'line'}`
            : 'layout-content-grid-canvas'
        }
        style={{
          gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`,
          gap: contentGridGapCss(block.data?.gap),
          ...(steps
            ? ({
                '--steps-preview-number-bg':
                  block.data?.number_background_color || '#2563eb',
                '--steps-preview-number-color':
                  block.data?.number_text_color || '#ffffff',
                '--steps-preview-number-font':
                  block.data?.number_font_family || 'inherit',
                '--steps-preview-connector-color':
                  block.data?.connector_color || '#cbd5e1',
                '--steps-preview-gap': contentGridGapCss(block.data?.gap),
              } as React.CSSProperties)
            : {}),
        }}
      >
        {Array.from({ length: slotCount }).map((_, index) => (
          <div
            key={`${block.id}-slot-${index}`}
            className={
              steps
                ? 'layout-content-grid-slot-wrap layout-steps-slot-wrap'
                : 'layout-content-grid-slot-wrap'
            }
          >
            {children[index] ? (
              <>
                {steps && (
                  <div
                    className="layout-steps-number"
                    aria-label={text("Step {number}", { number: index + 1 })}
                  >
                    {index + 1}
                  </div>
                )}
                <LayoutNodeRenderer
                  node={
                    reserveCardTopBadgeRows
                      ? withReservedCardTopBadgeRow(children[index])
                      : children[index]
                  }
                  plugins={plugins}
                  selectedNodeId={selectedNodeId}
                  hoveredNodeId={hoveredNodeId}
                  dragOverContainerId={dragOverContainerId}
                  isEditingEnabled={isEditingEnabled}
                  onNodeSelect={onNodeSelect}
                  onNodeHover={onNodeHover}
                  onBlockUpdate={onBlockUpdate}
                  onNavbarDataChange={onNavbarDataChange}
                  onNavbarElementSelect={onNavbarElementSelect}
                  onFooterElementSelect={onFooterElementSelect}
                  onHeroElementSelect={onHeroElementSelect}
                  onCtaSectionElementSelect={onCtaSectionElementSelect}
                  onFeatureGridElementSelect={onFeatureGridElementSelect}
                  onCardElementSelect={onCardElementSelect}
                  onCounterElementSelect={onCounterElementSelect}
                  galleryEditorTarget={galleryEditorTarget}
                  onGalleryElementSelect={onGalleryElementSelect}
                  level={level + 1}
                />
              </>
            ) : isEditingEnabled ? (
              <ContentGridEmptySlot
                gridBlockId={block.id}
                slotIndex={index}
                kind={steps ? 'steps-slot' : 'content-grid-slot'}
                label={steps ? text("Drop a Card here") : undefined}
              />
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function SliderArrowIcon({
  direction,
  icon,
}: {
  direction: 'prev' | 'next';
  icon: 'arrow' | 'chevron';
}) {
  const path = icon === 'chevron'
    ? direction === 'prev' ? 'M15 18 9 12l6-6' : 'm9 18 6-6-6-6'
    : direction === 'prev' ? 'M19 12H5m7 7-7-7 7-7' : 'M5 12h14m-7-7 7 7-7 7';
  return (
    <svg className="slider-arrow-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={path} />
    </svg>
  );
}

function SliderCanvasBody({
  block,
  plugins,
  selectedNodeId,
  hoveredNodeId,
  dragOverContainerId,
  isEditingEnabled,
  onNodeSelect,
  onNodeHover,
  onBlockUpdate,
  onNavbarDataChange,
  onNavbarElementSelect,
  onFooterElementSelect,
  onHeroElementSelect,
  onCtaSectionElementSelect,
  onFeatureGridElementSelect,
  onCardElementSelect,
  onCounterElementSelect,
  galleryEditorTarget,
  onGalleryElementSelect,
  level,
}: Parameters<typeof ContentGridCanvasBody>[0]) {
  const { text } = useI18n();
  const children = block.children ?? [];
  const rawHeight = block.data?.height;
  const rawPadding = block.data?.padding;
  const legacyPadding =
    typeof rawPadding === 'number'
      ? Math.max(0, Math.min(64, rawPadding))
      : 8;
  const sliderPaddingX = sliderSpacingPixels(
    block.data?.padding_horizontal,
    legacyPadding
  );
  const sliderPaddingTop = sliderSpacingPixels(
    block.data?.padding_top,
    legacyPadding
  );
  const sliderPaddingBottom = sliderSpacingPixels(
    block.data?.padding_bottom,
    legacyPadding
  );
  const slidesVisible = Math.min(
    sliderPresetVisibleSlides(block.data?.preset || 'classic', block.data?.slides_visible),
    Math.max(1, children.length)
  );
  const sliderGap = sliderSpacingPixels(block.data?.gap, 16);
  const canvasSlideWidth = sliderCanvasWidth(slidesVisible, sliderGap);
  const slideHeight = sliderHeightPixels(rawHeight);
  const arrowPosition = block.data?.arrow_position === 'beside' ? 'beside' : 'over';
  const arrowIcon = block.data?.arrow_icon === 'chevron' ? 'chevron' : 'arrow';
  const arrowIconSize = Math.max(12, Math.min(36, Number(block.data?.arrow_icon_size) || 24));
  const arrowThickness = Math.max(1, Math.min(4, Number(block.data?.arrow_thickness) || 2.5));
  const showArrows = block.data?.show_arrows !== false && children.length > slidesVisible;
  const showArrowBeside = showArrows && arrowPosition === 'beside';
  const trackRef = useRef<HTMLDivElement>(null);
  const previousChildCountRef = useRef(children.length);
  const [currentSlide, setCurrentSlide] = useState(0);

  const getCurrentSlide = (track: HTMLDivElement, slides: HTMLElement[], last: number) => {
    const firstLeft = slides[0].offsetLeft;
    let current = 0;
    for (let index = 1; index <= last; index++) {
      if (Math.abs(slides[index].offsetLeft - firstLeft - track.scrollLeft) <
          Math.abs(slides[current].offsetLeft - firstLeft - track.scrollLeft)) {
        current = index;
      }
    }
    return current;
  };

  const updateCurrentSlide = () => {
    const track = trackRef.current;
    if (!track) return;
    const slides = Array.from(track.querySelectorAll<HTMLElement>(
      '.layout-slider-slide:not(.layout-slider-slide--empty)'
    ));
    setCurrentSlide(slides.length > slidesVisible
      ? getCurrentSlide(track, slides, slides.length - slidesVisible)
      : 0);
  };

  useLayoutEffect(() => {
    updateCurrentSlide();
  }, [children.length, slidesVisible]);

  const scrollSliderCanvas = (direction: -1 | 1) => {
    const track = trackRef.current;
    if (!track) return;

    const slides = Array.from(track.querySelectorAll<HTMLElement>(
      '.layout-slider-slide:not(.layout-slider-slide--empty)'
    ));
    const last = slides.length - slidesVisible;
    if (last < 1) return;

    const firstLeft = slides[0].offsetLeft;
    const current = getCurrentSlide(track, slides, last);
    const target = block.data?.loop !== false
      ? (current + direction + last + 1) % (last + 1)
      : Math.max(0, Math.min(last, current + direction));
    setCurrentSlide(target);
    track.scrollTo({
      left: slides[target].offsetLeft - firstLeft,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth',
    });
  };

  useEffect(() => {
    const previousCount = previousChildCountRef.current;
    previousChildCountRef.current = children.length;
    if (children.length <= previousCount) return;

    requestAnimationFrame(() => {
      const track = trackRef.current;
      const slides = Array.from(track?.querySelectorAll<HTMLElement>(
        '.layout-slider-slide:not(.layout-slider-slide--empty)'
      ) ?? []);
      const addedSlide = slides[children.length - 1];
      const firstVisible = slides[Math.max(0, children.length - slidesVisible)];
      if (track && firstVisible && slides[0]) {
        track.scrollTo({
          left: firstVisible.offsetLeft - slides[0].offsetLeft,
          behavior: 'smooth',
        });
      }
      addedSlide?.classList.add('layout-slider-slide--just-added');
      window.setTimeout(
        () => addedSlide?.classList.remove('layout-slider-slide--just-added'),
        1400
      );
    });
  }, [children.length, slidesVisible]);

  return (
    <div
      className={`layout-slider-canvas${block.data?.seamless ? ' layout-slider-canvas--seamless' : ''}${showArrowBeside ? ' layout-slider-canvas--arrows-beside' : ''}${block.data?.arrow_style === 'plain' ? ' layout-slider-canvas--arrow-plain' : ''}`}
      data-slider-preset={block.data?.preset || 'classic'}
      style={{
        padding: `${sliderPaddingTop}px ${sliderPaddingX}px ${sliderPaddingBottom}px`,
        '--slider-canvas-arrow-top': `${sliderPaddingTop + (isEditingEnabled ? 24 : 0) + slideHeight / 2}px`,
        '--slider-canvas-arrow-inset': `${sliderPaddingX + 16 + (isEditingEnabled ? 4 : 0)}px`,
        '--slider-arrow-icon-size': `${arrowIconSize}px`,
        '--slider-arrow-thickness': `${arrowThickness}px`,
      } as React.CSSProperties}
    >
      <div
        className="layout-slider-canvas-track"
        ref={trackRef}
        onScroll={updateCurrentSlide}
        style={{
          '--slider-canvas-gap': `${sliderGap}px`,
          '--slider-canvas-slide-width': canvasSlideWidth,
        } as React.CSSProperties}
      >
        {children.map((child, index) => (
          <React.Fragment key={child.id}>
            {isEditingEnabled && (
              <SliderReorderSlot
                sliderBlockId={block.id}
                slotIndex={index}
              />
            )}
            <div
              className={`layout-slider-slide${child.type === 'block' && child.plugin === 'image-block' ? ' layout-slider-slide--image' : ''}${child.type === 'block' && child.plugin === 'card' ? ' layout-slider-slide--card' : ''}`}
              data-slider-canvas-index={index}
              style={{
                height: `${slideHeight}px`,
                '--slider-card-image-limit': `${slideHeight / 2}px`,
                '--slider-slide-radius': `${sliderRadiusPixels(block.data?.border_radius)}px`,
                '--nested-image-radius': `${
                  child.type === 'block' && child.plugin === 'image-block'
                    ? Math.max(
                        0,
                        Math.min(
                          64,
                          typeof child.data?.border_radius === 'number'
                            ? child.data.border_radius
                            : 8
                        )
                      )
                    : 0
                }px`,
              } as React.CSSProperties}
            >
            <span className="layout-slider-slide-label">
               {text("Slide")} <span>
                {child.type === 'block'
                  ? plugins.find((plugin) => plugin.id === child.plugin)?.name ||
                    child.plugin
                  : text("Container")}
              </span>
            </span>
            <LayoutNodeRenderer
              node={child}
              plugins={plugins}
              selectedNodeId={selectedNodeId}
              hoveredNodeId={hoveredNodeId}
              dragOverContainerId={dragOverContainerId}
              isEditingEnabled={isEditingEnabled}
              onNodeSelect={onNodeSelect}
              onNodeHover={onNodeHover}
              onBlockUpdate={onBlockUpdate}
              onNavbarDataChange={onNavbarDataChange}
              onNavbarElementSelect={onNavbarElementSelect}
              onFooterElementSelect={onFooterElementSelect}
              onHeroElementSelect={onHeroElementSelect}
              onCtaSectionElementSelect={onCtaSectionElementSelect}
              onFeatureGridElementSelect={onFeatureGridElementSelect}
              onCardElementSelect={onCardElementSelect}
              onCounterElementSelect={onCounterElementSelect}
              galleryEditorTarget={galleryEditorTarget}
              onGalleryElementSelect={onGalleryElementSelect}
              level={level + 1}
            />
            </div>
          </React.Fragment>
        ))}
        {isEditingEnabled && (
          <div className="layout-slider-slide layout-slider-slide--empty">
            <ContentGridEmptySlot
              gridBlockId={block.id}
              slotIndex={children.length}
              label={text("Drop here to add a slide")}
            />
          </div>
        )}
      </div>
      {showArrows && (
        <>
          <button
            type="button"
            className="layout-slider-canvas-arrow layout-slider-canvas-arrow--prev"
            aria-label={text("Previous slide")}
            disabled={block.data?.loop === false && currentSlide === 0}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              scrollSliderCanvas(-1);
            }}
          >
            <SliderArrowIcon direction="prev" icon={arrowIcon} />
          </button>
          <button
            type="button"
            className="layout-slider-canvas-arrow layout-slider-canvas-arrow--next"
            aria-label={text("Next slide")}
            disabled={block.data?.loop === false && currentSlide >= children.length - slidesVisible}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              scrollSliderCanvas(1);
            }}
          >
            <SliderArrowIcon direction="next" icon={arrowIcon} />
          </button>
        </>
      )}
    </div>
  );
}

// LayoutNodeRenderer component
interface LayoutNodeRendererProps {
  node: LayoutNode;
  plugins: Plugin[];
  selectedNodeId: string | null;
  hoveredNodeId: string | null;
  dragOverContainerId: string | null;
  siteNavigationData?: Record<string, any>;
  siteFooterData?: Record<string, any>;
  isEditingEnabled?: boolean;
  onNodeSelect: (nodeId: string | null) => void;
  onNodeHover: (nodeId: string | null) => void;
  onBlockUpdate?: (nodeId: string, data: Record<string, any>) => void;
  onNavbarDataChange?: (data: Record<string, any>) => void;
  onNavbarElementSelect?: (target: NavbarEditorTarget) => void;
  onFooterElementSelect?: (target: FooterEditorTarget) => void;
  onHeroElementSelect?: (nodeId: string, target: HeroEditorTarget) => void;
  onCtaSectionElementSelect?: (
    nodeId: string,
    target: CtaSectionEditorTarget
  ) => void;
  onFeatureGridElementSelect?: (
    nodeId: string,
    target: FeatureGridEditorTarget
  ) => void;
  onCardElementSelect?: (nodeId: string, target: CardEditorTarget) => void;
  onCounterElementSelect?: (
    nodeId: string,
    target: CounterEditorTarget
  ) => void;
  galleryEditorTarget?: GalleryEditorTarget;
  onGalleryElementSelect?: (
    nodeId: string,
    target: GalleryEditorTarget
  ) => void;
  level: number;
  isDragging?: boolean;
  isRoot?: boolean;
}

function LayoutNodeRenderer({
  node,
  plugins,
  selectedNodeId,
  hoveredNodeId,
  dragOverContainerId,
  siteNavigationData = {},
  siteFooterData = {},
  isEditingEnabled = true,
  onNodeSelect,
  onNodeHover,
  onBlockUpdate,
  onNavbarDataChange,
  onNavbarElementSelect,
  onFooterElementSelect,
  onHeroElementSelect,
  onCtaSectionElementSelect,
  onFeatureGridElementSelect,
  onCardElementSelect,
  onCounterElementSelect,
  galleryEditorTarget,
  onGalleryElementSelect,
  level,
  isDragging = false,
  isRoot = false,
}: LayoutNodeRendererProps) {
  if (node.type === 'block') {
    return (
      <BlockRenderer
        block={node}
        plugins={plugins}
        siteNavigationData={siteNavigationData}
        siteFooterData={siteFooterData}
        isEditingEnabled={isEditingEnabled}
        selected={selectedNodeId === node.id}
        hovered={hoveredNodeId === node.id}
        selectedNodeId={selectedNodeId}
        hoveredNodeId={hoveredNodeId}
        dragOverContainerId={dragOverContainerId}
        level={level}
        isDragging={isDragging}
        onSelect={() => onNodeSelect(node.id)}
        onDeselect={() => onNodeSelect(null)}
        onHover={(hovered) => onNodeHover(hovered ? node.id : null)}
        onNodeSelect={onNodeSelect}
        onNodeHover={onNodeHover}
        onBlockUpdate={onBlockUpdate}
        onNavbarDataChange={onNavbarDataChange}
        onNavbarElementSelect={onNavbarElementSelect}
        onFooterElementSelect={onFooterElementSelect}
        onHeroElementSelect={onHeroElementSelect}
        onCtaSectionElementSelect={onCtaSectionElementSelect}
        onFeatureGridElementSelect={onFeatureGridElementSelect}
        onCardElementSelect={onCardElementSelect}
        onCounterElementSelect={onCounterElementSelect}
        galleryEditorTarget={galleryEditorTarget}
        onGalleryElementSelect={onGalleryElementSelect}
      />
    );
  }

  return (
    <ContainerRenderer
      container={node}
      plugins={plugins}
      selectedNodeId={selectedNodeId}
      hoveredNodeId={hoveredNodeId}
      dragOverContainerId={dragOverContainerId}
      siteNavigationData={siteNavigationData}
      siteFooterData={siteFooterData}
      isEditingEnabled={isEditingEnabled}
      onNodeSelect={onNodeSelect}
      onNodeHover={onNodeHover}
      onBlockUpdate={onBlockUpdate}
      onNavbarDataChange={onNavbarDataChange}
      onNavbarElementSelect={onNavbarElementSelect}
      onFooterElementSelect={onFooterElementSelect}
      onHeroElementSelect={onHeroElementSelect}
      onCtaSectionElementSelect={onCtaSectionElementSelect}
      onFeatureGridElementSelect={onFeatureGridElementSelect}
      onCardElementSelect={onCardElementSelect}
      onCounterElementSelect={onCounterElementSelect}
      galleryEditorTarget={galleryEditorTarget}
      onGalleryElementSelect={onGalleryElementSelect}
      level={level}
      isDragging={isDragging}
      isRoot={isRoot}
    />
  );
}

// ContainerRenderer component
interface ContainerRendererProps {
  container: LayoutNode & { type: 'container' };
  plugins: Plugin[];
  selectedNodeId: string | null;
  hoveredNodeId: string | null;
  dragOverContainerId: string | null;
  siteNavigationData?: Record<string, any>;
  siteFooterData?: Record<string, any>;
  isEditingEnabled?: boolean;
  onNodeSelect: (nodeId: string | null) => void;
  onNodeHover: (nodeId: string | null) => void;
  onBlockUpdate?: (nodeId: string, data: Record<string, any>) => void;
  onNavbarDataChange?: (data: Record<string, any>) => void;
  onNavbarElementSelect?: (target: NavbarEditorTarget) => void;
  onFooterElementSelect?: (target: FooterEditorTarget) => void;
  onHeroElementSelect?: (nodeId: string, target: HeroEditorTarget) => void;
  onCtaSectionElementSelect?: (
    nodeId: string,
    target: CtaSectionEditorTarget
  ) => void;
  onFeatureGridElementSelect?: (
    nodeId: string,
    target: FeatureGridEditorTarget
  ) => void;
  onCardElementSelect?: (nodeId: string, target: CardEditorTarget) => void;
  onCounterElementSelect?: (
    nodeId: string,
    target: CounterEditorTarget
  ) => void;
  galleryEditorTarget?: GalleryEditorTarget;
  onGalleryElementSelect?: (
    nodeId: string,
    target: GalleryEditorTarget
  ) => void;
  level: number;
  isDragging?: boolean;
  isRoot?: boolean;
}

function ContainerRenderer({
  container,
  plugins,
  selectedNodeId,
  hoveredNodeId,
  dragOverContainerId,
  siteNavigationData = {},
  siteFooterData = {},
  isEditingEnabled = true,
  onNodeSelect,
  onNodeHover,
  onBlockUpdate,
  onNavbarDataChange,
  onNavbarElementSelect,
  onFooterElementSelect,
  onHeroElementSelect,
  onCtaSectionElementSelect,
  onFeatureGridElementSelect,
  onCardElementSelect,
  onCounterElementSelect,
  galleryEditorTarget,
  onGalleryElementSelect,
  level,
  isDragging = false,
  isRoot = false,
}: ContainerRendererProps) {
  const { text } = useI18n();
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging: isSortableDragging,
  } = useSortable({
    id: container.id,
    data: {
      type: 'container',
    },
    disabled: !isEditingEnabled || isRoot, // Root container cannot be dragged
  });

  // Store refs for child elements to calculate drop zone positions
  const elementRefs = useRef<Map<string, HTMLElement>>(new Map());

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isSortableDragging ? 0.5 : 1,
  };

  const isSelected = selectedNodeId === container.id;
  const isHovered = hoveredNodeId === container.id;
  const isDragOver = dragOverContainerId === container.id;
  const sortableProps = isEditingEnabled ? { ...attributes, ...listeners } : {};

  const containerElementRef = useRef<HTMLDivElement | null>(null);
  const leaveTimeoutRef = useRef<number | null>(null);

  const handleMouseEnter = () => {
    // Clear any pending leave timeout
    if (leaveTimeoutRef.current) {
      clearTimeout(leaveTimeoutRef.current);
      leaveTimeoutRef.current = null;
    }

    // Always set this container as hovered when entering
    // Even if we're coming from a child, we want to show hover on the parent
    // when moving from child to parent
    onNodeHover(container.id);
  };

  const handleMouseLeave = (e: React.MouseEvent) => {
    const relatedTarget = e.relatedTarget as Node | null;

    if (!relatedTarget) {
      // We're leaving to outside - clear hover immediately
      if (hoveredNodeId === container.id) {
        onNodeHover(null);
      }
      return;
    }

    // Check if we're leaving to a child element (descendant)
    const isMovingToChild =
      containerElementRef.current?.contains(relatedTarget);

    // Check if we're leaving to a parent or sibling element
    // If relatedTarget contains our element, we're moving to a parent
    const isMovingToParent =
      relatedTarget instanceof Element &&
      containerElementRef.current &&
      relatedTarget.contains(containerElementRef.current);

    if (isMovingToChild || isMovingToParent) {
      // We're moving to a child or parent - use a short delay
      // This gives the target element time to set its hover first
      // and prevents flickering when moving between nested elements
      leaveTimeoutRef.current = setTimeout(() => {
        // Only clear if we're still the hovered element
        // (the new element may have already set its hover)
        if (hoveredNodeId === container.id) {
          onNodeHover(null);
        }
        leaveTimeoutRef.current = null;
      }, 30); // Shorter delay for better responsiveness
    } else {
      // We're leaving to outside or unrelated element - clear hover immediately
      if (hoveredNodeId === container.id) {
        onNodeHover(null);
      }
    }
  };

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (leaveTimeoutRef.current) {
        clearTimeout(leaveTimeoutRef.current);
      }
    };
  }, []);

  const flexStyle = buildFlexStyle(container.flex);
  const isRow = container.flex.flexDirection.startsWith('row');

  // Container wrapper style - always column to have header above children
  // Root container uses its configured dimensions, with special padding for drag and drop
  const containerWrapperStyle: React.CSSProperties = {
    display: 'flex' as const,
    flexDirection: 'column' as const,
    width: flexStyle.width || 'auto',
    height: flexStyle.height || undefined,
    minWidth: flexStyle.minWidth,
    minHeight: isRoot ? '100%' : flexStyle.minHeight,
    maxWidth: flexStyle.maxWidth,
    maxHeight: flexStyle.maxHeight,
    padding: isRoot
      ? '0' // Root container should not add extra padding - blocks should render edge-to-edge
      : flexStyle.padding,
    margin: flexStyle.margin || '0',
    marginLeft: container.style?.['margin-left'],
    marginRight: container.style?.['margin-right'],
    backgroundColor: flexStyle.backgroundColor,
    border: flexStyle.border,
    borderRadius: flexStyle.borderRadius,
    boxShadow: container.style?.['box-shadow'],
    fontSize: container.style?.['font-size'],
    color: container.style?.color,
    textAlign: !isRow
      ? (container.style?.['text-align'] as React.CSSProperties['textAlign'])
      : undefined,
    boxSizing: 'border-box' as const,
  };

  // Children container style - uses flexbox properties from container
  // This is where the actual flex layout happens
  // Note: gap values are already normalized in buildFlexStyle
  // Build style object conditionally to ensure React detects changes
  const childrenStyle: React.CSSProperties = {
    display: flexStyle.display || 'flex',
    flexDirection: flexStyle.flexDirection || 'column',
    flexWrap: flexStyle.flexWrap || 'nowrap',
    justifyContent: flexStyle.justifyContent || 'flex-start',
    alignItems: flexStyle.alignItems || 'stretch',
    width: '100%', // Children container should take full width of parent
    boxSizing: 'border-box' as const,
  };
  const visibleSlotCount = isRoot
    ? container.children.length
    : Math.max(2, container.children.length + 1);

  // Add optional properties only if they exist (not undefined)
  if (flexStyle.alignContent) {
    childrenStyle.alignContent = flexStyle.alignContent;
  }
  if (flexStyle.gap !== undefined) {
    childrenStyle.gap = flexStyle.gap;
  }
  if (flexStyle.rowGap !== undefined) {
    childrenStyle.rowGap = flexStyle.rowGap;
  }
  if (flexStyle.columnGap !== undefined) {
    childrenStyle.columnGap = flexStyle.columnGap;
  }
  if (flexStyle.height) {
    childrenStyle.height = flexStyle.height;
  }
  if (flexStyle.minHeight) {
    childrenStyle.minHeight = flexStyle.minHeight;
  }
  if (flexStyle.maxHeight) {
    childrenStyle.maxHeight = flexStyle.maxHeight;
  }

  // Combine refs - set both the sortable ref and our element ref
  const combinedRef = (node: HTMLDivElement | null) => {
    setNodeRef(node);
    containerElementRef.current = node;
  };

  return (
    <div
      ref={combinedRef}
      style={{ ...style, ...containerWrapperStyle }}
      className={`layout-container ${isRow ? 'layout-container--row' : 'layout-container--column'} ${isRoot ? 'layout-container--root' : ''} ${isSelected ? 'layout-container--selected' : ''} ${isHovered ? 'layout-container--hovered' : ''} ${isDragOver ? 'layout-container--drag-over' : ''} ${isDragging ? 'layout-container--dragging' : ''}`}
      onClick={(e) => {
        if (!isEditingEnabled) return;
        e.stopPropagation();
        onNodeSelect(container.id);
      }}
      onMouseEnter={isEditingEnabled ? handleMouseEnter : undefined}
      onMouseLeave={isEditingEnabled ? handleMouseLeave : undefined}
      {...sortableProps}
    >
      <div
        className={`layout-container-children${container.children.length > 0 ? ' layout-container-children--populated' : ''}`}
        style={childrenStyle}
      >
        {isEditingEnabled && isRoot && (
          <RootDropZone id="root-drop-top" minHeight="60px" />
        )}
        <SortableContext
          items={container.children.map((c) => c.id)}
          strategy={verticalListSortingStrategy}
        >
          {Array.from({ length: visibleSlotCount }).map((_, index) => {
            const child = container.children[index];
            if (!child) {
              return isEditingEnabled && !isRoot ? (
                <LayoutContainerEmptySlot
                  key={`${container.id}-empty-slot-${index}`}
                  containerId={container.id}
                  slotIndex={index}
                />
              ) : null;
            }
            const childKey = `${container.id}-${child.id}`;

            // Determine wrapper width based on child type and its width setting
            // For containers with width: 100%, set wrapper to 100% so the container can use 100% relative to parent
            // For blocks and containers with width: auto, use auto so they don't stretch
            let wrapperWidth: string | undefined = undefined;
            if (child.type === 'container' && child.flex?.width === '100%') {
              wrapperWidth = '100%';
            }
            const isSeparator =
              child.type === 'block' && child.plugin === 'separator';
            const isRowVideoEmbed =
              isRow &&
              child.type === 'block' &&
              child.plugin === 'video-embed';
            const isRowSeparator = isRow && isSeparator;
            const isColumnSeparator = !isRow && isSeparator;
            const isRowDivider =
              isRowSeparator && child.data?.type === 'divider';
            const dividerThickness = [
              'thin',
              'medium',
              'thick',
              'extra-thick',
            ].includes(
              String(
                child.type === 'block' ? child.data?.divider_thickness : ''
              )
            )
              ? String(
                  child.type === 'block' ? child.data?.divider_thickness : ''
                )
              : 'medium';
            const dividerStyle = [
              'solid',
              'dashed',
              'dotted',
              'double',
            ].includes(
              String(child.type === 'block' ? child.data?.divider_style : '')
            )
              ? String(child.type === 'block' ? child.data?.divider_style : '')
              : 'solid';

            return (
              <React.Fragment key={child.id}>
                <div
                  className={`layout-container-child${isSeparator ? ' layout-container-child--separator' : ''}${isRowVideoEmbed ? ' layout-container-child--row-video-embed' : ''}${isRowSeparator ? ' layout-container-child--row-separator' : ''}${isRowDivider ? ` layout-container-child--row-divider layout-container-child--row-divider-${dividerThickness} layout-container-child--row-divider-${dividerStyle}` : ''}`}
                  ref={(node) => {
                    if (node) {
                      elementRefs.current.set(childKey, node);
                    } else {
                      elementRefs.current.delete(childKey);
                    }
                  }}
                  style={{
                    width: isColumnSeparator ? '100%' : wrapperWidth,
                    minWidth: 0, // Allow flex items to shrink below their content size
                    alignSelf: isColumnSeparator ? 'stretch' : undefined,
                    textAlign: isColumnSeparator ? 'initial' : undefined,
                    boxSizing: 'border-box',
                    color:
                      isRowDivider && child.type === 'block'
                        ? child.data?.divider_color ||
                          'var(--theme-text-muted, #64748b)'
                        : undefined,
                  }}
                >
                  {isRowDivider &&
                    child.type === 'block' &&
                    String(child.data?.divider_center_content || '').trim() && (
                      <span
                        className={`layout-row-divider-content layout-row-divider-content--${child.data?.divider_center_content_size || 'md'}`}
                      >
                        {child.data?.divider_center_content}
                      </span>
                    )}
                  <LayoutNodeRenderer
                    node={child}
                    plugins={plugins}
                    selectedNodeId={selectedNodeId}
                    hoveredNodeId={hoveredNodeId}
                    dragOverContainerId={dragOverContainerId}
                    siteNavigationData={siteNavigationData}
                    siteFooterData={siteFooterData}
                    isEditingEnabled={isEditingEnabled}
                    onNodeSelect={onNodeSelect}
                    onNodeHover={onNodeHover}
                    onBlockUpdate={onBlockUpdate}
                    onNavbarDataChange={onNavbarDataChange}
                    onNavbarElementSelect={onNavbarElementSelect}
                    onFooterElementSelect={onFooterElementSelect}
                    onHeroElementSelect={onHeroElementSelect}
                    onCtaSectionElementSelect={onCtaSectionElementSelect}
                    onFeatureGridElementSelect={onFeatureGridElementSelect}
                    onCardElementSelect={onCardElementSelect}
                    onCounterElementSelect={onCounterElementSelect}
                    galleryEditorTarget={galleryEditorTarget}
                    onGalleryElementSelect={onGalleryElementSelect}
                    level={level + 1}
                    isRoot={false}
                  />
                </div>
                {isEditingEnabled && index < container.children.length - 1 && (
                  <DropZone
                    id={`drop-zone-${container.id}-${index + 1}`}
                    previousElementKey={childKey}
                    elementRefs={elementRefs}
                    flexDirection={flexStyle.flexDirection || 'column'}
                  />
                )}
              </React.Fragment>
            );
          })}
        </SortableContext>
        {isEditingEnabled && isRoot && container.children.length === 0 && (
          <div className="layout-container-empty">
             {text("Drop elements or layouts here")} </div>
        )}
        {isEditingEnabled && isRoot && (
          <RootDropZone id="root-drop-bottom" minHeight="150px" />
        )}
      </div>
    </div>
  );
}

// BlockRenderer component
interface BlockRendererProps {
  block: LayoutNode & { type: 'block' };
  plugins: Plugin[];
  siteNavigationData?: Record<string, any>;
  siteFooterData?: Record<string, any>;
  isEditingEnabled?: boolean;
  selected: boolean;
  hovered: boolean;
  selectedNodeId: string | null;
  hoveredNodeId: string | null;
  dragOverContainerId: string | null;
  level: number;
  isDragging: boolean;
  onSelect: () => void;
  onDeselect: () => void;
  onHover: (hovered: boolean) => void;
  onNodeSelect: (nodeId: string | null) => void;
  onNodeHover: (nodeId: string | null) => void;
  onBlockUpdate?: (nodeId: string, data: Record<string, any>) => void;
  onNavbarDataChange?: (data: Record<string, any>) => void;
  onNavbarElementSelect?: (target: NavbarEditorTarget) => void;
  onFooterElementSelect?: (target: FooterEditorTarget) => void;
  onHeroElementSelect?: (nodeId: string, target: HeroEditorTarget) => void;
  onCtaSectionElementSelect?: (
    nodeId: string,
    target: CtaSectionEditorTarget
  ) => void;
  onFeatureGridElementSelect?: (
    nodeId: string,
    target: FeatureGridEditorTarget
  ) => void;
  onCardElementSelect?: (nodeId: string, target: CardEditorTarget) => void;
  onCounterElementSelect?: (
    nodeId: string,
    target: CounterEditorTarget
  ) => void;
  galleryEditorTarget?: GalleryEditorTarget;
  onGalleryElementSelect?: (
    nodeId: string,
    target: GalleryEditorTarget
  ) => void;
}

function BlockRenderer({
  block,
  plugins,
  siteNavigationData = {},
  siteFooterData = {},
  isEditingEnabled = true,
  selected,
  hovered,
  selectedNodeId,
  hoveredNodeId,
  dragOverContainerId,
  level,
  isDragging,
  onSelect,
  onDeselect,
  onHover,
  onNodeSelect,
  onNodeHover,
  onBlockUpdate,
  onNavbarDataChange,
  onNavbarElementSelect,
  onFooterElementSelect,
  onHeroElementSelect,
  onCtaSectionElementSelect,
  onFeatureGridElementSelect,
  onCardElementSelect,
  onCounterElementSelect,
  galleryEditorTarget,
  onGalleryElementSelect,
}: BlockRendererProps) {
  const { text } = useI18n();
  const plugin = plugins.find((p) => p.id === block.plugin);
  const [isTextBlockRichEditing, setIsTextBlockRichEditing] = useState(false);
  const [faqAnswerEditingIndex, setFaqAnswerEditingIndex] = useState<number | null>(null);
  const [tabsContentEditingIndex, setTabsContentEditingIndex] = useState<
    number | null
  >(null);
  const blockWithGlobalData =
    block.plugin === 'nav-bar'
      ? { ...block, data: { ...block.data, ...siteNavigationData } }
      : block.plugin === 'footer'
        ? { ...block, data: { ...block.data, ...siteFooterData } }
        : block;

  // Check if plugin supports inline editing
  const supportsInlineEditing = plugin?.ui_config?.inline_editing === true;

  // Determine if we should show inline editor
  const showInlineEditor =
    isEditingEnabled && selected && supportsInlineEditing && !!plugin;
  const showTextBlockRichEditor =
    isEditingEnabled &&
    isTextBlockRichEditing &&
    block.plugin === 'text-block' &&
    !!plugin;
  const faqItems = Array.isArray(blockWithGlobalData.data?.items)
    ? blockWithGlobalData.data.items
    : [];
  const showFaqAnswerRichEditor =
    isEditingEnabled &&
    faqAnswerEditingIndex !== null &&
    block.plugin === 'faq' &&
    Boolean(faqItems[faqAnswerEditingIndex]) &&
    !!plugin;
  const tabsItems = Array.isArray(blockWithGlobalData.data?.items)
    ? blockWithGlobalData.data.items
    : [];
  const showTabsContentRichEditor =
    isEditingEnabled &&
    tabsContentEditingIndex !== null &&
    block.plugin === 'tabs' &&
    Boolean(tabsItems[tabsContentEditingIndex]) &&
    !!plugin;
  const showEmptyTextPlaceholder =
    isEditingEnabled &&
    block.plugin === 'text-block' &&
    isRichTextEmpty(block.data?.content);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging: isSortableDragging,
  } = useSortable({
    id: block.id,
    data: {
      type: 'block',
    },
    // Disable drag and drop when inline editing is active
    disabled:
      !isEditingEnabled ||
      showInlineEditor ||
      showTextBlockRichEditor ||
      showFaqAnswerRichEditor ||
      showTabsContentRichEditor,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isSortableDragging ? 0.5 : 1,
  };

  const blockElementRef = useRef<HTMLDivElement | null>(null);
  const leaveTimeoutRef = useRef<number | null>(null);

  const handleMouseEnter = () => {
    // Clear any pending leave timeout
    if (leaveTimeoutRef.current) {
      clearTimeout(leaveTimeoutRef.current);
      leaveTimeoutRef.current = null;
    }
    // Set this block as hovered
    onHover(true);
  };

  const handleMouseLeave = (e: React.MouseEvent) => {
    // Check if we're leaving to a parent container
    const relatedTarget = e.relatedTarget as Node | null;
    const isMovingToParent =
      relatedTarget &&
      blockElementRef.current?.parentElement?.contains(relatedTarget);

    if (isMovingToParent) {
      // We're moving to a parent - clear hover after a short delay
      // This prevents flickering when moving between child and parent
      leaveTimeoutRef.current = setTimeout(() => {
        onHover(false);
        leaveTimeoutRef.current = null;
      }, 50);
    } else {
      // We're leaving to outside - clear hover immediately
      onHover(false);
    }
  };

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (leaveTimeoutRef.current) {
        clearTimeout(leaveTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!selected || block.plugin !== 'text-block') {
      setIsTextBlockRichEditing(false);
    }
  }, [selected, block.plugin]);

  useEffect(() => {
    if (
      !selected ||
      block.plugin !== 'faq' ||
      (faqAnswerEditingIndex !== null && !faqItems[faqAnswerEditingIndex])
    ) {
      setFaqAnswerEditingIndex(null);
    }
  }, [selected, block.plugin, faqAnswerEditingIndex, faqItems]);

  useEffect(() => {
    if (
      !selected ||
      block.plugin !== 'tabs' ||
      (tabsContentEditingIndex !== null && !tabsItems[tabsContentEditingIndex])
    ) {
      setTabsContentEditingIndex(null);
    }
  }, [selected, block.plugin, tabsContentEditingIndex, tabsItems]);

  // Combine refs - set both the sortable ref and our element ref
  const combinedRef = (node: HTMLDivElement | null) => {
    setNodeRef(node);
    blockElementRef.current = node;
  };

  // Only apply drag listeners when not in inline editing mode
  const guardedDragListeners = Object.fromEntries(
    Object.entries(listeners || {}).map(([eventName, listener]) => [
      eventName,
      (event: React.SyntheticEvent) => {
        if (isPluginElementEditorEvent(event)) {
          event.stopPropagation();
          return;
        }
        (listener as (event: React.SyntheticEvent) => void)(event);
      },
    ])
  );
  const dragProps =
    isEditingEnabled &&
    !showInlineEditor &&
    !showTextBlockRichEditor &&
    !showFaqAnswerRichEditor &&
    !showTabsContentRichEditor
      ? { ...attributes, ...guardedDragListeners }
      : {};

  return (
    <div
      ref={combinedRef}
      style={style}
      className={`layout-block ${selected ? 'layout-block--selected' : ''} ${hovered ? 'layout-block--hovered' : ''} ${isDragging ? 'layout-block--dragging' : ''} ${showInlineEditor ? 'layout-block--inline-editing' : ''} ${block.plugin === 'content-grid' || block.plugin === 'steps' ? 'layout-block--content-grid' : ''}`}
      onClick={(e) => {
        if (!isEditingEnabled) return;
        if (block.plugin === 'feature-grid') {
          const featureGridTarget = getFeatureGridTargetFromEvent(e);
          if (featureGridTarget && onFeatureGridElementSelect) {
            e.stopPropagation();
            onFeatureGridElementSelect(block.id, featureGridTarget);
            return;
          }
        }
        if (isPluginElementEditorEvent(e)) {
          e.stopPropagation();
          return;
        }
        e.stopPropagation();
        onSelect();
      }}
      onMouseEnter={isEditingEnabled ? handleMouseEnter : undefined}
      onMouseLeave={isEditingEnabled ? handleMouseLeave : undefined}
      {...dragProps}
    >
      <div className="layout-block-content">
        {showInlineEditor ? (
          <div
            className="layout-block-inline-editor"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onDeselect();
              }
              e.stopPropagation();
            }}
            onKeyUp={(e) => e.stopPropagation()}
            onKeyPress={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <DynamicForm
              key={block.id}
              schema={plugin.schema}
              uiConfig={plugin.ui_config}
              data={blockWithGlobalData.data || {}}
              onChange={(data) => onBlockUpdate?.(block.id, data)}
            />
            <div className="layout-block-inline-editor-actions">
              <button
                type="button"
                className="ui-button ui-button--primary layout-block-inline-editor-save"
                onClick={(event) => {
                  event.stopPropagation();
                  onDeselect();
                }}
              >
                 {text("Save & close")} </button>
            </div>
          </div>
        ) : showTextBlockRichEditor ? (
          <div
            className="layout-block-rich-text-editor"
            onClick={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                setIsTextBlockRichEditing(false);
              }
              event.stopPropagation();
            }}
            onKeyUp={(event) => event.stopPropagation()}
            onKeyPress={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <RichTextEditor
              value={(blockWithGlobalData.data?.content ?? '') as string}
              onChange={(content) =>
                onBlockUpdate?.(block.id, {
                  ...(blockWithGlobalData.data || {}),
                  content,
                })
              }
              placeholder={text("Enter your content here...")}
            />
            <div className="layout-block-rich-text-editor-actions">
              <button
                type="button"
                className="ui-button ui-button--primary layout-block-rich-text-editor-save"
                onClick={() => setIsTextBlockRichEditing(false)}
              >
                 {text("Save & close")} </button>
            </div>
          </div>
        ) : showFaqAnswerRichEditor ? (
          <div
            className="layout-block-rich-text-editor faq-canvas-answer-editor"
            onClick={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                setFaqAnswerEditingIndex(null);
              }
              event.stopPropagation();
            }}
            onKeyUp={(event) => event.stopPropagation()}
            onKeyPress={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="faq-canvas-answer-editor__heading">
               {text("Answer to:")} {faqItems[faqAnswerEditingIndex!]?.question || text("Question {number}", { number: faqAnswerEditingIndex! + 1 })}
            </div>
            <RichTextEditor
              value={(faqItems[faqAnswerEditingIndex!]?.answer ?? '') as string}
              onChange={(answer) => {
                const items = [...faqItems];
                items[faqAnswerEditingIndex!] = {
                  ...items[faqAnswerEditingIndex!],
                  answer,
                };
                onBlockUpdate?.(block.id, {
                  ...(blockWithGlobalData.data || {}),
                  items,
                });
              }}
              placeholder={text("Write the answer here...")}
            />
            <div className="layout-block-rich-text-editor-actions">
              <button
                type="button"
                className="ui-button ui-button--primary layout-block-rich-text-editor-save"
                onClick={() => setFaqAnswerEditingIndex(null)}
              >
                 {text("Save & close")} </button>
            </div>
          </div>
        ) : showTabsContentRichEditor ? (
          <div
            className="layout-block-rich-text-editor tabs-canvas-content-editor"
            onClick={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                setTabsContentEditingIndex(null);
              }
              event.stopPropagation();
            }}
            onKeyUp={(event) => event.stopPropagation()}
            onKeyPress={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="tabs-canvas-content-editor__heading">
               {text("Content for:")}{' '}
              {tabsItems[tabsContentEditingIndex!]?.label ||
                text("Tab {number}", { number: tabsContentEditingIndex! + 1 })}
            </div>
            <RichTextEditor
              value={
                (tabsItems[tabsContentEditingIndex!]?.content ?? '') as string
              }
              onChange={(content) => {
                const items = [...tabsItems];
                items[tabsContentEditingIndex!] = {
                  ...items[tabsContentEditingIndex!],
                  content,
                };
                onBlockUpdate?.(block.id, {
                  ...(blockWithGlobalData.data || {}),
                  items,
                });
              }}
              placeholder={text("Write the content for this tab...")}
            />
            <div className="layout-block-rich-text-editor-actions">
              <button
                type="button"
                className="ui-button ui-button--primary layout-block-rich-text-editor-save"
                onClick={() => setTabsContentEditingIndex(null)}
              >
                 {text("Save & close")} </button>
            </div>
          </div>
        ) : plugin && (block.plugin === 'content-grid' || block.plugin === 'steps') ? (
          <ContentGridCanvasBody
            block={block}
            plugins={plugins}
            selectedNodeId={selectedNodeId}
            hoveredNodeId={hoveredNodeId}
            dragOverContainerId={dragOverContainerId}
            isEditingEnabled={isEditingEnabled}
            onNodeSelect={onNodeSelect}
            onNodeHover={onNodeHover}
            onBlockUpdate={onBlockUpdate}
            onNavbarDataChange={onNavbarDataChange}
            onNavbarElementSelect={onNavbarElementSelect}
            onFooterElementSelect={onFooterElementSelect}
            onHeroElementSelect={onHeroElementSelect}
            onCtaSectionElementSelect={onCtaSectionElementSelect}
            onFeatureGridElementSelect={onFeatureGridElementSelect}
            onCardElementSelect={onCardElementSelect}
            onCounterElementSelect={onCounterElementSelect}
            galleryEditorTarget={galleryEditorTarget}
            onGalleryElementSelect={onGalleryElementSelect}
            level={level}
            steps={block.plugin === 'steps'}
          />
        ) : plugin && block.plugin === 'slider' ? (
          <SliderCanvasBody
            block={block}
            plugins={plugins}
            selectedNodeId={selectedNodeId}
            hoveredNodeId={hoveredNodeId}
            dragOverContainerId={dragOverContainerId}
            isEditingEnabled={isEditingEnabled}
            onNodeSelect={onNodeSelect}
            onNodeHover={onNodeHover}
            onBlockUpdate={onBlockUpdate}
            onNavbarDataChange={onNavbarDataChange}
            onNavbarElementSelect={onNavbarElementSelect}
            onFooterElementSelect={onFooterElementSelect}
            onHeroElementSelect={onHeroElementSelect}
            onCtaSectionElementSelect={onCtaSectionElementSelect}
            onFeatureGridElementSelect={onFeatureGridElementSelect}
            onCardElementSelect={onCardElementSelect}
            onCounterElementSelect={onCounterElementSelect}
            galleryEditorTarget={galleryEditorTarget}
            onGalleryElementSelect={onGalleryElementSelect}
            level={level}
          />
        ) : plugin && showEmptyTextPlaceholder ? (
          <div
            className="text-block-empty-placeholder"
            onDoubleClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onSelect();
              setIsTextBlockRichEditing(true);
            }}
          >
             {text("Here is a text block. This is a placeholder — click to edit.")} </div>
        ) : plugin ? (
          <BlockContentRenderer
            block={blockWithGlobalData}
            plugin={plugin}
            selected={selected}
            isEditingEnabled={isEditingEnabled}
            onBlockUpdate={onBlockUpdate}
            onNavbarDataChange={onNavbarDataChange}
            onNavbarElementSelect={onNavbarElementSelect}
            onFooterElementSelect={onFooterElementSelect}
            onHeroElementSelect={onHeroElementSelect}
            onCtaSectionElementSelect={onCtaSectionElementSelect}
            onFeatureGridElementSelect={onFeatureGridElementSelect}
            onCardElementSelect={onCardElementSelect}
            onCounterElementSelect={onCounterElementSelect}
            galleryEditorTarget={galleryEditorTarget}
            onGalleryElementSelect={onGalleryElementSelect}
            onTextBlockInlineEdit={() => {
              onSelect();
              setIsTextBlockRichEditing(true);
            }}
            onFaqAnswerInlineEdit={(index) => {
              onSelect();
              setFaqAnswerEditingIndex(index);
            }}
            onTabsContentInlineEdit={(index) => {
              onSelect();
              setTabsContentEditingIndex(index);
            }}
            onTabsSelect={onSelect}
            onFaqSectionSelect={onSelect}
          />
        ) : (
          <div className="layout-block-placeholder">
            {block.plugin}  {text("(plugin not found)")} </div>
        )}
      </div>
    </div>
  );
}

// BlockContentRenderer - renders actual block content
interface BlockContentRendererProps {
  block: LayoutNode & { type: 'block' };
  plugin: Plugin;
  selected?: boolean;
  isEditingEnabled?: boolean;
  onBlockUpdate?: (nodeId: string, data: Record<string, any>) => void;
  onNavbarDataChange?: (data: Record<string, any>) => void;
  onFooterDataChange?: (data: Record<string, any>) => void;
  onNavbarElementSelect?: (target: NavbarEditorTarget) => void;
  onFooterElementSelect?: (target: FooterEditorTarget) => void;
  onHeroElementSelect?: (nodeId: string, target: HeroEditorTarget) => void;
  onCtaSectionElementSelect?: (
    nodeId: string,
    target: CtaSectionEditorTarget
  ) => void;
  onFeatureGridElementSelect?: (
    nodeId: string,
    target: FeatureGridEditorTarget
  ) => void;
  onCardElementSelect?: (nodeId: string, target: CardEditorTarget) => void;
  onCounterElementSelect?: (
    nodeId: string,
    target: CounterEditorTarget
  ) => void;
  galleryEditorTarget?: GalleryEditorTarget;
  onGalleryElementSelect?: (
    nodeId: string,
    target: GalleryEditorTarget
  ) => void;
  onTextBlockInlineEdit?: () => void;
  onFaqAnswerInlineEdit?: (index: number) => void;
  onTabsContentInlineEdit?: (index: number) => void;
  onTabsSelect?: () => void;
  onFaqSectionSelect?: () => void;
}

function BlockContentRenderer({
  block,
  plugin,
  selected = false,
  isEditingEnabled = true,
  onBlockUpdate,
  onNavbarDataChange,
  onFooterDataChange,
  onNavbarElementSelect,
  onFooterElementSelect,
  onHeroElementSelect,
  onCtaSectionElementSelect,
  onFeatureGridElementSelect,
  onCardElementSelect,
  onCounterElementSelect,
  galleryEditorTarget,
  onGalleryElementSelect,
  onTextBlockInlineEdit,
  onFaqAnswerInlineEdit,
  onTabsContentInlineEdit,
  onTabsSelect,
  onFaqSectionSelect,
}: BlockContentRendererProps) {
  const { text, language } = useI18n();
  const { themeRevision } = useTheme();
  const [html, setHtml] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const shadowHostRef = useRef<HTMLDivElement>(null);
  const shadowRootRef = useRef<ShadowRoot | null>(null);
  const [pagePluginCss, setPagePluginCss] = useState<string>('');
  const featureGridSessionRef = useRef<{ html: string; blockId: string; resume: (container: HTMLElement) => void } | null>(null);

  useLayoutEffect(() => {
    const host = shadowHostRef.current;
    if (!host) return;
    host.classList.toggle(
      'block-content-shadow-host--in-row',
      Boolean(
        host.closest('.layout-container--row > .layout-container-children')
      )
    );
    host.classList.toggle(
      'block-content-shadow-host--in-content-grid',
      Boolean(host.closest('.layout-content-grid-slot-wrap'))
    );
  });

  const latestBlockContentRef = useRef({
    blockData: block.data,
    onBlockUpdate,
    onNavbarDataChange,
    onFooterDataChange,
    onNavbarElementSelect,
    onFooterElementSelect,
    onHeroElementSelect,
    onCtaSectionElementSelect,
    onFeatureGridElementSelect,
    onCardElementSelect,
    onCounterElementSelect,
    onGalleryElementSelect,
    onTextBlockInlineEdit,
    onFaqAnswerInlineEdit,
    onTabsContentInlineEdit,
    onTabsSelect,
    onFaqSectionSelect,
  });

  latestBlockContentRef.current = {
    blockData: block.data,
    onBlockUpdate,
    onNavbarDataChange,
    onFooterDataChange,
    onNavbarElementSelect,
    onFooterElementSelect,
    onHeroElementSelect,
    onCtaSectionElementSelect,
    onFeatureGridElementSelect,
    onCardElementSelect,
    onCounterElementSelect,
    onGalleryElementSelect,
    onTextBlockInlineEdit,
    onFaqAnswerInlineEdit,
    onTabsContentInlineEdit,
    onTabsSelect,
    onFaqSectionSelect,
  };

  useEffect(() => {
    const controller = new AbortController();

    const renderBlock = async () => {
      if (
        block.plugin === 'gallery' &&
        (!Array.isArray(block.data?.images) ||
          !block.data.images.some((image: any) =>
            String(image?.url || '').trim()
          ))
      ) {
        setError(null);
        setHtml(
          `<section class="gallery gallery--grid gallery--ratio-landscape gallery--fit-cover" aria-label="${text('Empty image gallery')}"><ul class="gallery__items gallery__items--empty" role="list"><li class="gallery__empty"><span>${text('Choose images in the Gallery sidebar')}</span></li></ul></section>`
        );
        setLoading(false);
        return;
      }

      if (
        block.plugin === 'faq' &&
        (!Array.isArray(block.data?.items) ||
          !block.data.items.some((item: any) => String(item?.question || '').trim()))
      ) {
        setError(null);
        setHtml(
          `<section class="faq faq__empty" data-faq-editor-empty aria-label="${text('Empty FAQ')}"><span>${text('Add your first FAQ question')}</span></section>`
        );
        setLoading(false);
        return;
      }

      if (
        block.plugin === 'image-block' &&
        !String(block.data?.url || '').trim()
      ) {
        const rawSize = Number(block.data?.size);
        const size =
          Number.isFinite(rawSize) && rawSize > 0
            ? Math.min(rawSize, 100)
            : 100;
        const align = ['left', 'center', 'right'].includes(block.data?.align)
          ? block.data.align
          : 'left';
        setError(null);
        setHtml(
          `<div class="image-block image-block--placeholder image-block--${align}" style="--img-size: ${size}%"><div class="image-block__placeholder" role="img" aria-label="${text('Image placeholder')}"><svg class="image-block__placeholder-icon" viewBox="0 0 48 38" aria-hidden="true"><rect x="2" y="2" width="44" height="34" rx="4"></rect><circle cx="34" cy="12" r="4"></circle><path d="M5 31l12-12 8 8 5-5 13 13"></path></svg></div></div>`
        );
        setLoading(false);
        return;
      }

      if (
        block.plugin === 'video-embed' &&
        !String(block.data?.url || '').trim()
      ) {
        const rawSize = Number(block.data?.size);
        const size =
          Number.isFinite(rawSize) && rawSize > 0
            ? Math.min(rawSize, 100)
            : 100;
        const align = ['left', 'center', 'right'].includes(block.data?.align)
          ? block.data.align
          : 'center';
        const aspectRatios: Record<string, string> = {
          '16:9': '56.25%',
          '4:3': '75%',
          '1:1': '100%',
          '21:9': '42.857%',
          '9:16': '177.778%',
        };
        const aspectPadding =
          aspectRatios[String(block.data?.aspect_ratio)] || '56.25%';
        setError(null);
        setHtml(
          `<div class="video-embed video-embed--placeholder video-embed--${align}" style="--video-size: ${size}%; --video-aspect-padding: ${aspectPadding}"><div class="video-embed__wrapper"><div class="video-embed__placeholder" role="img" aria-label="${text('Video placeholder')}"><div class="video-embed__placeholder-play" aria-hidden="true"><span></span></div></div></div></div>`
        );
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        setError(null);
        const { pagesApi } = await import('../../api/client');
        const renderedHtml = await pagesApi.renderBlock(
          {
            id: block.id,
            plugin: block.plugin,
            data: block.data || {},
          },
          controller.signal
        );
        if (!controller.signal.aborted) {
          setHtml(renderedHtml);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        console.error('Failed to render block:', err);
        setError(text("Failed to render block"));
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    renderBlock();

    return () => controller.abort();
  }, [block.id, block.plugin, JSON.stringify(block.data), text]);

  useEffect(() => {
    let cancelled = false;

    loadPagePluginCss(themeRevision)
      .then((css) => {
        if (!cancelled) {
          setPagePluginCss(css);
        }
      })
      .catch((err) => {
        console.error('Failed to load page plugin CSS:', err);
        if (!cancelled) {
          setPagePluginCss('');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [themeRevision]);

  // Create shadow DOM for style isolation with page/plugin styles
  useEffect(() => {
    if (!shadowHostRef.current) return;

    // Plugin markup lives in a shadow root, so its stylesheet cannot inspect
    // the surrounding layout container directly. Mirror the immediate row
    // context onto the host for context-aware plugins such as Separator.
    shadowHostRef.current.classList.toggle(
      'block-content-shadow-host--in-row',
      Boolean(
        shadowHostRef.current.closest(
          '.layout-container--row > .layout-container-children'
        )
      )
    );
    shadowHostRef.current.classList.toggle(
      'block-content-shadow-host--in-content-grid',
      Boolean(
        shadowHostRef.current.closest('.layout-content-grid-slot-wrap')
      )
    );

    if (
      !shadowRootRef.current ||
      shadowRootRef.current.host !== shadowHostRef.current
    ) {
      const shadowRoot = shadowHostRef.current.attachShadow({ mode: 'open' });
      shadowRootRef.current = shadowRoot;
    }

    const shadowRoot = shadowRootRef.current;

    // Clear existing content
    shadowRoot.innerHTML = '';

    // Extract font imports from page CSS and add them to the main document
    // (fonts need to be loaded at document level to work in shadow DOM)
    const fontImportRegex = /@import\s+url\([^)]+\);?/g;
    const fontImports = pagePluginCss.match(fontImportRegex) || [];
    let cssWithoutImports = pagePluginCss.replace(fontImportRegex, '');

    // CRITICAL: Replace document-level selectors with :host for Shadow DOM compatibility
    // CSS custom properties and styles defined on html/body/:root won't work in Shadow DOM
    // because these selectors refer to document elements, not the shadow root
    cssWithoutImports = cssWithoutImports
      .replace(/:root\s*\{/g, ':host {')
      .replace(/\bhtml\s*\{/g, ':host {')
      .replace(/\bbody\s*\{/g, ':host {');

    // Ensure fonts are loaded in main document
    fontImports.forEach((fontImport) => {
      const installKey = fontImportInstallKey(fontImport);
      const existingStyle = document.querySelector(
        `style[data-font-import="${installKey}"]`
      );
      if (!existingStyle) {
        const fontStyle = document.createElement('style');
        fontStyle.setAttribute('data-font-import', installKey);
        fontStyle.textContent = fontImport;
        document.head.appendChild(fontStyle);
      }
    });

    // Add fallback tokens followed by the active theme and plugin CSS.
    const pageStyle = document.createElement('style');
    pageStyle.textContent = `
      ${PAGE_PREVIEW_BASE_CSS}
      ${cssWithoutImports}
      
      :host {
        /* Ensure :host is a block element */
        display: block;
        /* Override body/html styles that shouldn't apply to individual blocks */
        background: transparent !important;
        min-height: auto !important;
        height: auto !important;
        /* Allow block to size naturally */
        overflow: visible !important;
      }

      :host(.block-content-shadow-host--in-content-grid) {
        height: 100% !important;
        min-height: 100% !important;
      }

      :host(.block-content-shadow-host--in-content-grid) > * {
        box-sizing: border-box;
        height: 100%;
      }
    `;
    shadowRoot.appendChild(pageStyle);

    if (block.plugin === 'separator') {
      const separatorEditorStyle = document.createElement('style');
      separatorEditorStyle.textContent = `
        :host(.block-content-shadow-host--in-row) {
          display: block !important;
          height: 100% !important;
          min-height: 100% !important;
          align-self: stretch !important;
        }

        :host(.block-content-shadow-host--in-row) .separator {
          position: relative !important;
          width: auto !important;
          height: 100% !important;
          min-height: 100% !important;
          align-self: stretch !important;
        }

        :host(.block-content-shadow-host--in-row)
          .separator--type-divider
          .separator__line {
          display: none !important;
        }

        :host(.block-content-shadow-host--in-row)
          .separator--type-divider
          .separator__center {
          display: none !important;
        }

        :host(.block-content-shadow-host--in-row)
          .separator--type-divider::before {
          content: '';
          position: absolute;
          top: 0;
          bottom: 0;
          left: 50%;
          transform: translateX(-50%);
          border-left: var(
              --separator-divider-thickness,
              var(--separator-line-medium, 2px)
            )
            var(--separator-divider-style, solid)
            var(
              --separator-line-color,
              var(--theme-text-muted, #64748b)
            );
          pointer-events: none;
        }
      `;
      shadowRoot.appendChild(separatorEditorStyle);
    }

    if (
      block.plugin === 'image-block' &&
      !String(latestBlockContentRef.current.blockData?.url || '').trim()
    ) {
      const imagePlaceholderStyle = document.createElement('style');
      imagePlaceholderStyle.textContent = `
        .image-block__placeholder {
          display: grid;
          width: 100%;
          min-height: clamp(10rem, 24vw, 18rem);
          place-items: center;
          box-sizing: border-box;
          border: 1px solid #d1d5db;
          border-radius: 8px;
          background: #e5e7eb;
        }

        .image-block__placeholder-icon {
          display: block;
          width: clamp(3rem, 8vw, 4.5rem);
          height: auto;
          fill: none;
          stroke: #6b7280;
          stroke-width: 2.5;
          stroke-linecap: round;
          stroke-linejoin: round;
        }
      `;
      shadowRoot.appendChild(imagePlaceholderStyle);
    }

    if (
      block.plugin === 'image-block' &&
      shadowHostRef.current.closest('.layout-slider-slide--image')
    ) {
      const sliderImageStyle = document.createElement('style');
      sliderImageStyle.textContent = `
        [data-block-id][data-plugin='image-block'] {
          width: 100%;
          height: 100%;
        }
        .image-block {
          width: 100% !important;
          max-width: none !important;
          height: 100%;
          overflow: hidden;
          border-radius: var(--img-radius, 8px);
        }
        .image-block-wrapper,
        .image-block img {
          width: 100%;
          max-width: none;
          height: 100%;
          border-radius: inherit;
        }
        .image-block-wrapper {
          min-height: 0;
          overflow: hidden;
        }
        .image-block img { display: block; object-fit: cover; }
        .image-block:has(.image-block-caption) {
          display: flex;
          flex-direction: column;
        }
        .image-block:has(.image-block-caption) .image-block-wrapper {
          flex: 1 1 auto;
          height: auto;
        }
        .image-block-caption {
          flex: 0 0 auto;
          box-sizing: border-box;
          max-height: 35%;
          margin: 0;
          padding: var(--theme-spacing-sm, 0.5rem);
          overflow: auto;
        }
      `;
      shadowRoot.appendChild(sliderImageStyle);
    }

    if (
      block.plugin === 'card' &&
      shadowHostRef.current.closest('.layout-slider-slide--card')
    ) {
      const sliderCardStyle = document.createElement('style');
      sliderCardStyle.textContent = `
        :host {
          height: 100% !important;
          min-height: 0 !important;
        }
        /* Core's preview wrapper must preserve the slide's definite height. */
        [data-block-id][data-plugin='card'],
        .card {
          width: 100%;
          max-width: 100%;
          height: 100%;
          max-height: 100%;
          box-sizing: border-box;
        }
        .card {
          border-radius: var(--slider-slide-radius, 16px);
        }
        .card .card__image-area {
          min-height: 0;
          height: min(var(--card-image-height, 250px), var(--slider-card-image-limit));
          max-height: var(--slider-card-image-limit);
          box-sizing: border-box;
          overflow: hidden;
        }
        .card > .card__image-area {
          flex: 0 1 auto;
          min-height: 0;
          height: min(var(--card-image-height, 250px), 50%);
          max-height: 50%;
          box-sizing: border-box;
          overflow: hidden;
        }
        .card .card__image-area :is(.card__image-wrap, .card__image, .card__image-placeholder) {
          height: 100%;
          max-height: 100%;
        }
        .card > .card__content {
          overflow: auto;
          box-sizing: border-box;
        }
        .card > .card__content > * {
          flex-shrink: 0;
        }
      `;
      shadowRoot.appendChild(sliderCardStyle);
    }

    if (block.plugin === 'slider' && isEditingEnabled) {
      const sliderEditorStyle = document.createElement('style');
      sliderEditorStyle.textContent = `
        [data-slider-element-key] {
          outline: 1px dashed color-mix(in srgb, var(--theme-primary, #2563eb) 65%, transparent);
          outline-offset: -2px;
          cursor: pointer;
        }
        [data-slider-element-key]:hover {
          outline: 2px solid var(--theme-primary, #2563eb);
          outline-offset: -2px;
        }
        [data-slider-element-key][data-slider-editing='true'] {
          outline: 2px solid var(--theme-primary, #2563eb);
          outline-offset: 2px;
          cursor: text;
        }
      `;
      shadowRoot.appendChild(sliderEditorStyle);
    }

    if (block.plugin === 'nav-bar') {
      const navbarEditorStyle = document.createElement('style');
      navbarEditorStyle.textContent = `
        .navbar--position-fixed {
          position: relative !important;
          top: auto !important;
          left: auto !important;
          right: auto !important;
        }

        ${
          isEditingEnabled
            ? `
          .navbar__logo,
          .navbar__logo-text,
          .navbar__menu-item,
          .navbar__cta,
          .navbar__appearance {
            outline: 1.5px dashed #007bff !important;
            outline-offset: -2px !important;
            cursor: pointer !important;
          }

          .navbar__logo:hover,
          .navbar__logo-text:hover,
          .navbar__menu-item:hover,
          .navbar__cta:hover,
          .navbar__appearance:hover {
            outline-style: solid !important;
          }

          [data-navbar-element-key] {
            cursor: grab !important;
          }

          [data-navbar-element-key].nav-bar-editor-dragging {
            opacity: 0.55 !important;
          }

          [data-navbar-element-key].nav-bar-editor-drop-target {
            outline: 2px solid #007bff !important;
            outline-offset: 2px !important;
          }
        `
            : ''
        }
      `;
      shadowRoot.appendChild(navbarEditorStyle);
    }

    if (block.plugin === 'footer' && isEditingEnabled) {
      const footerEditorStyle = document.createElement('style');
      footerEditorStyle.textContent = `
        [data-footer-element-key] {
          outline: 2px dashed #007bff !important;
          outline-offset: 6px !important;
          cursor: grab !important;
        }

        [data-footer-element-key]:hover {
          outline-style: solid !important;
        }

        [data-footer-element-key].footer-editor-dragging {
          opacity: 0.45 !important;
        }

        [data-footer-element-key].footer-editor-drop-target {
          outline-style: solid !important;
          outline-width: 3px !important;
          background-color: color-mix(in srgb, #007bff 8%, transparent) !important;
        }

        .footer__divider[data-footer-element-key] {
          height: 12px !important;
          background: linear-gradient(
            to bottom,
            transparent calc(50% - 0.5px),
            var(--footer-divider-color, var(--theme-border)) calc(50% - 0.5px),
            var(--footer-divider-color, var(--theme-border)) calc(50% + 0.5px),
            transparent calc(50% + 0.5px)
          ) !important;
        }

        .footer__logo,
        .footer__tagline,
        .footer__column-title,
        .footer__link,
        .footer__social-title,
        .footer__social-link,
        .footer__newsletter,
        .footer__copyright,
        .footer__legal {
          outline: 1.5px dashed #007bff !important;
          outline-offset: 3px !important;
          cursor: pointer !important;
        }

        .footer__logo:hover,
        .footer__tagline:hover,
        .footer__column-title:hover,
        .footer__link:hover,
        .footer__social-title:hover,
        .footer__social-link:hover,
        .footer__newsletter:hover,
        .footer__copyright:hover,
        .footer__legal:hover {
          outline-style: solid !important;
        }

        [data-footer-edit-field][data-footer-editing="true"] {
          cursor: text !important;
          user-select: text !important;
        }

        [data-footer-edit-field][data-footer-editing="true"]:focus {
          outline: 2px solid #007bff !important;
          outline-offset: 3px !important;
          background: color-mix(in srgb, #007bff 7%, transparent) !important;
        }
      `;
      shadowRoot.appendChild(footerEditorStyle);
    }

    if (block.plugin === 'hero' && isEditingEnabled) {
      const heroEditorStyle = document.createElement('style');
      heroEditorStyle.textContent = `
        [data-hero-element-key^="layout:"] {
          outline: 2px dashed #007bff !important;
          outline-offset: 4px !important;
          cursor: grab !important;
        }

        .hero__image,
        .hero__image-placeholder,
        .hero__icon,
        .hero__eyebrow,
        .hero__title,
        .hero__subtitle,
        .hero__description,
        .hero__button {
          outline: 1.5px dashed #007bff !important;
          outline-offset: 3px !important;
          cursor: pointer !important;
        }

        .hero__image:hover,
        .hero__image-placeholder:hover,
        .hero__icon:hover,
        .hero__eyebrow:hover,
        .hero__title:hover,
        .hero__subtitle:hover,
        .hero__description:hover,
        .hero__button:hover {
          outline-style: solid !important;
        }

        [data-hero-element-key].hero-editor-dragging {
          opacity: 0.45 !important;
        }

        [data-hero-element-key].hero-editor-drop-target {
          outline-style: solid !important;
          outline-width: 2px !important;
          background: color-mix(in srgb, #007bff 8%, transparent) !important;
        }

        [data-hero-element-key][data-hero-editing="true"] {
          -webkit-user-select: text !important;
          user-select: text !important;
          cursor: text !important;
        }

        [data-hero-element-key][data-hero-editing="true"]:focus {
          outline-style: solid !important;
          outline-width: 2px !important;
          background: color-mix(in srgb, #007bff 7%, transparent) !important;
        }
      `;
      shadowRoot.appendChild(heroEditorStyle);
    }

    if (block.plugin === 'cta-section' && isEditingEnabled) {
      const ctaSectionEditorStyle = document.createElement('style');
      ctaSectionEditorStyle.textContent = `
        .cta-section--layout-split.cta-section--media-empty .cta-section__container {
          grid-template-columns: 1fr 1fr !important;
        }

        .cta-section--layout-split.cta-section--media-left.cta-section--media-empty .cta-section__content {
          grid-column: 2 !important;
        }

        @media (max-width: 600px) {
          .cta-section--layout-split.cta-section--media-empty .cta-section__container {
            grid-template-columns: 1fr !important;
          }

          .cta-section--layout-split.cta-section--media-left.cta-section--media-empty .cta-section__content {
            grid-column: 1 !important;
          }
        }

        [data-cta-section-element-key^="layout:"] {
          outline: 2px dashed #007bff !important;
          outline-offset: 4px !important;
          cursor: grab !important;
        }

        .cta-section__badge,
        .cta-section__eyebrow,
        .cta-section__headline,
        .cta-section__description,
        .cta-section__button,
        .cta-section__media,
        .cta-section__image {
          outline: 1.5px dashed #007bff !important;
          outline-offset: 3px !important;
          cursor: pointer !important;
        }

        .cta-section__badge:hover,
        .cta-section__eyebrow:hover,
        .cta-section__headline:hover,
        .cta-section__description:hover,
        .cta-section__button:hover,
        .cta-section__media:hover,
        .cta-section__image:hover {
          outline-style: solid !important;
        }

        .cta-section__media--empty {
          display: flex !important;
          visibility: visible !important;
          min-height: 300px !important;
          border: 1.5px dashed #007bff !important;
          border-radius: 8px !important;
          outline: none !important;
          background: color-mix(in srgb, #007bff 4%, transparent) !important;
          box-sizing: border-box !important;
          cursor: pointer !important;
        }

        .cta-section__media--empty::before {
          content: '${text('Add image or video')}';
          color: #006fe6;
          font-size: 0.95rem;
          font-weight: 600;
        }

        [data-cta-section-editing="true"] {
          -webkit-user-select: text !important;
          user-select: text !important;
          cursor: text !important;
        }

        [data-cta-section-editing="true"]:focus {
          outline: 2px solid #007bff !important;
          outline-offset: 3px !important;
          background: color-mix(in srgb, #007bff 7%, transparent) !important;
        }

        [data-cta-section-element-key].cta-section-editor-dragging {
          opacity: 0.45 !important;
        }

        [data-cta-section-element-key].cta-section-editor-drop-target {
          outline-style: solid !important;
          outline-width: 2px !important;
          background: color-mix(in srgb, #007bff 8%, transparent) !important;
        }
      `;
      shadowRoot.appendChild(ctaSectionEditorStyle);
    }

    if (block.plugin === 'text-block' && isEditingEnabled) {
      const textBlockEditorStyle = document.createElement('style');
      textBlockEditorStyle.textContent = `
        .text-block-content {
          outline: 1.5px dashed #007bff !important;
          outline-offset: 3px !important;
          cursor: pointer !important;
        }

        .text-block-content:hover {
          outline-style: solid !important;
        }

        [data-text-block-editing="true"] {
          -webkit-user-select: text !important;
          user-select: text !important;
          cursor: text !important;
        }

        [data-text-block-editing="true"]:focus {
          outline: 2px solid #007bff !important;
          outline-offset: 3px !important;
          background: color-mix(in srgb, #007bff 7%, transparent) !important;
        }
      `;
      shadowRoot.appendChild(textBlockEditorStyle);
    }

    if (block.plugin === 'feature-grid' && isEditingEnabled) {
      const featureGridEditorStyle = document.createElement('style');
      featureGridEditorStyle.textContent = `
        .feature-grid__subtitle,
        .feature-grid__title,
        .feature-grid__description,
        .feature-grid__item,
        .feature-grid__icon-wrapper,
        .feature-grid__item-image-wrap,
        .feature-grid__item-title,
        .feature-grid__item-description,
        .feature-grid__item-link {
          outline: 1.5px dashed #007bff !important;
          outline-offset: 3px !important;
          cursor: pointer !important;
        }

        .feature-grid__subtitle:hover,
        .feature-grid__title:hover,
        .feature-grid__description:hover,
        .feature-grid__item:hover,
        .feature-grid__icon-wrapper:hover,
        .feature-grid__item-image-wrap:hover,
        .feature-grid__item-title:hover,
        .feature-grid__item-description:hover,
        .feature-grid__item-link:hover {
          outline-style: solid !important;
        }

        [data-feature-grid-item-element-key] {
          cursor: grab !important;
        }

        [contenteditable="true"] {
          cursor: text !important;
          user-select: text;
          white-space: pre-wrap;
        }

        [data-feature-grid-item-element-key].feature-grid-editor-dragging {
          opacity: 0.45 !important;
        }

        [data-feature-grid-item-element-key].feature-grid-editor-drop-target {
          outline: 3px solid #007bff !important;
          outline-offset: 4px !important;
          background: color-mix(in srgb, #007bff 8%, transparent) !important;
        }
      `;
      shadowRoot.appendChild(featureGridEditorStyle);
    }

    if (block.plugin === 'counter' && isEditingEnabled) {
      const counterEditorStyle = document.createElement('style');
      counterEditorStyle.textContent = `
        [data-counter-field="number"],
        [data-counter-field="description"] {
          outline: 1.5px dashed #007bff !important;
          outline-offset: 3px !important;
          cursor: pointer !important;
        }

        [data-counter-field="number"]:hover,
        [data-counter-field="description"]:hover {
          outline-style: solid !important;
        }

        [data-counter-editing="true"] {
          cursor: text !important;
          user-select: text !important;
          -webkit-user-select: text !important;
        }

        [data-counter-editing="true"]:focus {
          outline: 2px solid #007bff !important;
          outline-offset: 3px !important;
          background: color-mix(in srgb, #007bff 7%, transparent) !important;
        }
      `;
      shadowRoot.appendChild(counterEditorStyle);
    }

    if (block.plugin === 'card' && isEditingEnabled) {
      const cardEditorStyle = document.createElement('style');
      cardEditorStyle.textContent = `
        [data-card-element-key^="layout:"] {
          outline: 2px dashed #2563eb !important;
          outline-offset: 4px !important;
          cursor: grab !important;
        }

        [data-card-element-key] {
          cursor: grab !important;
        }

        [data-card-element-key].card-editor-dragging {
          opacity: 0.45 !important;
        }

        [data-card-element-key].card-editor-drop-target {
          outline: 3px solid #2563eb !important;
          outline-offset: 4px !important;
          background: color-mix(in srgb, #2563eb 8%, transparent) !important;
        }

        .card__image-area,
        .card__image-wrap,
        .card__image,
        .card__image-placeholder,
        .card__background,
        .card__icon,
        .card__image-meta,
        .card__title,
        .card__description,
        .card__button {
          outline: 1.5px dashed #2563eb !important;
          outline-offset: 2px !important;
        }

        .card__image-area:hover,
        .card__image-wrap:hover,
        .card__image:hover,
        .card__image-placeholder:hover,
        .card__background:hover,
        .card__icon:hover,
        .card__image-meta:hover,
        .card__title:hover,
        .card__description:hover,
        .card__button:hover {
          outline-style: solid !important;
        }

        .card__badge:hover {
          outline: 1.5px solid #2563eb !important;
          outline-offset: 3px !important;
        }

        [data-card-editing="true"] {
          cursor: text !important;
          outline: 2px solid #2563eb !important;
          outline-offset: 3px !important;
          user-select: text !important;
          -webkit-user-select: text !important;
        }

        [data-card-editing="true"]:focus {
          outline: 2px solid #2563eb !important;
        }
      `;
      shadowRoot.appendChild(cardEditorStyle);
    }

    // Add content directly without wrapper to avoid affecting layout
    // The block HTML already has its own structure
    const container = document.createElement('div');
    container.style.cssText = 'display: contents;';
    container.innerHTML = html;
    shadowRoot.appendChild(container);

    if (isEditingEnabled && block.plugin === 'data-table') {
      const comparisonEditorStyle = document.createElement('style');
      comparisonEditorStyle.textContent = `
        [data-comparison-edit] { cursor: text !important; }
        [data-comparison-edit]:hover,
        [data-comparison-edit]:focus-visible { outline: 1.5px dashed #2563eb !important; outline-offset: 3px !important; }
        [data-comparison-editing="true"] { outline: 2px solid #2563eb !important; outline-offset: 3px !important; cursor: text !important; user-select: text !important; -webkit-user-select: text !important; }
      `;
      shadowRoot.appendChild(comparisonEditorStyle);
    }

    let imageEditCleanup = () => {};
    const galleryCropIndex =
      block.plugin === 'gallery' &&
      galleryEditorTarget?.type === 'image' &&
      galleryEditorTarget.mode === 'crop'
        ? galleryEditorTarget.index
        : undefined;
    const shouldInstallImageEditor =
      block.plugin !== 'gallery' || galleryCropIndex !== undefined;
    if (isEditingEnabled && selected && shouldInstallImageEditor && (onBlockUpdate || onNavbarDataChange || onFooterDataChange) &&
        ['card', 'image-block', 'gallery', 'hero', 'cta-section', 'feature-grid', 'content-grid', 'nav-bar', 'footer'].includes(block.plugin)) {
      const imageEditorStyle = document.createElement('style');
      imageEditorStyle.textContent = CANVAS_IMAGE_EDITOR_CSS;
      shadowRoot.appendChild(imageEditorStyle);
      imageEditCleanup = installCanvasImageEditing(
        container, block.plugin,
        () => latestBlockContentRef.current.blockData || {},
        (data) => {
          const callbacks = latestBlockContentRef.current;
          if (block.plugin === 'nav-bar' && callbacks.onNavbarDataChange) callbacks.onNavbarDataChange(data);
          else if (block.plugin === 'footer' && callbacks.onFooterDataChange) callbacks.onFooterDataChange(data);
          else callbacks.onBlockUpdate?.(block.id, data);
        },
        (index, kind = 'image') => {
          const callbacks = latestBlockContentRef.current;
          if (block.plugin === 'nav-bar') callbacks.onNavbarElementSelect?.({ type: 'logo' });
          if (block.plugin === 'footer') callbacks.onFooterElementSelect?.({ type: 'logo' });
          if (block.plugin === 'card') callbacks.onCardElementSelect?.(block.id, { type: kind });
          if (block.plugin === 'hero') callbacks.onHeroElementSelect?.(block.id, { type: 'image' });
          if (block.plugin === 'cta-section') callbacks.onCtaSectionElementSelect?.(block.id, { type: 'image' });
          if (block.plugin === 'feature-grid' && index !== undefined)
            callbacks.onFeatureGridElementSelect?.(block.id, { type: 'feature', index, element: kind });
        },
        galleryCropIndex,
        text
      );
    }

    const galleryInteractionCleanup: Array<() => void> = [];
    if (
      isEditingEnabled &&
      block.plugin === 'gallery' &&
      latestBlockContentRef.current.onBlockUpdate &&
      latestBlockContentRef.current.onGalleryElementSelect
    ) {
      const galleryEditorStyle = document.createElement('style');
      galleryEditorStyle.textContent = `
        [data-gallery-image-index] { cursor: grab; }
        [data-gallery-image-index].gallery-editor-selected {
          outline: 2px solid #2563eb !important;
          outline-offset: 3px !important;
        }
        [data-gallery-image-index].gallery-editor-dragging { opacity: 0.45; }
        [data-gallery-image-index].gallery-editor-drop-target {
          outline: 3px solid #2563eb !important;
          outline-offset: 3px !important;
        }
        [data-gallery-image-index]:has(.canvas-image-editor) { cursor: default; }
      `;
      shadowRoot.appendChild(galleryEditorStyle);
      const items = Array.from(
        container.querySelectorAll<HTMLElement>('[data-gallery-image-index]')
      );
      const clearDragClasses = () => items.forEach((item) =>
        item.classList.remove('gallery-editor-dragging', 'gallery-editor-drop-target')
      );
      items.forEach((item) => {
        const index = Number(item.dataset.galleryImageIndex);
        if (!Number.isInteger(index)) return;
        const isCropTarget = selected && galleryCropIndex === index;
        item.draggable = !isCropTarget && items.length > 1;
        item.querySelectorAll<HTMLImageElement>('img').forEach((image) => {
          image.draggable = false;
        });
        if (
          selected &&
          galleryEditorTarget?.type === 'image' &&
          galleryEditorTarget.index === index
        ) {
          item.classList.add('gallery-editor-selected');
        }
        const handleDragStart = (event: DragEvent) => {
          if (isCropTarget) {
            event.preventDefault();
            return;
          }
          event.stopPropagation();
          event.dataTransfer?.setData('text/plain', String(index));
          if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
          item.classList.add('gallery-editor-dragging');
        };
        const handleDragOver = (event: DragEvent) => {
          event.preventDefault();
          event.stopPropagation();
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
        };
        const handleDragEnter = (event: DragEvent) => {
          event.stopPropagation();
          item.classList.add('gallery-editor-drop-target');
        };
        const handleDragLeave = (event: DragEvent) => {
          event.stopPropagation();
          item.classList.remove('gallery-editor-drop-target');
        };
        const handleDrop = (event: DragEvent) => {
          event.preventDefault();
          event.stopPropagation();
          const fromValue = event.dataTransfer?.getData('text/plain') ?? '';
          const fromIndex = fromValue === '' ? Number.NaN : Number(fromValue);
          const data = latestBlockContentRef.current.blockData || {};
          if (Number.isInteger(fromIndex) && Array.isArray(data.images)) {
            if (selected) {
              latestBlockContentRef.current.onGalleryElementSelect?.(
                block.id,
                { type: 'image', index, mode: 'selected' }
              );
            }
            latestBlockContentRef.current.onBlockUpdate?.(block.id, {
              ...data,
              images: moveGalleryImage(data.images, fromIndex, index),
            });
          }
          clearDragClasses();
        };
        const handleDragEnd = (event: DragEvent) => {
          event.stopPropagation();
          clearDragClasses();
        };
        item.addEventListener('dragstart', handleDragStart);
        item.addEventListener('dragover', handleDragOver);
        item.addEventListener('dragenter', handleDragEnter);
        item.addEventListener('dragleave', handleDragLeave);
        item.addEventListener('drop', handleDrop);
        item.addEventListener('dragend', handleDragEnd);
        galleryInteractionCleanup.push(() => {
          item.draggable = false;
          item.removeEventListener('dragstart', handleDragStart);
          item.removeEventListener('dragover', handleDragOver);
          item.removeEventListener('dragenter', handleDragEnter);
          item.removeEventListener('dragleave', handleDragLeave);
          item.removeEventListener('drop', handleDrop);
          item.removeEventListener('dragend', handleDragEnd);
        });
      });
      const handleGalleryClick = (event: MouseEvent) => {
        const target = event.target as HTMLElement | null;
        const item = target?.closest<HTMLElement>('[data-gallery-image-index]');
        if (!item) return;
        const index = Number(item.dataset.galleryImageIndex);
        if (!Number.isInteger(index)) return;
        event.preventDefault();
        event.stopPropagation();
        const selectedImageIndex =
          galleryEditorTarget?.type === 'image'
            ? galleryEditorTarget.index
            : null;
        const nextMode = galleryImageModeAfterClick(
          selected,
          selectedImageIndex,
          index
        );
        latestBlockContentRef.current.onGalleryElementSelect?.(
          block.id,
          { type: 'image', index, mode: nextMode }
        );
      };
      container.addEventListener('click', handleGalleryClick, true);
      galleryInteractionCleanup.push(() =>
        container.removeEventListener('click', handleGalleryClick, true)
      );
    }

    const navbarDragCleanup: Array<() => void> = [];
    if (
      isEditingEnabled &&
      block.plugin === 'nav-bar' &&
      latestBlockContentRef.current.onNavbarDataChange
    ) {
      const draggableElements = Array.from(
        container.querySelectorAll<HTMLElement>('[data-navbar-element-key]')
      );
      draggableElements.forEach((element) => {
        const key = element.dataset.navbarElementKey;
        if (!key) return;

        element.draggable = true;

        const handleDragStart = (event: DragEvent) => {
          event.stopPropagation();
          event.dataTransfer?.setData('text/plain', key);
          if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
          element.classList.add('nav-bar-editor-dragging');
        };
        const handleDragOver = (event: DragEvent) => {
          event.preventDefault();
          event.stopPropagation();
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
        };
        const handleDragEnter = (event: DragEvent) => {
          event.stopPropagation();
          element.classList.add('nav-bar-editor-drop-target');
        };
        const handleDragLeave = (event: DragEvent) => {
          event.stopPropagation();
          element.classList.remove('nav-bar-editor-drop-target');
        };
        const handleDrop = (event: DragEvent) => {
          event.preventDefault();
          event.stopPropagation();
          const fromKey = event.dataTransfer?.getData('text/plain');
          if (fromKey && fromKey !== key) {
            latestBlockContentRef.current.onNavbarDataChange?.(
              moveNavbarElementInData(
                latestBlockContentRef.current.blockData || {},
                fromKey,
                key
              )
            );
          }
          draggableElements.forEach((item) =>
            item.classList.remove(
              'nav-bar-editor-dragging',
              'nav-bar-editor-drop-target'
            )
          );
        };
        const handleDragEnd = (event: DragEvent) => {
          event.stopPropagation();
          draggableElements.forEach((item) =>
            item.classList.remove(
              'nav-bar-editor-dragging',
              'nav-bar-editor-drop-target'
            )
          );
        };

        element.addEventListener('dragstart', handleDragStart);
        element.addEventListener('dragover', handleDragOver);
        element.addEventListener('dragenter', handleDragEnter);
        element.addEventListener('dragleave', handleDragLeave);
        element.addEventListener('drop', handleDrop);
        element.addEventListener('dragend', handleDragEnd);
        navbarDragCleanup.push(() => {
          element.draggable = false;
          element.removeEventListener('dragstart', handleDragStart);
          element.removeEventListener('dragover', handleDragOver);
          element.removeEventListener('dragenter', handleDragEnter);
          element.removeEventListener('dragleave', handleDragLeave);
          element.removeEventListener('drop', handleDrop);
          element.removeEventListener('dragend', handleDragEnd);
        });
      });
    }

    const footerDragCleanup: Array<() => void> = [];
    if (
      isEditingEnabled &&
      block.plugin === 'footer' &&
      latestBlockContentRef.current.onFooterDataChange
    ) {
      const draggableElements = Array.from(
        container.querySelectorAll<HTMLElement>('[data-footer-element-key]')
      );
      const clearFooterDragState = () => {
        draggableElements.forEach((item) =>
          item.classList.remove(
            'footer-editor-dragging',
            'footer-editor-drop-target'
          )
        );
      };

      draggableElements.forEach((element) => {
        const key = element.dataset.footerElementKey;
        if (!key) return;
        element.draggable = true;

        const handleDragStart = (event: DragEvent) => {
          event.stopPropagation();
          event.dataTransfer?.setData('application/x-footer-element', key);
          if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
          element.classList.add('footer-editor-dragging');
        };
        const handleDragOver = (event: DragEvent) => {
          event.preventDefault();
          event.stopPropagation();
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
        };
        const handleDragEnter = (event: DragEvent) => {
          event.stopPropagation();
          element.classList.add('footer-editor-drop-target');
        };
        const handleDragLeave = (event: DragEvent) => {
          event.stopPropagation();
          element.classList.remove('footer-editor-drop-target');
        };
        const handleDrop = (event: DragEvent) => {
          event.preventDefault();
          event.stopPropagation();
          const fromKey = event.dataTransfer?.getData(
            'application/x-footer-element'
          );
          if (fromKey && fromKey !== key) {
            latestBlockContentRef.current.onFooterDataChange?.(
              moveFooterElementInData(
                latestBlockContentRef.current.blockData || {},
                fromKey,
                key
              )
            );
          }
          clearFooterDragState();
        };
        const handleDragEnd = (event: DragEvent) => {
          event.stopPropagation();
          clearFooterDragState();
        };

        element.addEventListener('dragstart', handleDragStart);
        element.addEventListener('dragover', handleDragOver);
        element.addEventListener('dragenter', handleDragEnter);
        element.addEventListener('dragleave', handleDragLeave);
        element.addEventListener('drop', handleDrop);
        element.addEventListener('dragend', handleDragEnd);
        footerDragCleanup.push(() => {
          element.draggable = false;
          element.removeEventListener('dragstart', handleDragStart);
          element.removeEventListener('dragover', handleDragOver);
          element.removeEventListener('dragenter', handleDragEnter);
          element.removeEventListener('dragleave', handleDragLeave);
          element.removeEventListener('drop', handleDrop);
          element.removeEventListener('dragend', handleDragEnd);
        });
      });
    }

    const heroDragCleanup: Array<() => void> = [];
    if (
      isEditingEnabled &&
      block.plugin === 'hero' &&
      latestBlockContentRef.current.onBlockUpdate
    ) {
      const draggableElements = Array.from(
        container.querySelectorAll<HTMLElement>('[data-hero-element-key]')
      );
      draggableElements.forEach((element) => {
        const key = element.dataset.heroElementKey;
        if (!key) return;
        if (key === 'image' && selected) return;

        element.draggable = true;

        const handleDragStart = (event: DragEvent) => {
          event.stopPropagation();
          event.dataTransfer?.setData('text/plain', key);
          if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
          element.classList.add('hero-editor-dragging');
        };
        const handleDragOver = (event: DragEvent) => {
          event.preventDefault();
          event.stopPropagation();
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
        };
        const handleDragEnter = (event: DragEvent) => {
          event.stopPropagation();
          element.classList.add('hero-editor-drop-target');
        };
        const handleDragLeave = (event: DragEvent) => {
          event.stopPropagation();
          element.classList.remove('hero-editor-drop-target');
        };
        const handleDrop = (event: DragEvent) => {
          event.preventDefault();
          event.stopPropagation();
          const fromKey = event.dataTransfer?.getData('text/plain');
          if (fromKey && fromKey !== key) {
            latestBlockContentRef.current.onBlockUpdate?.(
              block.id,
              moveHeroElementInData(
                latestBlockContentRef.current.blockData || {},
                fromKey,
                key
              )
            );
          }
          draggableElements.forEach((item) =>
            item.classList.remove(
              'hero-editor-dragging',
              'hero-editor-drop-target'
            )
          );
        };
        const handleDragEnd = (event: DragEvent) => {
          event.stopPropagation();
          draggableElements.forEach((item) =>
            item.classList.remove(
              'hero-editor-dragging',
              'hero-editor-drop-target'
            )
          );
        };

        element.addEventListener('dragstart', handleDragStart);
        element.addEventListener('dragover', handleDragOver);
        element.addEventListener('dragenter', handleDragEnter);
        element.addEventListener('dragleave', handleDragLeave);
        element.addEventListener('drop', handleDrop);
        element.addEventListener('dragend', handleDragEnd);
        heroDragCleanup.push(() => {
          element.draggable = false;
          element.removeEventListener('dragstart', handleDragStart);
          element.removeEventListener('dragover', handleDragOver);
          element.removeEventListener('dragenter', handleDragEnter);
          element.removeEventListener('dragleave', handleDragLeave);
          element.removeEventListener('drop', handleDrop);
          element.removeEventListener('dragend', handleDragEnd);
        });
      });
    }

    const ctaSectionDragCleanup: Array<() => void> = [];
    if (
      isEditingEnabled &&
      block.plugin === 'cta-section' &&
      latestBlockContentRef.current.onBlockUpdate
    ) {
      const draggableElements = Array.from(
        container.querySelectorAll<HTMLElement>(
          '[data-cta-section-element-key]'
        )
      );
      draggableElements.forEach((element) => {
        const key = element.dataset.ctaSectionElementKey;
        if (!key) return;
        if (key === 'image' && selected) return;

        element.draggable = true;

        const handleDragStart = (event: DragEvent) => {
          event.stopPropagation();
          event.dataTransfer?.setData('text/plain', key);
          if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
          element.classList.add('cta-section-editor-dragging');
        };
        const handleDragOver = (event: DragEvent) => {
          event.preventDefault();
          event.stopPropagation();
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
        };
        const handleDragEnter = (event: DragEvent) => {
          event.stopPropagation();
          element.classList.add('cta-section-editor-drop-target');
        };
        const handleDragLeave = (event: DragEvent) => {
          event.stopPropagation();
          element.classList.remove('cta-section-editor-drop-target');
        };
        const handleDrop = (event: DragEvent) => {
          event.preventDefault();
          event.stopPropagation();
          const fromKey = event.dataTransfer?.getData('text/plain');
          if (fromKey && fromKey !== key) {
            latestBlockContentRef.current.onBlockUpdate?.(
              block.id,
              moveCtaSectionElementInData(
                latestBlockContentRef.current.blockData || {},
                fromKey,
                key
              )
            );
          }
          draggableElements.forEach((item) =>
            item.classList.remove(
              'cta-section-editor-dragging',
              'cta-section-editor-drop-target'
            )
          );
        };
        const handleDragEnd = (event: DragEvent) => {
          event.stopPropagation();
          draggableElements.forEach((item) =>
            item.classList.remove(
              'cta-section-editor-dragging',
              'cta-section-editor-drop-target'
            )
          );
        };

        element.addEventListener('dragstart', handleDragStart);
        element.addEventListener('dragover', handleDragOver);
        element.addEventListener('dragenter', handleDragEnter);
        element.addEventListener('dragleave', handleDragLeave);
        element.addEventListener('drop', handleDrop);
        element.addEventListener('dragend', handleDragEnd);
        ctaSectionDragCleanup.push(() => {
          element.draggable = false;
          element.removeEventListener('dragstart', handleDragStart);
          element.removeEventListener('dragover', handleDragOver);
          element.removeEventListener('dragenter', handleDragEnter);
          element.removeEventListener('dragleave', handleDragLeave);
          element.removeEventListener('drop', handleDrop);
          element.removeEventListener('dragend', handleDragEnd);
        });
      });
    }

    const cardDragCleanup: Array<() => void> = [];
    if (
      isEditingEnabled &&
      block.plugin === 'card' &&
      latestBlockContentRef.current.onBlockUpdate
    ) {
      const draggableElements = Array.from(
        container.querySelectorAll<HTMLElement>('[data-card-element-key]')
      );
      const clearCardDragState = () => {
        draggableElements.forEach((item) =>
          item.classList.remove(
            'card-editor-dragging',
            'card-editor-drop-target'
          )
        );
      };

      draggableElements.forEach((element) => {
        const key = element.dataset.cardElementKey;
        if (!key) return;

        if (key === 'image' && selected) return;

        element.draggable = true;
        const handleDragStart = (event: DragEvent) => {
          event.stopPropagation();
          event.dataTransfer?.setData('text/plain', key);
          if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
          element.classList.add('card-editor-dragging');
        };
        const handleDragOver = (event: DragEvent) => {
          event.preventDefault();
          event.stopPropagation();
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
        };
        const handleDragEnter = (event: DragEvent) => {
          event.stopPropagation();
          element.classList.add('card-editor-drop-target');
        };
        const handleDragLeave = (event: DragEvent) => {
          event.stopPropagation();
          element.classList.remove('card-editor-drop-target');
        };
        const handleDrop = (event: DragEvent) => {
          event.preventDefault();
          event.stopPropagation();
          const fromKey = event.dataTransfer?.getData('text/plain');
          if (fromKey && fromKey !== key) {
            latestBlockContentRef.current.onBlockUpdate?.(
              block.id,
              moveCardElementInData(
                latestBlockContentRef.current.blockData || {},
                fromKey,
                key
              )
            );
          }
          clearCardDragState();
        };
        const handleDragEnd = (event: DragEvent) => {
          event.stopPropagation();
          clearCardDragState();
        };

        element.addEventListener('dragstart', handleDragStart);
        element.addEventListener('dragover', handleDragOver);
        element.addEventListener('dragenter', handleDragEnter);
        element.addEventListener('dragleave', handleDragLeave);
        element.addEventListener('drop', handleDrop);
        element.addEventListener('dragend', handleDragEnd);
        cardDragCleanup.push(() => {
          element.draggable = false;
          element.removeEventListener('dragstart', handleDragStart);
          element.removeEventListener('dragover', handleDragOver);
          element.removeEventListener('dragenter', handleDragEnter);
          element.removeEventListener('dragleave', handleDragLeave);
          element.removeEventListener('drop', handleDrop);
          element.removeEventListener('dragend', handleDragEnd);
        });
      });
    }

    const featureGridCardDragCleanup: Array<() => void> = [];
    if (
      isEditingEnabled &&
      block.plugin === 'feature-grid' &&
      latestBlockContentRef.current.onBlockUpdate
    ) {
      const draggableElements = Array.from(
        container.querySelectorAll<HTMLElement>(
          '[data-feature-grid-item-element-key]'
        )
      );
      const clearFeatureGridDragState = () => {
        draggableElements.forEach((item) =>
          item.classList.remove(
            'feature-grid-editor-dragging',
            'feature-grid-editor-drop-target'
          )
        );
      };

      draggableElements.forEach((element) => {
        const key = element.dataset.featureGridItemElementKey;
        const card = element.closest<HTMLElement>('.feature-grid__item');
        const featureIndex = Number(card?.dataset.index);
        if (!key || !Number.isInteger(featureIndex)) return;
        if (key === 'image' && selected) return;

        element.draggable = true;
        const handleDragStart = (event: DragEvent) => {
          event.stopPropagation();
          if (element.isContentEditable || element.querySelector('[contenteditable="true"]')) {
            event.preventDefault();
            return;
          }
          event.dataTransfer?.setData(
            'application/x-feature-grid-card-element',
            JSON.stringify({ featureIndex, key })
          );
          if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
          element.classList.add('feature-grid-editor-dragging');
        };
        const handleDragOver = (event: DragEvent) => {
          event.preventDefault();
          event.stopPropagation();
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
        };
        const handleDragEnter = (event: DragEvent) => {
          event.stopPropagation();
          element.classList.add('feature-grid-editor-drop-target');
        };
        const handleDragLeave = (event: DragEvent) => {
          event.stopPropagation();
          element.classList.remove('feature-grid-editor-drop-target');
        };
        const handleDrop = (event: DragEvent) => {
          event.preventDefault();
          event.stopPropagation();
          const payload = event.dataTransfer?.getData(
            'application/x-feature-grid-card-element'
          );
          if (payload) {
            try {
              const dragged = JSON.parse(payload) as {
                featureIndex: number;
                key: string;
              };
              if (
                dragged.featureIndex === featureIndex &&
                dragged.key !== key
              ) {
                latestBlockContentRef.current.onBlockUpdate?.(
                  block.id,
                  moveFeatureGridCardElementInData(
                    latestBlockContentRef.current.blockData || {},
                    featureIndex,
                    dragged.key,
                    key
                  )
                );
              }
            } catch {
              // Ignore drag data from outside this Feature Grid card.
            }
          }
          clearFeatureGridDragState();
        };
        const handleDragEnd = (event: DragEvent) => {
          event.stopPropagation();
          clearFeatureGridDragState();
        };

        element.addEventListener('dragstart', handleDragStart);
        element.addEventListener('dragover', handleDragOver);
        element.addEventListener('dragenter', handleDragEnter);
        element.addEventListener('dragleave', handleDragLeave);
        element.addEventListener('drop', handleDrop);
        element.addEventListener('dragend', handleDragEnd);
        featureGridCardDragCleanup.push(() => {
          element.draggable = false;
          element.removeEventListener('dragstart', handleDragStart);
          element.removeEventListener('dragover', handleDragOver);
          element.removeEventListener('dragenter', handleDragEnter);
          element.removeEventListener('dragleave', handleDragLeave);
          element.removeEventListener('drop', handleDrop);
          element.removeEventListener('dragend', handleDragEnd);
        });
      });
    }

    const footerInlineEditCleanup: Array<() => void> = [];
    if (
      isEditingEnabled &&
      block.plugin === 'footer' &&
      latestBlockContentRef.current.onFooterDataChange
    ) {
      const editableElements = Array.from(
        container.querySelectorAll<HTMLElement>('[data-footer-edit-field]')
      );

      editableElements.forEach((element) => {
        element.contentEditable = 'false';
        element.spellcheck = true;
        element.dataset.footerEditableText = element.textContent || '';

        const commitText = () => {
          const nextValue = (element.textContent || '').trim();
          const data = latestBlockContentRef.current.blockData || {};
          const field = element.dataset.footerEditField;
          let nextData = data;

          if (field === 'brand-name') {
            nextData = { ...data, logo_text: nextValue };
          } else if (field === 'description') {
            nextData = { ...data, tagline: nextValue };
          } else if (field === 'copyright') {
            nextData = { ...data, copyright_text: nextValue };
          } else if (field === 'legal-link-label') {
            const legalLinkIndex = Number(element.dataset.footerLegalLinkIndex);
            const legalLinks = Array.isArray(data.legal_links)
              ? [...data.legal_links]
              : [];
            if (!Number.isFinite(legalLinkIndex) || !legalLinks[legalLinkIndex])
              return;
            legalLinks[legalLinkIndex] = {
              ...legalLinks[legalLinkIndex],
              label: nextValue,
            };
            nextData = { ...data, legal_links: legalLinks };
          } else {
            const columnIndex = Number(element.dataset.footerColumnIndex);
            const columns = Array.isArray(data.link_columns)
              ? [...data.link_columns]
              : [];
            if (!Number.isFinite(columnIndex) || !columns[columnIndex]) return;
            if (field === 'column-title') {
              columns[columnIndex] = {
                ...columns[columnIndex],
                title: nextValue,
              };
            } else if (field === 'link-label') {
              const linkIndex = Number(element.dataset.footerLinkIndex);
              const links = Array.isArray(columns[columnIndex].links)
                ? [...columns[columnIndex].links]
                : [];
              if (!Number.isFinite(linkIndex) || !links[linkIndex]) return;
              links[linkIndex] = { ...links[linkIndex], label: nextValue };
              columns[columnIndex] = { ...columns[columnIndex], links };
            }
            nextData = { ...data, link_columns: columns };
          }

          element.dataset.footerEditableText = nextValue;
          latestBlockContentRef.current.onFooterDataChange?.(nextData);
        };

        const finishEditing = (commit: boolean) => {
          if (commit) commitText();
          element.contentEditable = 'false';
          delete element.dataset.footerEditing;
        };
        const handleDoubleClick = (event: MouseEvent) => {
          event.preventDefault();
          event.stopPropagation();
          element.contentEditable = 'true';
          element.dataset.footerEditing = 'true';
          element.dataset.footerEditableText = element.textContent || '';
          element.focus();
          requestAnimationFrame(() => {
            const selection = window.getSelection();
            if (!selection) return;
            const range = document.createRange();
            range.selectNodeContents(element);
            range.collapse(false);
            selection.removeAllRanges();
            selection.addRange(range);
          });
        };
        const handleKeyDown = (event: KeyboardEvent) => {
          event.stopPropagation();
          if (event.key === 'Enter') {
            event.preventDefault();
            finishEditing(true);
          } else if (event.key === 'Escape') {
            event.preventDefault();
            element.textContent = element.dataset.footerEditableText || '';
            finishEditing(false);
          }
        };
        const handlePaste = (event: ClipboardEvent) => {
          if (element.dataset.footerEditing !== 'true') return;
          event.preventDefault();
          document.execCommand(
            'insertText',
            false,
            event.clipboardData?.getData('text/plain') || ''
          );
        };
        const handleBlur = () => {
          if (element.dataset.footerEditing === 'true') finishEditing(true);
        };

        element.addEventListener('dblclick', handleDoubleClick);
        element.addEventListener('keydown', handleKeyDown, true);
        element.addEventListener('paste', handlePaste);
        element.addEventListener('blur', handleBlur);
        footerInlineEditCleanup.push(() => {
          element.contentEditable = 'false';
          delete element.dataset.footerEditing;
          element.removeEventListener('dblclick', handleDoubleClick);
          element.removeEventListener('keydown', handleKeyDown, true);
          element.removeEventListener('paste', handlePaste);
          element.removeEventListener('blur', handleBlur);
        });
      });
    }

    const heroInlineEditCleanup: Array<() => void> = [];
    if (
      isEditingEnabled &&
      block.plugin === 'hero' &&
      latestBlockContentRef.current.onBlockUpdate
    ) {
      const editableElements = Array.from(
        container.querySelectorAll<HTMLElement>('[data-hero-element-key]')
      ).filter((element) =>
        Boolean(getHeroEditableTextField(element.dataset.heroElementKey || ''))
      );

      editableElements.forEach((element) => {
        const key = element.dataset.heroElementKey || '';
        const fieldName = getHeroEditableTextField(key);
        const target = getHeroTargetForElementKey(key);
        if (!fieldName || !target) return;

        element.contentEditable = 'false';
        element.spellcheck = true;
        element.dataset.heroEditableText = element.textContent || '';

        const selectElement = () => {
          latestBlockContentRef.current.onHeroElementSelect?.(block.id, target);
        };

        const commitText = () => {
          const nextValue = (element.textContent || '').trim();
          const previousValue =
            typeof latestBlockContentRef.current.blockData?.[fieldName] ===
            'string'
              ? latestBlockContentRef.current.blockData[fieldName]
              : element.dataset.heroEditableText || '';

          element.dataset.heroEditableText = nextValue;

          if (nextValue !== previousValue) {
            latestBlockContentRef.current.onBlockUpdate?.(block.id, {
              ...(latestBlockContentRef.current.blockData || {}),
              [fieldName]: nextValue,
            });
          }
        };

        const beginEditing = () => {
          element.contentEditable = 'true';
          element.dataset.heroEditing = 'true';
          element.dataset.heroEditableText = element.textContent || '';
          element.draggable = false;
          selectElement();
          element.focus();
          requestAnimationFrame(() => {
            const selection = window.getSelection();
            if (!selection) return;
            const range = document.createRange();
            range.selectNodeContents(element);
            range.collapse(false);
            selection.removeAllRanges();
            selection.addRange(range);
          });
        };

        const finishEditing = (shouldCommit: boolean) => {
          if (shouldCommit) {
            commitText();
          }
          element.contentEditable = 'false';
          delete element.dataset.heroEditing;
          element.draggable = true;
        };

        const handleDoubleClick = (event: MouseEvent) => {
          event.preventDefault();
          event.stopPropagation();
          beginEditing();
        };

        const handleKeyDown = (event: KeyboardEvent) => {
          event.stopPropagation();

          if (event.key === 'Enter') {
            event.preventDefault();
            finishEditing(true);
            return;
          }

          if (event.key === 'Escape') {
            event.preventDefault();
            element.textContent = element.dataset.heroEditableText || '';
            finishEditing(false);
          }
        };

        const stopKeyboardPropagation = (event: KeyboardEvent) => {
          event.stopPropagation();
        };

        const handlePaste = (event: ClipboardEvent) => {
          if (element.dataset.heroEditing !== 'true') return;
          event.preventDefault();
          event.stopPropagation();
          const text = event.clipboardData?.getData('text/plain') || '';
          document.execCommand('insertText', false, text);
        };

        const handleBlur = () => {
          if (element.dataset.heroEditing === 'true') {
            finishEditing(true);
          }
        };

        element.addEventListener('dblclick', handleDoubleClick);
        element.addEventListener('keydown', handleKeyDown, true);
        element.addEventListener('keypress', stopKeyboardPropagation, true);
        element.addEventListener('keyup', stopKeyboardPropagation, true);
        element.addEventListener('paste', handlePaste);
        element.addEventListener('blur', handleBlur);

        heroInlineEditCleanup.push(() => {
          element.contentEditable = 'false';
          delete element.dataset.heroEditing;
          element.removeEventListener('dblclick', handleDoubleClick);
          element.removeEventListener('keydown', handleKeyDown, true);
          element.removeEventListener(
            'keypress',
            stopKeyboardPropagation,
            true
          );
          element.removeEventListener('keyup', stopKeyboardPropagation, true);
          element.removeEventListener('paste', handlePaste);
          element.removeEventListener('blur', handleBlur);
        });
      });
    }

    const ctaSectionInlineEditCleanup: Array<() => void> = [];
    if (
      isEditingEnabled &&
      block.plugin === 'cta-section' &&
      latestBlockContentRef.current.onBlockUpdate
    ) {
      const editableElements = Array.from(
        container.querySelectorAll<HTMLElement>(
          '[data-cta-section-element-key]'
        )
      ).filter((element) =>
        Boolean(
          getCtaSectionEditableTextField(
            element.dataset.ctaSectionElementKey || ''
          )
        )
      );

      editableElements.forEach((element) => {
        const key = element.dataset.ctaSectionElementKey || '';
        const fieldName = getCtaSectionEditableTextField(key);
        const target = getCtaSectionTargetForElementKey(key);
        const textElement = key.startsWith('button:')
          ? element.querySelector<HTMLElement>('.cta-section__button-text')
          : key === 'video'
            ? element.querySelector<HTMLElement>('.cta-section__video-caption')
            : element;
        if (!fieldName || !target || !textElement) return;

        textElement.contentEditable = 'false';
        textElement.spellcheck = true;
        textElement.dataset.ctaSectionEditableText =
          textElement.textContent || '';

        const selectElement = () => {
          latestBlockContentRef.current.onCtaSectionElementSelect?.(
            block.id,
            target
          );
        };

        const readPreviousValue = () => {
          const blockData = latestBlockContentRef.current.blockData || {};
          if (key.startsWith('button:')) {
            const index = Number(key.replace('button:', ''));
            const buttons = Array.isArray(blockData.buttons)
              ? blockData.buttons
              : [];
            return typeof buttons[index]?.text === 'string'
              ? buttons[index].text
              : textElement.dataset.ctaSectionEditableText || '';
          }
          return typeof blockData[fieldName] === 'string'
            ? blockData[fieldName]
            : textElement.dataset.ctaSectionEditableText || '';
        };

        const buildNextData = (nextValue: string) => {
          const blockData = latestBlockContentRef.current.blockData || {};
          if (key.startsWith('button:')) {
            const index = Number(key.replace('button:', ''));
            const buttons = Array.isArray(blockData.buttons)
              ? [...blockData.buttons]
              : [];
            if (!Number.isFinite(index) || !buttons[index]) return blockData;
            buttons[index] = { ...buttons[index], text: nextValue };
            return { ...blockData, buttons };
          }
          return { ...blockData, [fieldName]: nextValue };
        };

        const commitText = () => {
          const nextValue = (textElement.textContent || '').trim();
          const previousValue = readPreviousValue();

          textElement.dataset.ctaSectionEditableText = nextValue;

          if (nextValue !== previousValue) {
            latestBlockContentRef.current.onBlockUpdate?.(
              block.id,
              buildNextData(nextValue)
            );
          }
        };

        const beginEditing = () => {
          textElement.contentEditable = 'true';
          textElement.dataset.ctaSectionEditing = 'true';
          textElement.dataset.ctaSectionEditableText =
            textElement.textContent || '';
          element.draggable = false;
          selectElement();
          textElement.focus();
          requestAnimationFrame(() => {
            const selection = window.getSelection();
            if (!selection) return;
            const range = document.createRange();
            range.selectNodeContents(textElement);
            range.collapse(false);
            selection.removeAllRanges();
            selection.addRange(range);
          });
        };

        const finishEditing = (shouldCommit: boolean) => {
          if (shouldCommit) {
            commitText();
          }
          textElement.contentEditable = 'false';
          delete textElement.dataset.ctaSectionEditing;
          element.draggable = true;
        };

        const handleDoubleClick = (event: MouseEvent) => {
          event.preventDefault();
          event.stopPropagation();
          beginEditing();
        };

        const handleKeyDown = (event: KeyboardEvent) => {
          event.stopPropagation();

          if (event.key === 'Enter') {
            event.preventDefault();
            finishEditing(true);
            return;
          }

          if (event.key === 'Escape') {
            event.preventDefault();
            textElement.textContent =
              textElement.dataset.ctaSectionEditableText || '';
            finishEditing(false);
          }
        };

        const stopKeyboardPropagation = (event: KeyboardEvent) => {
          event.stopPropagation();
        };

        const handlePaste = (event: ClipboardEvent) => {
          if (textElement.dataset.ctaSectionEditing !== 'true') return;
          event.preventDefault();
          event.stopPropagation();
          const text = event.clipboardData?.getData('text/plain') || '';
          document.execCommand('insertText', false, text);
        };

        const handleBlur = () => {
          if (textElement.dataset.ctaSectionEditing === 'true') {
            finishEditing(true);
          }
        };

        textElement.addEventListener('dblclick', handleDoubleClick);
        textElement.addEventListener('keydown', handleKeyDown, true);
        textElement.addEventListener('keypress', stopKeyboardPropagation, true);
        textElement.addEventListener('keyup', stopKeyboardPropagation, true);
        textElement.addEventListener('paste', handlePaste);
        textElement.addEventListener('blur', handleBlur);

        ctaSectionInlineEditCleanup.push(() => {
          textElement.contentEditable = 'false';
          delete textElement.dataset.ctaSectionEditing;
          textElement.removeEventListener('dblclick', handleDoubleClick);
          textElement.removeEventListener('keydown', handleKeyDown, true);
          textElement.removeEventListener(
            'keypress',
            stopKeyboardPropagation,
            true
          );
          textElement.removeEventListener(
            'keyup',
            stopKeyboardPropagation,
            true
          );
          textElement.removeEventListener('paste', handlePaste);
          textElement.removeEventListener('blur', handleBlur);
        });
      });
    }

    const cardInlineEditCleanup: Array<() => void> = [];
    if (
      isEditingEnabled &&
      block.plugin === 'card' &&
      latestBlockContentRef.current.onBlockUpdate
    ) {
      const editableElements = Array.from(
        container.querySelectorAll<HTMLElement>(
          '[data-card-element-key="heading"], [data-card-element-key^="text:"], [data-card-element-key^="badge:"], [data-card-element-key^="button:"]'
        )
      );

      editableElements.forEach((element) => {
        const key = element.dataset.cardElementKey || '';
        const textElement = key.startsWith('button:')
          ? element.querySelector<HTMLElement>('.card__button-text')
          : key.startsWith('badge:')
            ? element.querySelector<HTMLElement>('.card__badge-text')
            : element;
        if (!textElement) return;

        textElement.contentEditable = 'false';
        textElement.spellcheck = true;
        textElement.dataset.cardEditableText = textElement.textContent || '';

        const selectElement = () => {
          if (key === 'heading') {
            latestBlockContentRef.current.onCardElementSelect?.(block.id, {
              type: 'heading',
            });
          } else if (key.startsWith('text:')) {
            latestBlockContentRef.current.onCardElementSelect?.(block.id, {
              type: 'text',
              index: Number(key.replace('text:', '')),
            });
          } else if (key.startsWith('button:')) {
            latestBlockContentRef.current.onCardElementSelect?.(block.id, {
              type: 'button',
              index: Number(key.replace('button:', '')),
            });
          } else if (key.startsWith('badge:')) {
            latestBlockContentRef.current.onCardElementSelect?.(block.id, {
              type: 'badge',
              index: Number(key.replace('badge:', '')),
            });
          }
        };

        const readPreviousValue = () => {
          const blockData = latestBlockContentRef.current.blockData || {};
          if (key === 'heading') {
            return typeof blockData.title === 'string'
              ? blockData.title
              : textElement.dataset.cardEditableText || '';
          }
          if (key.startsWith('text:')) {
            const index = Number(key.replace('text:', ''));
            const texts = getCardTexts(blockData);
            return typeof texts[index]?.text === 'string'
              ? texts[index].text
              : textElement.dataset.cardEditableText || '';
          }
          if (key.startsWith('button:')) {
            const index = Number(key.replace('button:', ''));
            const buttons = Array.isArray(blockData.buttons)
              ? blockData.buttons
              : blockData.button_text
                ? [{ text: blockData.button_text }]
                : [];
            return typeof buttons[index]?.text === 'string'
              ? buttons[index].text
              : textElement.dataset.cardEditableText || '';
          }
          if (key.startsWith('badge:')) {
            const index = Number(key.replace('badge:', ''));
            const badges = Array.isArray(blockData.badges)
              ? blockData.badges
              : [];
            return typeof badges[index]?.text === 'string'
              ? badges[index].text
              : textElement.dataset.cardEditableText || '';
          }
          return textElement.dataset.cardEditableText || '';
        };

        const buildNextData = (nextValue: string) => {
          const blockData = latestBlockContentRef.current.blockData || {};
          if (key === 'heading') {
            return { ...blockData, title: nextValue };
          }
          if (key.startsWith('text:')) {
            const index = Number(key.replace('text:', ''));
            return updateCardText(blockData, index, nextValue);
          }
          if (key.startsWith('button:')) {
            const index = Number(key.replace('button:', ''));
            const buttons = Array.isArray(blockData.buttons)
              ? [...blockData.buttons]
              : blockData.button_text
                ? [{ text: blockData.button_text }]
                : [];
            if (!Number.isFinite(index) || !buttons[index]) return blockData;
            buttons[index] = { ...buttons[index], text: nextValue };
            return { ...blockData, buttons, button_text: '' };
          }
          if (key.startsWith('badge:')) {
            const index = Number(key.replace('badge:', ''));
            const badges = Array.isArray(blockData.badges)
              ? [...blockData.badges]
              : [];
            if (!Number.isFinite(index) || !badges[index]) return blockData;
            badges[index] = { ...badges[index], text: nextValue };
            return { ...blockData, badges };
          }
          return blockData;
        };

        const commitText = () => {
          const nextValue = (textElement.textContent || '').trim();
          const previousValue = readPreviousValue();
          textElement.dataset.cardEditableText = nextValue;
          if (nextValue !== previousValue) {
            latestBlockContentRef.current.onBlockUpdate?.(
              block.id,
              buildNextData(nextValue)
            );
          }
        };

        const beginEditing = () => {
          textElement.contentEditable = 'true';
          textElement.dataset.cardEditing = 'true';
          textElement.dataset.cardEditableText = textElement.textContent || '';
          element.draggable = false;
          selectElement();
          textElement.focus();
          requestAnimationFrame(() => {
            const selection = window.getSelection();
            if (!selection) return;
            const range = document.createRange();
            range.selectNodeContents(textElement);
            range.collapse(false);
            selection.removeAllRanges();
            selection.addRange(range);
          });
        };

        const finishEditing = (shouldCommit: boolean) => {
          if (shouldCommit) commitText();
          textElement.contentEditable = 'false';
          delete textElement.dataset.cardEditing;
          element.draggable = true;
        };

        const handleDoubleClick = (event: MouseEvent) => {
          event.preventDefault();
          event.stopPropagation();
          beginEditing();
        };

        const handleKeyDown = (event: KeyboardEvent) => {
          event.stopPropagation();
          if (event.key === 'Enter') {
            event.preventDefault();
            finishEditing(true);
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            textElement.textContent =
              textElement.dataset.cardEditableText || '';
            finishEditing(false);
          }
        };

        const stopKeyboardPropagation = (event: KeyboardEvent) => {
          event.stopPropagation();
        };

        const handlePaste = (event: ClipboardEvent) => {
          if (textElement.dataset.cardEditing !== 'true') return;
          event.preventDefault();
          event.stopPropagation();
          const text = event.clipboardData?.getData('text/plain') || '';
          document.execCommand('insertText', false, text);
        };

        const handleBlur = () => {
          if (textElement.dataset.cardEditing === 'true') {
            finishEditing(true);
          }
        };

        textElement.addEventListener('dblclick', handleDoubleClick);
        textElement.addEventListener('keydown', handleKeyDown, true);
        textElement.addEventListener('keypress', stopKeyboardPropagation, true);
        textElement.addEventListener('keyup', stopKeyboardPropagation, true);
        textElement.addEventListener('paste', handlePaste);
        textElement.addEventListener('blur', handleBlur);

        cardInlineEditCleanup.push(() => {
          textElement.contentEditable = 'false';
          delete textElement.dataset.cardEditing;
          textElement.removeEventListener('dblclick', handleDoubleClick);
          textElement.removeEventListener('keydown', handleKeyDown, true);
          textElement.removeEventListener(
            'keypress',
            stopKeyboardPropagation,
            true
          );
          textElement.removeEventListener(
            'keyup',
            stopKeyboardPropagation,
            true
          );
          textElement.removeEventListener('paste', handlePaste);
          textElement.removeEventListener('blur', handleBlur);
        });
      });
    }

    const comparisonInlineEditCleanup: Array<() => void> = [];
    if (
      isEditingEnabled &&
      block.plugin === 'data-table' &&
      latestBlockContentRef.current.onBlockUpdate
    ) {
      const editableElements = Array.from(
        container.querySelectorAll<HTMLElement>('[data-comparison-edit]')
      );
      editableElements.forEach((textElement) => {
        const field = textElement.dataset.comparisonEdit as ComparisonTextField;
        const optionValue = textElement.dataset.optionIndex;
        const rowValue = textElement.dataset.rowIndex;
        const optionIndex = optionValue === undefined ? undefined : Number(optionValue);
        const rowIndex = rowValue === undefined ? undefined : Number(rowValue);
        const elementLabel = field.replace(/_/g, ' ');
        textElement.contentEditable = 'false';
        textElement.tabIndex = 0;
        textElement.setAttribute('role', 'textbox');
        textElement.setAttribute('aria-readonly', 'true');
        textElement.setAttribute('aria-label', text("{name}; press Enter to edit", { name: text(elementLabel) }));
        textElement.title = text("Double-click or press Enter to edit");
        textElement.spellcheck = true;
        textElement.dataset.comparisonOriginalText = textElement.textContent || '';
        const draggableParent = textElement.closest<HTMLElement>('[draggable="true"]');

        const readText = () => field === 'footnotes'
          ? (textElement.innerText || '').trim()
          : (textElement.textContent || '').trim();
        const commitText = () => {
          const nextValue = readText();
          const previousValue = textElement.dataset.comparisonOriginalText || '';
          textElement.dataset.comparisonOriginalText = nextValue;
          if (nextValue !== previousValue) {
            const blockData = latestBlockContentRef.current.blockData || {};
            latestBlockContentRef.current.onBlockUpdate?.(
              block.id,
              updateComparisonText(blockData, field, nextValue, optionIndex, rowIndex)
            );
          }
        };
        const finishEditing = (shouldCommit: boolean) => {
          if (shouldCommit) commitText();
          textElement.contentEditable = 'false';
          textElement.setAttribute('aria-readonly', 'true');
          delete textElement.dataset.comparisonEditing;
          if (draggableParent) draggableParent.draggable = true;
        };
        const beginEditing = () => {
          textElement.contentEditable = 'true';
          textElement.setAttribute('aria-readonly', 'false');
          textElement.dataset.comparisonEditing = 'true';
          textElement.dataset.comparisonOriginalText = textElement.textContent || '';
          if (draggableParent) draggableParent.draggable = false;
          textElement.focus();
          requestAnimationFrame(() => {
            const selection = window.getSelection();
            if (!selection) return;
            const range = document.createRange();
            range.selectNodeContents(textElement);
            range.collapse(false);
            selection.removeAllRanges();
            selection.addRange(range);
          });
        };
        const handleDoubleClick = (event: MouseEvent) => {
          event.preventDefault();
          event.stopPropagation();
          beginEditing();
        };
        const handleKeyDown = (event: KeyboardEvent) => {
          event.stopPropagation();
          if (textElement.dataset.comparisonEditing !== 'true') {
            if (event.key === 'Enter' || event.key === 'F2') {
              event.preventDefault();
              beginEditing();
            }
            return;
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            textElement.textContent = textElement.dataset.comparisonOriginalText || '';
            finishEditing(false);
          } else if (event.key === 'Enter' && (field !== 'footnotes' || event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            finishEditing(true);
            textElement.blur();
          }
        };
        const handlePaste = (event: ClipboardEvent) => {
          if (textElement.dataset.comparisonEditing !== 'true') return;
          event.preventDefault();
          event.stopPropagation();
          document.execCommand('insertText', false, event.clipboardData?.getData('text/plain') || '');
        };
        const handleBlur = () => {
          if (textElement.dataset.comparisonEditing === 'true') finishEditing(true);
        };
        textElement.addEventListener('dblclick', handleDoubleClick);
        textElement.addEventListener('keydown', handleKeyDown, true);
        textElement.addEventListener('paste', handlePaste);
        textElement.addEventListener('blur', handleBlur);
        comparisonInlineEditCleanup.push(() => {
          textElement.contentEditable = 'false';
          delete textElement.dataset.comparisonEditing;
          textElement.removeEventListener('dblclick', handleDoubleClick);
          textElement.removeEventListener('keydown', handleKeyDown, true);
          textElement.removeEventListener('paste', handlePaste);
          textElement.removeEventListener('blur', handleBlur);
        });
      });
    }

    if (isEditingEnabled && block.plugin === 'data-table') {
      const handleComparisonOptionSelect = (event: MouseEvent) => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const textElement = target.closest<HTMLElement>('[data-comparison-edit][data-option-index]');
        const optionElement = target.closest<HTMLElement>(
          '[data-plan-column], [data-plan]'
        );
        if (!optionElement || !container.contains(optionElement)) return;
        const optionIndex = Number(
          optionElement.dataset.planColumn ?? optionElement.dataset.plan
        );
        if (!Number.isInteger(optionIndex) || optionIndex < 0) return;
        if (target.closest('a')) event.preventDefault();
        window.dispatchEvent(
          new CustomEvent('cms:comparison-option-select', {
            detail: {
              nodeId: block.id,
              optionIndex,
              textField: isComparisonOptionTextField(textElement?.dataset.comparisonEdit)
                ? textElement.dataset.comparisonEdit
                : null,
            },
          })
        );
      };
      container.addEventListener('click', handleComparisonOptionSelect);
      comparisonInlineEditCleanup.push(() =>
        container.removeEventListener('click', handleComparisonOptionSelect)
      );
    }

    const featureGridInlineEditCleanup =
      isEditingEnabled && block.plugin === 'feature-grid' && latestBlockContentRef.current.onBlockUpdate
        ? installFeatureGridInlineEditing(
            container,
            () => latestBlockContentRef.current.blockData || {},
            data => latestBlockContentRef.current.onBlockUpdate?.(block.id, data),
            target => latestBlockContentRef.current.onFeatureGridElementSelect?.(block.id, target),
            text('Double-click or press Enter to edit')
          )
        : () => {};

    const sliderInlineEditCleanup: Array<() => void> = [];
    if (
      isEditingEnabled &&
      block.plugin === 'slider' &&
      latestBlockContentRef.current.onBlockUpdate
    ) {
      const editableElements = Array.from(
        container.querySelectorAll<HTMLElement>(
          '[data-slider-element-key="title"], [data-slider-element-key="text"], [data-slider-element-key="link"]'
        )
      );

      editableElements.forEach((textElement) => {
        const slideElement = textElement.closest<HTMLElement>(
          '[data-slider-element-key^="slide:"]'
        );
        const slideIndex = Number(
          slideElement?.dataset.sliderElementKey?.replace('slide:', '')
        );
        const key = textElement.dataset.sliderElementKey;
        const field = key === 'title' ? 'title' : key === 'link' ? 'link_text' : 'text';
        if (!Number.isFinite(slideIndex)) return;

        textElement.contentEditable = 'false';
        textElement.spellcheck = true;
        textElement.dataset.sliderEditableText = textElement.textContent || '';

        const selectText = () =>
          latestBlockContentRef.current.onCardElementSelect?.(block.id, {
            type: key === 'title' ? 'heading' : key === 'link' ? 'link' : 'text',
            index: slideIndex,
          });
        const finish = (commit: boolean) => {
          if (commit) {
            const blockData = latestBlockContentRef.current.blockData || {};
            const slides = Array.isArray(blockData.slides)
              ? [...blockData.slides]
              : [];
            if (slides[slideIndex]) {
              slides[slideIndex] = {
                ...slides[slideIndex],
                [field]: (textElement.textContent || '').trim(),
              };
              latestBlockContentRef.current.onBlockUpdate?.(block.id, {
                ...blockData,
                slides,
              });
            }
          } else {
            textElement.textContent = textElement.dataset.sliderEditableText || '';
          }
          textElement.contentEditable = 'false';
          delete textElement.dataset.sliderEditing;
        };
        const begin = (event: MouseEvent) => {
          event.preventDefault();
          event.stopPropagation();
          selectText();
          textElement.contentEditable = 'true';
          textElement.dataset.sliderEditing = 'true';
          textElement.dataset.sliderEditableText = textElement.textContent || '';
          textElement.focus();
        };
        const keydown = (event: KeyboardEvent) => {
          event.stopPropagation();
          if (event.key === 'Enter' && key !== 'text') {
            event.preventDefault();
            finish(true);
          } else if (event.key === 'Escape') {
            event.preventDefault();
            finish(false);
          }
        };
        const blur = () => {
          if (textElement.dataset.sliderEditing === 'true') finish(true);
        };
        const paste = (event: ClipboardEvent) => {
          if (textElement.dataset.sliderEditing !== 'true') return;
          event.preventDefault();
          document.execCommand(
            'insertText',
            false,
            event.clipboardData?.getData('text/plain') || ''
          );
        };

        textElement.addEventListener('click', selectText);
        textElement.addEventListener('dblclick', begin);
        textElement.addEventListener('keydown', keydown, true);
        textElement.addEventListener('blur', blur);
        textElement.addEventListener('paste', paste);
        sliderInlineEditCleanup.push(() => {
          textElement.contentEditable = 'false';
          textElement.removeEventListener('click', selectText);
          textElement.removeEventListener('dblclick', begin);
          textElement.removeEventListener('keydown', keydown, true);
          textElement.removeEventListener('blur', blur);
          textElement.removeEventListener('paste', paste);
        });
      });
    }

    const counterInlineEditCleanup: Array<() => void> = [];
    if (
      isEditingEnabled &&
      block.plugin === 'counter' &&
      latestBlockContentRef.current.onBlockUpdate
    ) {
      const editableElements = Array.from(
        container.querySelectorAll<HTMLElement>(
          '[data-counter-item-index] [data-counter-field="number"], [data-counter-item-index] [data-counter-field="description"]'
        )
      );

      editableElements.forEach((textElement) => {
        const itemElement = textElement.closest<HTMLElement>(
          '[data-counter-item-index]'
        );
        const index = Number(itemElement?.dataset.counterItemIndex);
        const field = textElement.dataset.counterField;
        if (
          !itemElement ||
          !Number.isFinite(index) ||
          (field !== 'number' && field !== 'description')
        ) {
          return;
        }

        textElement.contentEditable = 'false';
        textElement.spellcheck = true;
        textElement.dataset.counterEditableText = textElement.textContent || '';

        const readItems = () => {
          const items = latestBlockContentRef.current.blockData?.items;
          return Array.isArray(items) ? [...items] : [];
        };

        const readPreviousValue = () => {
          const items = readItems();
          const item = items[index];
          return typeof item?.[field] === 'string'
            ? item[field]
            : textElement.dataset.counterEditableText || '';
        };

        const buildNextData = (nextValue: string) => {
          const blockData = latestBlockContentRef.current.blockData || {};
          const items = readItems();
          if (!items[index]) {
            return blockData;
          }
          items[index] = { ...items[index], [field]: nextValue };
          return { ...blockData, items };
        };

        const commitText = () => {
          const nextValue = (textElement.textContent || '').trim();
          const previousValue = readPreviousValue();
          textElement.dataset.counterEditableText = nextValue;
          if (nextValue !== previousValue) {
            latestBlockContentRef.current.onBlockUpdate?.(
              block.id,
              buildNextData(nextValue)
            );
          }
        };

        const beginEditing = () => {
          textElement.contentEditable = 'true';
          textElement.dataset.counterEditing = 'true';
          textElement.dataset.counterEditableText =
            textElement.textContent || '';
          itemElement.draggable = false;
          latestBlockContentRef.current.onCounterElementSelect?.(block.id, {
            type: 'text',
            index,
            field,
          });
          textElement.focus();
          requestAnimationFrame(() => {
            const selection = window.getSelection();
            if (!selection) return;
            const range = document.createRange();
            range.selectNodeContents(textElement);
            range.collapse(false);
            selection.removeAllRanges();
            selection.addRange(range);
          });
        };

        const finishEditing = (shouldCommit: boolean) => {
          if (shouldCommit) {
            commitText();
          }
          textElement.contentEditable = 'false';
          delete textElement.dataset.counterEditing;
          itemElement.draggable = true;
        };

        const handleDoubleClick = (event: MouseEvent) => {
          event.preventDefault();
          event.stopPropagation();
          beginEditing();
        };

        const handleKeyDown = (event: KeyboardEvent) => {
          event.stopPropagation();
          if (event.key === 'Enter') {
            event.preventDefault();
            finishEditing(true);
            return;
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            textElement.textContent =
              textElement.dataset.counterEditableText || '';
            finishEditing(false);
          }
        };

        const stopKeyboardPropagation = (event: KeyboardEvent) => {
          event.stopPropagation();
        };

        const handlePaste = (event: ClipboardEvent) => {
          if (textElement.dataset.counterEditing !== 'true') return;
          event.preventDefault();
          event.stopPropagation();
          const text = event.clipboardData?.getData('text/plain') || '';
          document.execCommand('insertText', false, text);
        };

        const handleBlur = () => {
          if (textElement.dataset.counterEditing === 'true') {
            finishEditing(true);
          }
        };

        textElement.addEventListener('dblclick', handleDoubleClick);
        textElement.addEventListener('keydown', handleKeyDown, true);
        textElement.addEventListener('keypress', stopKeyboardPropagation, true);
        textElement.addEventListener('keyup', stopKeyboardPropagation, true);
        textElement.addEventListener('paste', handlePaste);
        textElement.addEventListener('blur', handleBlur);

        counterInlineEditCleanup.push(() => {
          textElement.contentEditable = 'false';
          delete textElement.dataset.counterEditing;
          textElement.removeEventListener('dblclick', handleDoubleClick);
          textElement.removeEventListener('keydown', handleKeyDown, true);
          textElement.removeEventListener(
            'keypress',
            stopKeyboardPropagation,
            true
          );
          textElement.removeEventListener(
            'keyup',
            stopKeyboardPropagation,
            true
          );
          textElement.removeEventListener('paste', handlePaste);
          textElement.removeEventListener('blur', handleBlur);
        });
      });
    }

    const textBlockInlineEditCleanup: Array<() => void> = [];
    if (
      isEditingEnabled &&
      block.plugin === 'text-block' &&
      latestBlockContentRef.current.onTextBlockInlineEdit
    ) {
      const textElement = container.querySelector<HTMLElement>(
        '[data-text-block-editable="content"], .text-block-content'
      );

      if (textElement) {
        const handleDoubleClick = (event: MouseEvent) => {
          event.preventDefault();
          event.stopPropagation();
          latestBlockContentRef.current.onTextBlockInlineEdit?.();
        };

        textElement.addEventListener('dblclick', handleDoubleClick);

        textBlockInlineEditCleanup.push(() => {
          textElement.removeEventListener('dblclick', handleDoubleClick);
        });
      }
    }

    const buttonInlineEditCleanup: Array<() => void> = [];
    if (
      isEditingEnabled &&
      block.plugin === 'button' &&
      latestBlockContentRef.current.onBlockUpdate
    ) {
      const button = container.querySelector<HTMLElement>(
        '[data-button-element-key="label"]'
      );
      const textElement = button?.querySelector<HTMLElement>(
        '.button__text'
      );
      if (button && textElement) {
        textElement.contentEditable = 'false';
        textElement.spellcheck = true;
        textElement.dataset.buttonEditableText = textElement.textContent || '';

        const commitText = () => {
          const nextText = (textElement.textContent || '').trim() || 'Button';
          const data = latestBlockContentRef.current.blockData || {};
          latestBlockContentRef.current.onBlockUpdate?.(block.id, {
            ...data,
            text: nextText,
          });
        };
        const finishEditing = (commit: boolean) => {
          if (commit) commitText();
          textElement.contentEditable = 'false';
          delete textElement.dataset.buttonEditing;
        };
        const handleDoubleClick = (event: MouseEvent) => {
          event.preventDefault();
          event.stopPropagation();
          textElement.contentEditable = 'true';
          textElement.dataset.buttonEditing = 'true';
          textElement.dataset.buttonEditableText =
            textElement.textContent || '';
          textElement.focus();
          const selection = window.getSelection();
          if (selection) {
            const range = document.createRange();
            range.selectNodeContents(textElement);
            selection.removeAllRanges();
            selection.addRange(range);
          }
        };
        const handleKeyDown = (event: KeyboardEvent) => {
          event.stopPropagation();
          if (event.key === 'Enter') {
            event.preventDefault();
            finishEditing(true);
            textElement.blur();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            textElement.textContent =
              textElement.dataset.buttonEditableText || '';
            finishEditing(false);
            textElement.blur();
          }
        };
        const handlePaste = (event: ClipboardEvent) => {
          event.preventDefault();
          document.execCommand(
            'insertText',
            false,
            event.clipboardData?.getData('text/plain') || ''
          );
        };
        const handleBlur = () => {
          if (textElement.dataset.buttonEditing === 'true') finishEditing(true);
        };

        textElement.addEventListener('dblclick', handleDoubleClick);
        textElement.addEventListener('keydown', handleKeyDown, true);
        textElement.addEventListener('paste', handlePaste);
        textElement.addEventListener('blur', handleBlur);
        buttonInlineEditCleanup.push(() => {
          textElement.contentEditable = 'false';
          delete textElement.dataset.buttonEditing;
          textElement.removeEventListener('dblclick', handleDoubleClick);
          textElement.removeEventListener('keydown', handleKeyDown, true);
          textElement.removeEventListener('paste', handlePaste);
          textElement.removeEventListener('blur', handleBlur);
        });
      }
    }

    const tabsInteractionCleanup: Array<() => void> = [];
    const tabsRoot = block.plugin === 'tabs'
      ? container.querySelector<HTMLElement>('[data-tabs]')
      : null;
    const tabsList = tabsRoot?.querySelector<HTMLElement>('[data-tabs-list]') || null;
    const tabTriggers = tabsRoot
      ? Array.from(tabsRoot.querySelectorAll<HTMLButtonElement>('[data-tab-trigger]'))
      : [];
    const accordionTriggers = tabsRoot
      ? Array.from(tabsRoot.querySelectorAll<HTMLButtonElement>('[data-tabs-accordion-trigger]'))
      : [];
    const tabPanels = tabsRoot
      ? Array.from(tabsRoot.querySelectorAll<HTMLElement>('[data-tab-panel]'))
      : [];
    const tabsMobileQuery = window.matchMedia('(max-width: 720px)');
    const setTabsActive = (nextIndex: number) => {
      if (!tabTriggers.length) return;
      const index = Math.min(Math.max(nextIndex, 0), tabTriggers.length - 1);
      const mobile = tabsMobileQuery.matches;
      tabTriggers.forEach((trigger, triggerIndex) => {
        const active = triggerIndex === index;
        trigger.setAttribute('aria-selected', String(active));
        trigger.tabIndex = active ? 0 : -1;
      });
      accordionTriggers.forEach((trigger, triggerIndex) => {
        trigger.setAttribute('aria-expanded', String(triggerIndex === index));
      });
      tabPanels.forEach((panel, panelIndex) => {
        panel.hidden = panelIndex !== index;
        if (mobile) {
          panel.removeAttribute('role');
          panel.removeAttribute('tabindex');
          const triggerId = accordionTriggers[panelIndex]?.id;
          if (triggerId) panel.setAttribute('aria-labelledby', triggerId);
        } else {
          panel.setAttribute('role', 'tabpanel');
          panel.setAttribute('tabindex', '0');
          const triggerId = tabTriggers[panelIndex]?.id;
          if (triggerId) panel.setAttribute('aria-labelledby', triggerId);
        }
      });
    };
    const activeTabIndex = () => {
      const selectedIndex = tabTriggers.findIndex(
        (trigger) => trigger.getAttribute('aria-selected') === 'true'
      );
      return selectedIndex >= 0 ? selectedIndex : 0;
    };
    const toggleTabsAccordion = (index: number) => {
      const closing = accordionTriggers[index]?.getAttribute('aria-expanded') === 'true';
      if (!closing) {
        setTabsActive(index);
        return;
      }
      accordionTriggers.forEach((trigger) =>
        trigger.setAttribute('aria-expanded', 'false')
      );
      tabPanels.forEach((panel) => {
        panel.hidden = true;
      });
    };
    const syncTabsMode = () => {
      const mobile = tabsMobileQuery.matches;
      if (tabsList) tabsList.hidden = mobile;
      accordionTriggers.forEach((trigger) => {
        trigger.hidden = !mobile;
      });
      setTabsActive(activeTabIndex());
    };
    if (tabsRoot) {
      syncTabsMode();
      tabsMobileQuery.addEventListener('change', syncTabsMode);
      tabsInteractionCleanup.push(() =>
        tabsMobileQuery.removeEventListener('change', syncTabsMode)
      );
    }
    tabTriggers.forEach((trigger, index) => {
      const handleKeyDown = (event: KeyboardEvent) => {
        const vertical = tabsRoot?.dataset.tabsOrientation === 'vertical';
        const previousKey = vertical ? 'ArrowUp' : 'ArrowLeft';
        const nextKey = vertical ? 'ArrowDown' : 'ArrowRight';
        let nextIndex = index;
        if (event.key === previousKey) {
          nextIndex = (index - 1 + tabTriggers.length) % tabTriggers.length;
        } else if (event.key === nextKey) {
          nextIndex = (index + 1) % tabTriggers.length;
        } else if (event.key === 'Home') {
          nextIndex = 0;
        } else if (event.key === 'End') {
          nextIndex = tabTriggers.length - 1;
        } else if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          setTabsActive(index);
          return;
        } else {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        setTabsActive(nextIndex);
        tabTriggers[nextIndex]?.focus();
      };
      trigger.addEventListener('keydown', handleKeyDown);
      tabsInteractionCleanup.push(() =>
        trigger.removeEventListener('keydown', handleKeyDown)
      );
    });
    accordionTriggers.forEach((trigger, index) => {
      const handleKeyDown = (event: KeyboardEvent) => {
        let nextIndex = index;
        if (event.key === 'ArrowUp') {
          nextIndex = (index - 1 + accordionTriggers.length) % accordionTriggers.length;
        } else if (event.key === 'ArrowDown') {
          nextIndex = (index + 1) % accordionTriggers.length;
        } else if (event.key === 'Home') {
          nextIndex = 0;
        } else if (event.key === 'End') {
          nextIndex = accordionTriggers.length - 1;
        } else {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        accordionTriggers[nextIndex]?.focus();
      };
      trigger.addEventListener('keydown', handleKeyDown);
      tabsInteractionCleanup.push(() =>
        trigger.removeEventListener('keydown', handleKeyDown)
      );
    });
    const readTabsItems = () => {
      const data = latestBlockContentRef.current.blockData || {};
      return Array.isArray(data.items) ? data.items : [];
    };
    const tabLabelNodes =
      isEditingEnabled &&
      latestBlockContentRef.current.onBlockUpdate &&
      tabsRoot
      ? Array.from(
          tabsRoot.querySelectorAll<HTMLElement>('[data-tabs-edit="label"]')
        )
      : [];
    tabLabelNodes.forEach((labelNode) => {
      const index = Number(
        labelNode.closest<HTMLElement>('[data-tab-index]')?.dataset.tabIndex
      );
      if (!Number.isInteger(index)) return;
      labelNode.contentEditable = 'false';
      labelNode.spellcheck = true;
      labelNode.title = text("Double-click to edit this tab label");
      const finishEditing = (commit: boolean) => {
        if (commit) {
          const items = [...readTabsItems()];
          if (items[index]) {
            items[index] = {
              ...items[index],
              label: (labelNode.textContent || '').trim() || `Tab ${index + 1}`,
            };
            const data = latestBlockContentRef.current.blockData || {};
            latestBlockContentRef.current.onBlockUpdate?.(block.id, {
              ...data,
              items,
            });
          }
        } else {
          labelNode.textContent = labelNode.dataset.tabsPreviousText || '';
        }
        labelNode.contentEditable = 'false';
        delete labelNode.dataset.tabsEditing;
      };
      const handleDoubleClick = (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        labelNode.contentEditable = 'true';
        labelNode.dataset.tabsEditing = 'true';
        labelNode.dataset.tabsPreviousText = labelNode.textContent || '';
        labelNode.focus();
        const selection = window.getSelection();
        if (selection) {
          const range = document.createRange();
          range.selectNodeContents(labelNode);
          selection.removeAllRanges();
          selection.addRange(range);
        }
      };
      const handleKeyDown = (event: KeyboardEvent) => {
        if (labelNode.dataset.tabsEditing !== 'true') return;
        event.stopPropagation();
        if (event.key === 'Enter') {
          event.preventDefault();
          finishEditing(true);
          labelNode.blur();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          finishEditing(false);
          labelNode.blur();
        }
      };
      const handlePaste = (event: ClipboardEvent) => {
        if (labelNode.dataset.tabsEditing !== 'true') return;
        event.preventDefault();
        event.stopPropagation();
        document.execCommand(
          'insertText',
          false,
          event.clipboardData?.getData('text/plain') || ''
        );
      };
      const handleBlur = () => {
        if (labelNode.dataset.tabsEditing === 'true') finishEditing(true);
      };
      labelNode.addEventListener('dblclick', handleDoubleClick);
      labelNode.addEventListener('keydown', handleKeyDown, true);
      labelNode.addEventListener('paste', handlePaste);
      labelNode.addEventListener('blur', handleBlur);
      tabsInteractionCleanup.push(() => {
        labelNode.contentEditable = 'false';
        labelNode.removeEventListener('dblclick', handleDoubleClick);
        labelNode.removeEventListener('keydown', handleKeyDown, true);
        labelNode.removeEventListener('paste', handlePaste);
        labelNode.removeEventListener('blur', handleBlur);
      });
    });
    const tabContentNodes =
      isEditingEnabled &&
      latestBlockContentRef.current.onTabsContentInlineEdit &&
      tabsRoot
      ? Array.from(
          tabsRoot.querySelectorAll<HTMLElement>('[data-tabs-edit="content"]')
        )
      : [];
    tabContentNodes.forEach((contentNode) => {
      const index = Number(
        contentNode.closest<HTMLElement>('[data-tab-index]')?.dataset.tabIndex
      );
      if (!Number.isInteger(index)) return;
      contentNode.title = text("Double-click to edit this tab content");
      const handleDoubleClick = (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        latestBlockContentRef.current.onTabsContentInlineEdit?.(index);
      };
      contentNode.addEventListener('dblclick', handleDoubleClick);
      tabsInteractionCleanup.push(() =>
        contentNode.removeEventListener('dblclick', handleDoubleClick)
      );
    });
    if (selected && tabsRoot && latestBlockContentRef.current.onBlockUpdate) {
      const editorStyle = document.createElement('style');
      editorStyle.textContent = `
        [data-tabs-edit="label"], [data-tabs-edit="content"] { cursor: text; }
        [data-tabs-edit="label"][contenteditable="true"] { outline: 2px solid #2563eb; outline-offset: 3px; }
      `;
      shadowRoot.appendChild(editorStyle);
    }

    const faqInteractionCleanup: Array<() => void> = [];
    const faqRoot = block.plugin === 'faq'
      ? container.querySelector<HTMLElement>('[data-faq], [data-faq-editor-empty]')
      : null;
    const faqTriggers = faqRoot
      ? Array.from(
          faqRoot.querySelectorAll<HTMLButtonElement>('[data-faq-trigger]')
        )
      : [];
    const faqCloseTimers = new WeakMap<HTMLElement, number>();
    const setFaqOpen = (trigger: HTMLButtonElement, open: boolean) => {
      const panelId = trigger.getAttribute('aria-controls');
      const panel = Array.from(
        faqRoot?.querySelectorAll<HTMLElement>('[data-faq-panel]') || []
      ).find((candidate) => candidate.id === panelId);
      trigger.setAttribute('aria-expanded', String(open));
      if (!panel) return;
      const pendingClose = faqCloseTimers.get(panel);
      if (pendingClose) window.clearTimeout(pendingClose);
      panel.classList.remove('faq__answer--closing');
      if (!open && faqRoot?.dataset.faqAnimation === 'true' && !panel.hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        panel.classList.add('faq__answer--closing');
        const duration = Number.parseFloat(getComputedStyle(faqRoot).getPropertyValue('--faq-animation-time')) || 180;
        const timeout = window.setTimeout(() => {
          panel.hidden = true;
          panel.classList.remove('faq__answer--closing');
          faqCloseTimers.delete(panel);
        }, duration);
        faqCloseTimers.set(panel, timeout);
        faqInteractionCleanup.push(() => window.clearTimeout(timeout));
      } else {
        panel.hidden = !open;
      }
    };
    const faqQuestionEditors = new Map<HTMLElement, () => void>();
    const faqSectionTextEditors = new Map<HTMLElement, () => void>();
    const readFaqItems = () => {
      const data = latestBlockContentRef.current.blockData || {};
      return Array.isArray(data.items) ? data.items : [];
    };
    const updateFaqItems = (items: Array<Record<string, any>>) => {
      const data = latestBlockContentRef.current.blockData || {};
      latestBlockContentRef.current.onBlockUpdate?.(block.id, {
        ...data,
        items,
      });
    };
    const faqItems = faqRoot
      ? Array.from(faqRoot.querySelectorAll<HTMLElement>('[data-faq-item-index]'))
      : [];

    const sectionTextNodes = faqRoot
      ? Array.from(faqRoot.querySelectorAll<HTMLElement>('[data-faq-edit="label"], [data-faq-edit="heading"], [data-faq-edit="description"], [data-faq-category-name]'))
      : [];
    sectionTextNodes.forEach((node) => {
      const field = node.dataset.faqEdit;
      const categoryIndex = Number(node.closest<HTMLElement>('[data-faq-category-index]')?.dataset.faqCategoryIndex);
      node.contentEditable = 'false';
      node.title = text("Click to edit this text");
      const begin = () => {
        node.contentEditable = 'true';
        node.dataset.faqEditing = 'true';
        node.dataset.faqPreviousText = node.textContent || '';
        node.focus();
        const selection = window.getSelection();
        if (selection) {
          const range = document.createRange();
          range.selectNodeContents(node);
          range.collapse(false);
          selection.removeAllRanges();
          selection.addRange(range);
        }
      };
      const finish = (commit: boolean) => {
        if (commit) {
          const nextText = (node.textContent || '').trim();
          const data = latestBlockContentRef.current.blockData || {};
          if (field) {
            latestBlockContentRef.current.onBlockUpdate?.(block.id, { ...data, [field === 'label' ? 'section_label' : field]: nextText });
          } else if (Number.isInteger(categoryIndex) && Array.isArray(data.categories)) {
            const categories = [...data.categories];
            const previousName = categories[categoryIndex]?.name;
            const nextName = nextText || 'Category';
            categories[categoryIndex] = { ...categories[categoryIndex], name: nextName };
            const items = readFaqItems().map((item: Record<string, any>) =>
              item.category === previousName ? { ...item, category: nextName } : item
            );
            latestBlockContentRef.current.onBlockUpdate?.(block.id, { ...data, categories, items });
          }
        } else node.textContent = node.dataset.faqPreviousText || '';
        node.contentEditable = 'false';
        delete node.dataset.faqEditing;
      };
      const keydown = (event: KeyboardEvent) => {
        if (node.dataset.faqEditing !== 'true') return;
        event.stopPropagation();
        if (event.key === 'Enter') { event.preventDefault(); finish(true); node.blur(); }
        else if (event.key === 'Escape') { event.preventDefault(); finish(false); node.blur(); }
      };
      const blur = () => { if (node.dataset.faqEditing === 'true') finish(true); };
      node.addEventListener('keydown', keydown, true);
      node.addEventListener('blur', blur);
      faqSectionTextEditors.set(node, begin);
      faqInteractionCleanup.push(() => {
        node.contentEditable = 'false';
        node.removeEventListener('keydown', keydown, true);
        node.removeEventListener('blur', blur);
      });
    });

    faqItems.forEach((itemElement) => {
      const index = Number(itemElement.dataset.faqItemIndex);
      if (!Number.isInteger(index)) return;
      const questionText = itemElement.querySelector<HTMLElement>(
        '[data-faq-edit="question"]'
      );
      const answerContent = itemElement.querySelector<HTMLElement>(
        '[data-faq-edit="answer"]'
      );

      if (questionText) {
        questionText.contentEditable = 'false';
        questionText.spellcheck = true;
        questionText.title = text("Click to edit this question");
        const beginQuestionEditing = () => {
          questionText.contentEditable = 'true';
          questionText.dataset.faqEditing = 'true';
          questionText.dataset.faqPreviousText = questionText.textContent || '';
          questionText.focus();
          requestAnimationFrame(() => {
            const selection = window.getSelection();
            if (!selection) return;
            const range = document.createRange();
            range.selectNodeContents(questionText);
            range.collapse(false);
            selection.removeAllRanges();
            selection.addRange(range);
          });
        };
        const finishQuestionEditing = (commit: boolean) => {
          if (commit) {
            const items = [...readFaqItems()];
            if (items[index]) {
              items[index] = {
                ...items[index],
                question: (questionText.textContent || '').trim() || translateSampleText('Question', language),
              };
              updateFaqItems(items);
            }
          } else {
            questionText.textContent = questionText.dataset.faqPreviousText || '';
          }
          questionText.contentEditable = 'false';
          delete questionText.dataset.faqEditing;
        };
        const handleQuestionKeyDown = (event: KeyboardEvent) => {
          if (questionText.dataset.faqEditing !== 'true') return;
          event.stopPropagation();
          if (event.key === 'Enter') {
            event.preventDefault();
            finishQuestionEditing(true);
            questionText.blur();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            finishQuestionEditing(false);
            questionText.blur();
          }
        };
        const handleQuestionPaste = (event: ClipboardEvent) => {
          if (questionText.dataset.faqEditing !== 'true') return;
          event.preventDefault();
          event.stopPropagation();
          document.execCommand(
            'insertText',
            false,
            event.clipboardData?.getData('text/plain') || ''
          );
        };
        const handleQuestionBlur = () => {
          if (questionText.dataset.faqEditing === 'true') {
            finishQuestionEditing(true);
          }
        };
        questionText.addEventListener('keydown', handleQuestionKeyDown, true);
        questionText.addEventListener('paste', handleQuestionPaste);
        questionText.addEventListener('blur', handleQuestionBlur);
        faqQuestionEditors.set(questionText, beginQuestionEditing);
        faqInteractionCleanup.push(() => {
          questionText.contentEditable = 'false';
          questionText.removeEventListener('keydown', handleQuestionKeyDown, true);
          questionText.removeEventListener('paste', handleQuestionPaste);
          questionText.removeEventListener('blur', handleQuestionBlur);
        });
      }

      if (answerContent) {
        answerContent.title = text("Double-click to edit this answer");
        const handleAnswerDoubleClick = (event: MouseEvent) => {
          event.preventDefault();
          event.stopPropagation();
          latestBlockContentRef.current.onFaqAnswerInlineEdit?.(index);
        };
        answerContent.addEventListener('dblclick', handleAnswerDoubleClick);
        faqInteractionCleanup.push(() =>
          answerContent.removeEventListener('dblclick', handleAnswerDoubleClick)
        );
      }
    });

    if (selected && faqRoot && latestBlockContentRef.current.onBlockUpdate) {
      const editorStyle = document.createElement('style');
      editorStyle.textContent = `
        [data-faq-edit="question"] { cursor: text; }
        [data-faq-edit="question"][contenteditable="true"], [data-faq-edit="label"][contenteditable="true"], [data-faq-edit="heading"][contenteditable="true"], [data-faq-edit="description"][contenteditable="true"], [data-faq-category-name][contenteditable="true"] { outline: 2px solid #2563eb; outline-offset: 3px; }
        [data-faq-edit="label"], [data-faq-edit="heading"], [data-faq-edit="description"], [data-faq-category-name] { cursor: text; }
        [data-faq-edit="answer"] { cursor: text; }
        .faq__editor-controls { display: flex; justify-content: flex-end; gap: .35rem; padding: .3rem .5rem; border-bottom: 1px dashed #cbd5e1; background: #f8fafc; }
        .faq__editor-control { padding: .2rem .45rem; border: 1px solid #cbd5e1; border-radius: 4px; background: #fff; color: #334155; font: 600 11px/1.4 system-ui, sans-serif; cursor: pointer; }
        .faq__editor-control--drag { cursor: grab; }
        .faq__editor-control--remove { color: #b42318; }
        .faq__editor-add { margin-top: .5rem; }
      `;
      shadowRoot.appendChild(editorStyle);

      faqItems.forEach((itemElement) => {
        const index = Number(itemElement.dataset.faqItemIndex);
        if (!Number.isInteger(index)) return;
        const controls = document.createElement('div');
        controls.className = 'faq__editor-controls';
        controls.dataset.faqEditorControl = '';
        const drag = document.createElement('button');
        drag.type = 'button';
        drag.className = 'faq__editor-control faq__editor-control--drag';
        drag.textContent = text("Drag");
        drag.draggable = faqItems.length > 1;
        drag.dataset.faqEditorAction = 'drag';
        drag.dataset.faqItemIndex = String(index);
        controls.append(drag);
        const initial = document.createElement('button');
        initial.type = 'button';
        initial.className = 'faq__editor-control';
        initial.textContent = readFaqItems()[index]?.initially_open ? text("Open by default") : text("Closed by default");
        initial.dataset.faqEditorAction = 'toggle-initial';
        initial.dataset.faqItemIndex = String(index);
        controls.append(initial);
        const editAnswer = document.createElement('button');
        editAnswer.type = 'button';
        editAnswer.className = 'faq__editor-control';
        editAnswer.textContent = text("Edit answer");
        editAnswer.setAttribute('aria-label', text("Edit answer to question {number}", { number: index + 1 }));
        editAnswer.dataset.faqEditorAction = 'edit-answer';
        editAnswer.dataset.faqItemIndex = String(index);
        controls.append(editAnswer);
        const currentFaqData = latestBlockContentRef.current.blockData || {};
        const categorySelect = document.createElement('select');
        categorySelect.className = 'faq__editor-control';
        categorySelect.setAttribute('aria-label', text("Category for question {number}", { number: index + 1 }));
        categorySelect.dataset.faqEditorControl = '';
        const noCategory = document.createElement('option');
        noCategory.value = '';
        noCategory.textContent = text("No category");
        categorySelect.append(noCategory);
        (Array.isArray(currentFaqData.categories) ? currentFaqData.categories : []).forEach((category: Record<string, any>) => {
          const option = document.createElement('option');
          option.value = category.name;
          option.textContent = category.name;
          categorySelect.append(option);
        });
        categorySelect.value = readFaqItems()[index]?.category || '';
        const changeCategory = () => {
          const nextItems = [...readFaqItems()];
          if (!nextItems[index]) return;
          nextItems[index] = { ...nextItems[index], category: categorySelect.value };
          updateFaqItems(nextItems);
        };
        categorySelect.addEventListener('change', changeCategory);
        controls.append(categorySelect);
        faqInteractionCleanup.push(() => categorySelect.removeEventListener('change', changeCategory));
        if (faqItems.length > 0) {
          const duplicate = document.createElement('button');
          duplicate.type = 'button';
          duplicate.className = 'faq__editor-control';
          duplicate.textContent = text("Duplicate");
          duplicate.dataset.faqEditorAction = 'duplicate';
          duplicate.dataset.faqItemIndex = String(index);
          controls.append(duplicate);
          const remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'faq__editor-control faq__editor-control--remove';
          remove.textContent = text("Remove");
          remove.dataset.faqEditorAction = 'remove';
          remove.dataset.faqItemIndex = String(index);
          controls.append(remove);
        }
        itemElement.prepend(controls);

        const handleDragStart = (event: DragEvent) => {
          event.stopPropagation();
          event.dataTransfer?.setData('text/plain', String(index));
          if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
        };
        const handleDragOver = (event: DragEvent) => {
          event.preventDefault();
          event.stopPropagation();
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
        };
        const handleDrop = (event: DragEvent) => {
          event.preventDefault();
          event.stopPropagation();
          const fromIndex = Number(event.dataTransfer?.getData('text/plain'));
          const items = [...readFaqItems()];
          if (
            Number.isInteger(fromIndex) &&
            fromIndex >= 0 &&
            fromIndex < items.length &&
            index >= 0 &&
            index < items.length &&
            fromIndex !== index
          ) {
            const [moved] = items.splice(fromIndex, 1);
            items.splice(index, 0, moved);
            updateFaqItems(items);
          }
        };
        drag.addEventListener('dragstart', handleDragStart);
        itemElement.addEventListener('dragover', handleDragOver);
        itemElement.addEventListener('drop', handleDrop);
        faqInteractionCleanup.push(() => {
          drag.removeEventListener('dragstart', handleDragStart);
          itemElement.removeEventListener('dragover', handleDragOver);
          itemElement.removeEventListener('drop', handleDrop);
        });
      });

      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'faq__editor-control faq__editor-add';
      add.textContent = text("+ Add question");
      add.dataset.faqEditorAction = 'add';
      faqRoot.appendChild(add);
      const currentFaqData = latestBlockContentRef.current.blockData || {};
      if (!currentFaqData.show_label || !currentFaqData.section_label) {
        const addLabel = document.createElement('button');
        addLabel.type = 'button';
        addLabel.className = 'faq__editor-control faq__editor-add';
        addLabel.textContent = text("+ Add eyebrow label");
        addLabel.dataset.faqEditorAction = 'add-label';
        faqRoot.appendChild(addLabel);
      }
      if (!currentFaqData.show_description || !currentFaqData.description) {
        const addDescription = document.createElement('button');
        addDescription.type = 'button';
        addDescription.className = 'faq__editor-control faq__editor-add';
        addDescription.textContent = text("+ Add description");
        addDescription.dataset.faqEditorAction = 'add-description';
        faqRoot.appendChild(addDescription);
      }
      const addCategory = document.createElement('button');
      addCategory.type = 'button';
      addCategory.className = 'faq__editor-control faq__editor-add';
      addCategory.textContent = text("+ Add category");
      addCategory.dataset.faqEditorAction = 'add-category';
      faqRoot.appendChild(addCategory);

      faqRoot.querySelectorAll<HTMLElement>('[data-faq-category-index]').forEach((categoryElement) => {
        categoryElement.style.display = 'block';
        const categoryIndex = Number(categoryElement.dataset.faqCategoryIndex);
        const controls = document.createElement('div');
        controls.className = 'faq__editor-controls';
        controls.dataset.faqEditorControl = '';
        ['up', 'down', 'toggle-category', 'remove-category'].forEach((action) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'faq__editor-control';
          button.textContent = action === 'up' ? '↑' : action === 'down' ? '↓' : action === 'toggle-category' ? (categoryElement.dataset.faqCategoryVisible === 'false' ? text("Show") : text("Hide")) : text("Remove category");
          button.dataset.faqEditorAction = action;
          button.dataset.faqCategoryIndex = String(categoryIndex);
          controls.append(button);
        });
        categoryElement.prepend(controls);
      });
    }
    faqTriggers.forEach((trigger, index) => {
      const handleKeyDown = (event: KeyboardEvent) => {
        let nextIndex = index;
        if (event.key === 'ArrowDown') {
          nextIndex = (index + 1) % faqTriggers.length;
        } else if (event.key === 'ArrowUp') {
          nextIndex = (index - 1 + faqTriggers.length) % faqTriggers.length;
        } else if (event.key === 'Home') {
          nextIndex = 0;
        } else if (event.key === 'End') {
          nextIndex = faqTriggers.length - 1;
        } else {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        faqTriggers[nextIndex]?.focus();
      };
      trigger.addEventListener('keydown', handleKeyDown);
      faqInteractionCleanup.push(() =>
        trigger.removeEventListener('keydown', handleKeyDown)
      );
    });

    // Prevent links and buttons from navigating away - this is a page builder,
    // not a live page. Users should be able to see hover effects but not accidentally
    // navigate away and lose their changes.
    const preventNavigation = (e: Event) => {
      const target = e.target as HTMLElement;
      if (block.plugin === 'feature-grid' && target.closest('[contenteditable="true"]')) {
        if (target.closest('a')) e.preventDefault();
        e.stopPropagation();
        return;
      }
      // FAQ controls stop their click event inside the shadow root so accordion
      // behavior and inline editing do not leak into the canvas. Select the block
      // here first so clicking any part of the FAQ still opens its settings panel.
      if (
        isEditingEnabled &&
        block.plugin === 'faq' &&
        faqRoot?.contains(target)
      ) {
        latestBlockContentRef.current.onFaqSectionSelect?.();
      }
      if (target.closest('.canvas-image-editor, [data-canvas-image-control]')) {
        if (target.closest('a')) e.preventDefault();
        return;
      }
      const faqEditorAction = target.closest<HTMLElement>(
        '[data-faq-editor-action]'
      );
      if (block.plugin === 'faq' && faqEditorAction) {
        e.preventDefault();
        e.stopPropagation();
        const action = faqEditorAction.dataset.faqEditorAction;
        const index = Number(faqEditorAction.dataset.faqItemIndex);
        const items = [...readFaqItems()];
        if (action === 'add') {
          items.push({
            question: translateSampleText('New question', language),
            answer: translateSampleText('<p>Add your answer here.</p>', language),
          category: '',
          initially_open: false,
          });
          updateFaqItems(items);
      } else if (action === 'edit-answer' && Number.isInteger(index)) {
        latestBlockContentRef.current.onFaqAnswerInlineEdit?.(index);
      } else if (action === 'add-label' || action === 'add-description') {
        const data = latestBlockContentRef.current.blockData || {};
        latestBlockContentRef.current.onBlockUpdate?.(block.id, {
          ...data,
          show_label: action === 'add-label' ? true : data.show_label,
          section_label: action === 'add-label' ? (data.section_label || translateSampleText('Frequently asked questions', language)) : data.section_label,
          show_description: action === 'add-description' ? true : data.show_description,
          description: action === 'add-description' ? (data.description || translateSampleText('Add a short introduction here.', language)) : data.description,
        });
      } else if (action === 'duplicate' && Number.isInteger(index) && items[index]) {
        items.splice(index + 1, 0, {
          ...items[index],
          question: `${items[index].question || translateSampleText('Question', language)} ${translateSampleText('(copy)', language)}`,
          initially_open: false,
        });
        updateFaqItems(items);
      } else if (action === 'toggle-initial' && Number.isInteger(index) && items[index]) {
        items[index] = { ...items[index], initially_open: !items[index].initially_open };
        const data = latestBlockContentRef.current.blockData || {};
        if (!data.allow_multiple && items[index].initially_open) {
          items.forEach((item, itemIndex) => {
            if (itemIndex !== index) items[itemIndex] = { ...item, initially_open: false };
          });
        }
        updateFaqItems(items);
        } else if (
          action === 'remove' &&
          items.length > 0 &&
          Number.isInteger(index)
        ) {
          updateFaqItems(items.filter((_item, itemIndex) => itemIndex !== index));
      } else if (action === 'add-category') {
        const data = latestBlockContentRef.current.blockData || {};
        const categories = Array.isArray(data.categories) ? [...data.categories] : [];
        categories.push({ name: `${translateSampleText('Category', language)} ${categories.length + 1}`, visible: true });
        latestBlockContentRef.current.onBlockUpdate?.(block.id, { ...data, categories, show_categories: true });
      } else if (action === 'up' || action === 'down' || action === 'toggle-category' || action === 'remove-category') {
        const data = latestBlockContentRef.current.blockData || {};
        const categories = Array.isArray(data.categories) ? [...data.categories] : [];
        const categoryIndex = Number(faqEditorAction.dataset.faqCategoryIndex);
        if (!Number.isInteger(categoryIndex) || !categories[categoryIndex]) return;
        if (action === 'toggle-category') {
          categories[categoryIndex] = { ...categories[categoryIndex], visible: !categories[categoryIndex].visible };
        } else if (action === 'remove-category') {
          const removed = categories.splice(categoryIndex, 1)[0];
          const nextItems = readFaqItems().map((item: Record<string, any>) => item.category === removed.name ? { ...item, category: '' } : item);
          latestBlockContentRef.current.onBlockUpdate?.(block.id, { ...data, categories, items: nextItems });
          return;
        } else {
          const nextIndex = action === 'up' ? categoryIndex - 1 : categoryIndex + 1;
          if (nextIndex < 0 || nextIndex >= categories.length) return;
          [categories[categoryIndex], categories[nextIndex]] = [categories[nextIndex], categories[categoryIndex]];
        }
        latestBlockContentRef.current.onBlockUpdate?.(block.id, { ...data, categories });
        }
        return;
      }
      const faqQuestionText = target.closest<HTMLElement>(
        '[data-faq-edit="question"]'
      );
      if (block.plugin === 'faq' && faqQuestionText) {
        e.preventDefault();
        e.stopPropagation();
        faqQuestionEditors.get(faqQuestionText)?.();
        return;
      }
      const faqSectionText = target.closest<HTMLElement>(
        '[data-faq-edit="label"], [data-faq-edit="heading"], [data-faq-edit="description"], [data-faq-category-name]'
      );
      if (block.plugin === 'faq' && faqSectionText) {
        e.preventDefault();
        e.stopPropagation();
        faqSectionTextEditors.get(faqSectionText)?.();
        return;
      }
      const faqTrigger = target.closest<HTMLButtonElement>('[data-faq-trigger]');
      if (block.plugin === 'faq' && faqRoot && faqTrigger) {
        if (
          faqRoot.dataset.faqClickArea === 'icon' &&
          faqRoot.querySelector('.faq__icon') &&
          e instanceof MouseEvent && e.detail > 0 &&
          !target.closest('.faq__icon')
        ) return;
        e.preventDefault();
        e.stopPropagation();
        const opening = faqTrigger.getAttribute('aria-expanded') !== 'true';
        if (opening && faqRoot.dataset.faqMode !== 'multiple') {
          faqTriggers.forEach((other) => {
            if (other !== faqTrigger) setFaqOpen(other, false);
          });
        }
        setFaqOpen(faqTrigger, opening);
        return;
      }
      const tabTrigger = target.closest<HTMLButtonElement>('[data-tab-trigger]');
      const accordionTrigger = target.closest<HTMLButtonElement>(
        '[data-tabs-accordion-trigger]'
      );
      if (block.plugin === 'tabs' && tabsRoot && (tabTrigger || accordionTrigger)) {
        e.preventDefault();
        e.stopPropagation();
        if (isEditingEnabled) latestBlockContentRef.current.onTabsSelect?.();
        const rawIndex = (tabTrigger || accordionTrigger)?.dataset.tabIndex;
        const index = Number(rawIndex);
        if (Number.isInteger(index)) {
          if (accordionTrigger) toggleTabsAccordion(index);
          else setTabsActive(index);
        }
        return;
      }
      if (
        isEditingEnabled &&
        block.plugin === 'nav-bar' &&
        latestBlockContentRef.current.onNavbarElementSelect
      ) {
        const cta = target.closest('.navbar__cta');
        if (cta) {
          const elementKey = (cta as HTMLElement).dataset.navbarElementKey;
          const additionalIndex = elementKey?.startsWith('cta:additional:')
            ? Number(elementKey.replace('cta:additional:', ''))
            : NaN;
          const variant = cta.classList.contains('navbar__cta--secondary')
            ? 'secondary'
            : 'primary';
          e.preventDefault();
          e.stopPropagation();
          latestBlockContentRef.current.onNavbarElementSelect(
            Number.isFinite(additionalIndex)
              ? { type: 'additionalCta', index: additionalIndex }
              : { type: 'cta', variant }
          );
          return;
        }

        if (target.closest('[data-navbar-element-key="appearance"]')) {
          e.preventDefault(); e.stopPropagation();
          latestBlockContentRef.current.onNavbarElementSelect({ type: 'appearance' });
          return;
        }

        const divider = target.closest('.navbar__divider');
        if (divider) {
          const elementKey = (divider as HTMLElement).dataset.navbarElementKey;
          const index = elementKey?.startsWith('divider:')
            ? Number(elementKey.replace('divider:', ''))
            : NaN;
          if (Number.isFinite(index)) {
            e.preventDefault();
            e.stopPropagation();
            latestBlockContentRef.current.onNavbarElementSelect({
              type: 'divider',
              index,
            });
          }
          return;
        }

        const menuItem = target.closest(
          '.navbar__menu-item, .navbar__menu[data-navbar-element-key]'
        );
        if (menuItem) {
          const elementKey = (menuItem as HTMLElement).dataset.navbarElementKey;
          const parsedIndex = elementKey?.startsWith('menu:')
            ? Number(elementKey.replace('menu:', ''))
            : NaN;
          const menuItems = Array.from(
            container.querySelectorAll('.navbar__menu-item')
          );
          const index = Number.isFinite(parsedIndex)
            ? parsedIndex
            : menuItems.indexOf(menuItem);
          e.preventDefault();
          e.stopPropagation();
          latestBlockContentRef.current.onNavbarElementSelect({
            type: 'menuItem',
            index: Math.max(index, 0),
          });
          return;
        }

        if (target.closest('.navbar__logo-text')) {
          e.preventDefault();
          e.stopPropagation();
          latestBlockContentRef.current.onNavbarElementSelect({
            type: 'brand',
          });
          return;
        }

        if (target.closest('.navbar__logo, .navbar__logo-image')) {
          e.preventDefault();
          e.stopPropagation();
          latestBlockContentRef.current.onNavbarElementSelect({ type: 'logo' });
          return;
        }
      }

      if (
        isEditingEnabled &&
        block.plugin === 'footer' &&
        latestBlockContentRef.current.onFooterElementSelect
      ) {
        const selectFooterTarget = (footerTarget: FooterEditorTarget) => {
          e.preventDefault();
          e.stopPropagation();
          latestBlockContentRef.current.onFooterElementSelect?.(footerTarget);
        };

        if (target.closest('.footer__newsletter')) {
          selectFooterTarget({ type: 'newsletter' });
          return;
        }
        if (target.closest('.footer__divider')) {
          selectFooterTarget({ type: 'separator' });
          return;
        }
        const socialLink = target.closest('.footer__social-link');
        if (socialLink) {
          const socialLinks = Array.from(
            container.querySelectorAll('.footer__social-link')
          );
          selectFooterTarget({
            type: 'social',
            index: Math.max(socialLinks.indexOf(socialLink), 0),
          });
          return;
        }
        if (target.closest('.footer__social')) {
          selectFooterTarget({ type: 'social' });
          return;
        }
        const linkColumn = target.closest('.footer__column');
        if (linkColumn) {
          const linkColumns = Array.from(
            container.querySelectorAll('.footer__columns > .footer__column')
          );
          selectFooterTarget({
            type: 'links',
            index: Math.max(linkColumns.indexOf(linkColumn), 0),
            linkIndex: (() => {
              const linkItem = target.closest('.footer__link-item');
              if (!linkItem) return undefined;
              const linkItems = Array.from(
                linkColumn.querySelectorAll('.footer__link-item')
              );
              return Math.max(linkItems.indexOf(linkItem), 0);
            })(),
          });
          return;
        }
        if (target.closest('.footer__copyright')) {
          selectFooterTarget({ type: 'legal', item: 'copyright' });
          return;
        }
        const legalLink = target.closest('.footer__legal-link');
        if (legalLink) {
          const legalLinks = Array.from(
            container.querySelectorAll('.footer__legal-link')
          );
          selectFooterTarget({
            type: 'legal',
            item: 'link',
            index: Math.max(legalLinks.indexOf(legalLink), 0),
          });
          return;
        }
        if (target.closest('.footer__legal, .footer__bottom')) {
          selectFooterTarget({ type: 'legal' });
          return;
        }
        if (target.closest('.footer__logo-image')) {
          selectFooterTarget({ type: 'logo' });
          return;
        }
        if (target.closest('.footer__tagline')) {
          selectFooterTarget({ type: 'description' });
          return;
        }
        if (target.closest('.footer__logo-text, .footer__logo')) {
          selectFooterTarget({ type: 'brandName' });
          return;
        }
        if (target.closest('.footer__brand')) {
          selectFooterTarget({ type: 'elements' });
          return;
        }
        if (target.closest('.footer')) {
          selectFooterTarget({ type: 'general' });
          return;
        }
      }

      if (
        isEditingEnabled &&
        block.plugin === 'hero' &&
        latestBlockContentRef.current.onHeroElementSelect
      ) {
        const keyedElement = target.closest(
          '[data-hero-element-key]'
        ) as HTMLElement | null;
        const heroElementKey = keyedElement?.dataset.heroElementKey;
        const heroTarget = heroElementKey
          ? getHeroTargetForElementKey(heroElementKey)
          : null;

        if (heroTarget && keyedElement) {
          if (getHeroEditableTextField(heroElementKey || '')) {
            if (keyedElement.closest('a')) {
              e.preventDefault();
            }
            e.stopPropagation();
            latestBlockContentRef.current.onHeroElementSelect(
              block.id,
              heroTarget
            );
            return;
          }

          e.preventDefault();
          e.stopPropagation();
          latestBlockContentRef.current.onHeroElementSelect(
            block.id,
            heroTarget
          );
          return;
        }
      }

      if (
        isEditingEnabled &&
        block.plugin === 'cta-section' &&
        latestBlockContentRef.current.onCtaSectionElementSelect
      ) {
        const selectCtaSectionTarget = (ctaTarget: CtaSectionEditorTarget) => {
          e.preventDefault();
          e.stopPropagation();
          latestBlockContentRef.current.onCtaSectionElementSelect?.(
            block.id,
            ctaTarget
          );
        };

        const button = target.closest('.cta-section__button');
        if (button) {
          const elementKey = (button as HTMLElement).dataset
            .ctaSectionElementKey;
          const parsedIndex = elementKey?.startsWith('button:')
            ? Number(elementKey.replace('button:', ''))
            : NaN;
          const buttons = Array.from(
            container.querySelectorAll('.cta-section__button')
          );
          selectCtaSectionTarget({
            type: 'button',
            index: Number.isFinite(parsedIndex)
              ? Math.max(parsedIndex, 0)
              : Math.max(buttons.indexOf(button), 0),
          });
          return;
        }
        if (target.closest('.cta-section__badge')) {
          selectCtaSectionTarget({ type: 'badge' });
          return;
        }
        if (target.closest('.cta-section__eyebrow')) {
          selectCtaSectionTarget({ type: 'eyebrow' });
          return;
        }
        if (target.closest('.cta-section__headline')) {
          selectCtaSectionTarget({ type: 'headline' });
          return;
        }
        if (target.closest('.cta-section__description')) {
          selectCtaSectionTarget({ type: 'description' });
          return;
        }
        if (target.closest('[data-cta-section-element-key="media"]')) {
          selectCtaSectionTarget({ type: 'media' });
          return;
        }
        if (
          target.closest('.cta-section__video') ||
          target.closest('[data-cta-section-element-key="video"]')
        ) {
          selectCtaSectionTarget({ type: 'video' });
          return;
        }
        if (
          target.closest('[data-cta-section-element-key="image"]') ||
          target.closest('.cta-section__image')
        ) {
          selectCtaSectionTarget({ type: 'image' });
          return;
        }
      }

      if (
        isEditingEnabled &&
        block.plugin === 'feature-grid' &&
        latestBlockContentRef.current.onFeatureGridElementSelect
      ) {
        const selectFeatureGridTarget = (
          featureTarget: FeatureGridEditorTarget
        ) => {
          e.preventDefault();
          e.stopPropagation();
          latestBlockContentRef.current.onFeatureGridElementSelect?.(
            block.id,
            featureTarget
          );
        };

        const featureItem = target.closest('.feature-grid__item');
        if (featureItem) {
          const renderedIndex = Number(
            featureItem.getAttribute('data-index') || ''
          );
          const index = Number.isInteger(renderedIndex) ? renderedIndex : 0;

          if (target.closest('.feature-grid__icon-wrapper')) {
            selectFeatureGridTarget({
              type: 'feature',
              index,
              element: 'icon',
            });
            return;
          }
          if (target.closest('.feature-grid__item-image-wrap')) {
            selectFeatureGridTarget({
              type: 'feature',
              index,
              element: 'image',
            });
            return;
          }
          if (target.closest('.feature-grid__item-title')) {
            selectFeatureGridTarget({
              type: 'feature',
              index,
              element: 'title',
            });
            return;
          }
          if (target.closest('.feature-grid__item-description')) {
            selectFeatureGridTarget({
              type: 'feature',
              index,
              element: 'description',
            });
            return;
          }
          if (target.closest('.feature-grid__item-link')) {
            selectFeatureGridTarget({
              type: 'feature',
              index,
              element: 'link',
            });
            return;
          }

          selectFeatureGridTarget({
            type: 'feature',
            index,
            element: 'general',
          });
          return;
        }
        if (target.closest('.feature-grid__title')) {
          selectFeatureGridTarget({ type: 'title' });
          return;
        }
        if (target.closest('.feature-grid__subtitle')) {
          selectFeatureGridTarget({ type: 'subtitle' });
          return;
        }
        if (target.closest('.feature-grid__description')) {
          selectFeatureGridTarget({ type: 'description' });
          return;
        }
      }

      if (
        isEditingEnabled &&
        block.plugin === 'counter' &&
        latestBlockContentRef.current.onCounterElementSelect
      ) {
        const counterText = target.closest<HTMLElement>(
          '[data-counter-field="number"], [data-counter-field="description"]'
        );
        const itemElement = counterText?.closest<HTMLElement>(
          '[data-counter-item-index]'
        );
        const index = Number(itemElement?.dataset.counterItemIndex);
        const field = counterText?.dataset.counterField;

        if (
          counterText &&
          Number.isFinite(index) &&
          (field === 'number' || field === 'description')
        ) {
          e.preventDefault();
          e.stopPropagation();
          latestBlockContentRef.current.onCounterElementSelect(block.id, {
            type: 'text',
            index,
            field,
          });
          return;
        }
      }

      if (
        isEditingEnabled &&
        block.plugin === 'card' &&
        latestBlockContentRef.current.onCardElementSelect
      ) {
        const isCardTextEditing = target.closest('[data-card-editing="true"]');
        const cardRoot = target.closest<HTMLElement>('.card');
        if (!isCardTextEditing && cardRoot) {
          const cardElement = target.closest<HTMLElement>(
            '[data-card-element-key="icon"], [data-card-element-key="image"], [data-card-element-key="heading"], [data-card-element-key^="text:"], [data-card-element-key^="badge:"], [data-card-element-key^="button:"]'
          );
          const key = cardElement?.dataset.cardElementKey || '';
          if (key === 'icon') {
            e.preventDefault();
            e.stopPropagation();
            latestBlockContentRef.current.onCardElementSelect?.(block.id, {
              type: 'icon',
            });
            return;
          }
          if (key === 'image') {
            e.preventDefault();
            e.stopPropagation();
            latestBlockContentRef.current.onCardElementSelect?.(block.id, {
              type: 'image',
            });
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          latestBlockContentRef.current.onCardElementSelect?.(block.id, {
            type: 'general',
          });
          return;
        }
      }

      if (
        isEditingEnabled &&
        block.plugin === 'slider' &&
        latestBlockContentRef.current.onCardElementSelect
      ) {
        const slideElement = target.closest<HTMLElement>(
          '[data-slider-element-key^="slide:"]'
        );
        const keyedElement = target.closest<HTMLElement>(
          '[data-slider-element-key]'
        );
        const slideIndex = Number(
          slideElement?.dataset.sliderElementKey?.replace('slide:', '')
        );
        const key = keyedElement?.dataset.sliderElementKey || '';
        if (Number.isFinite(slideIndex)) {
          e.preventDefault();
          e.stopPropagation();
          latestBlockContentRef.current.onCardElementSelect(block.id, {
            type:
              key === 'media'
                ? 'image'
                : key === 'title'
                  ? 'heading'
                  : key === 'link'
                    ? 'link'
                    : 'text',
            index: slideIndex,
          });
          return;
        }
      }

      const clickedLink = target.closest('a');
      const clickedButton = target.closest('button');
      const clickedSubmit = target.closest('input[type="submit"]');

      if (clickedLink || clickedButton || clickedSubmit) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    // Also prevent form submissions
    const preventSubmit = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };

    container.addEventListener('click', preventNavigation, true);
    container.addEventListener('submit', preventSubmit, true);

    const session = featureGridSessionRef.current;
    featureGridSessionRef.current = null;
    if (block.plugin === 'feature-grid' && isEditingEnabled && session?.html === html && session.blockId === block.id) {
      session.resume(container);
    }

    // Cleanup function to remove listeners
    return () => {
      const resume = block.plugin === 'feature-grid'
        ? captureFeatureGridEditingSession(container)
        : null;
      featureGridSessionRef.current = resume ? { html, blockId: block.id, resume } : null;
      container.removeEventListener('click', preventNavigation, true);
      container.removeEventListener('submit', preventSubmit, true);
      navbarDragCleanup.forEach((cleanup) => cleanup());
      footerDragCleanup.forEach((cleanup) => cleanup());
      heroDragCleanup.forEach((cleanup) => cleanup());
      ctaSectionDragCleanup.forEach((cleanup) => cleanup());
      cardDragCleanup.forEach((cleanup) => cleanup());
      galleryInteractionCleanup.forEach((cleanup) => cleanup());
      tabsInteractionCleanup.forEach((cleanup) => cleanup());
      faqInteractionCleanup.forEach((cleanup) => cleanup());
      imageEditCleanup();
      featureGridCardDragCleanup.forEach((cleanup) => cleanup());
      footerInlineEditCleanup.forEach((cleanup) => cleanup());
      heroInlineEditCleanup.forEach((cleanup) => cleanup());
      ctaSectionInlineEditCleanup.forEach((cleanup) => cleanup());
      counterInlineEditCleanup.forEach((cleanup) => cleanup());
      textBlockInlineEditCleanup.forEach((cleanup) => cleanup());
      cardInlineEditCleanup.forEach((cleanup) => cleanup());
      comparisonInlineEditCleanup.forEach((cleanup) => cleanup());
      sliderInlineEditCleanup.forEach((cleanup) => cleanup());
      featureGridInlineEditCleanup();
      buttonInlineEditCleanup.forEach((cleanup) => cleanup());
    };
  }, [html, pagePluginCss, isEditingEnabled, selected, block.id, block.plugin, galleryEditorTarget, text]);

  if (loading) {
    return (
      <div className="block-content-placeholder">
        <div className="block-content-placeholder-label">{getPluginLabel(plugin.id, plugin.name, language)}</div>
        <div className="block-content-placeholder-data">{text("Loading...")}</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="block-content-placeholder">
        <div className="block-content-placeholder-label">{getPluginLabel(plugin.id, plugin.name, language)}</div>
        <div className="block-content-placeholder-data error">{error}</div>
      </div>
    );
  }

  if (!html || html.trim() === '' || html.trim() === '<div></div>') {
    return (
      <div className="block-content-placeholder">
        <div className="block-content-placeholder-label">{getPluginLabel(plugin.id, plugin.name, language)}</div>
        <div className="block-content-placeholder-data">{text("Empty block")}</div>
      </div>
    );
  }

  return <div ref={shadowHostRef} className="block-content-shadow-host" />;
}

// DropZone component - invisible drop zone for inserting items between elements
// For root drop zones: uses absolute positioning
// For drop zones between elements: uses absolute positioning with calculated position
interface DropZoneProps {
  id: string;
  minHeight?: string;
  previousElementKey?: string;
  elementRefs?: React.MutableRefObject<Map<string, HTMLElement>>;
  flexDirection?: string;
}

function DropZone({
  id,
  minHeight = '20px',
  previousElementKey,
  elementRefs,
  flexDirection = 'column',
}: DropZoneProps) {
  const { setNodeRef, isOver } = useDroppable({
    id,
    data: {
      type: 'drop-zone',
    },
  });

  const [position, setPosition] = useState<{ top?: string; height?: string }>(
    {}
  );
  const containerRef = useRef<HTMLElement | null>(null);

  const isRootDropZone = id.startsWith('root-drop-');

  // For root drop zones, use absolute positioning
  if (isRootDropZone) {
    const style: React.CSSProperties = {
      minHeight,
    };

    if (id === 'root-drop-top') {
      style.top = 0;
    } else if (id === 'root-drop-bottom') {
      style.bottom = 0;
    }

    return (
      <div
        ref={setNodeRef}
        id={id}
        className={`layout-container-drop-zone ${isOver ? 'layout-container-drop-zone--drag-over' : ''}`}
        style={style}
      />
    );
  }

  // For drop zones between elements, calculate position based on previous element
  useLayoutEffect(() => {
    if (!previousElementKey || !elementRefs?.current) return;

    const previousElement = elementRefs.current.get(previousElementKey);
    if (!previousElement) return;

    // Find parent container (layout-container-children)
    const parent = previousElement.closest('.layout-container-children');
    if (!parent) return;

    containerRef.current = parent as HTMLElement;

    const updatePosition = () => {
      const element = elementRefs?.current.get(previousElementKey);
      if (!element || !containerRef.current) return;

      const rect = element.getBoundingClientRect();
      const parentRect = containerRef.current.getBoundingClientRect();

      if (flexDirection === 'column') {
        // Position drop zone below the previous element
        const top = rect.bottom - parentRect.top;
        const height = Math.max(20, parseInt(minHeight) || 20);
        setPosition({ top: `${top}px`, height: `${height}px` });
      }
    };

    updatePosition();

    // Update on resize
    const resizeObserver = new ResizeObserver(updatePosition);
    resizeObserver.observe(previousElement);
    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      resizeObserver.disconnect();
    };
  }, [previousElementKey, elementRefs, flexDirection, minHeight]);

  // For drop zones between elements, use absolute positioning with calculated position
  const style: React.CSSProperties = {
    position: 'absolute',
    left: 0,
    right: 0,
    minHeight: '20px',
    height: position.height || '20px',
    ...position,
  };

  return (
    <div
      ref={setNodeRef}
      id={id}
      className={`layout-container-drop-zone ${isOver ? 'layout-container-drop-zone--drag-over' : ''}`}
      style={style}
    />
  );
}

// RootDropZone component - invisible drop zone for root container padding areas
interface RootDropZoneProps {
  id: string;
  minHeight: string;
}

function RootDropZone({ id, minHeight }: RootDropZoneProps) {
  return <DropZone id={id} minHeight={minHeight} />;
}

// Helper to normalize gap values - treat "0" and empty string as undefined
const normalizeGapValue = (
  value: string | number | undefined
): string | number | undefined => {
  if (value === undefined || value === null) return undefined;
  const strValue = String(value).trim();
  if (strValue === '' || strValue === '0') return undefined;
  return value;
};

// Helper to build flex styles
function buildFlexStyle(flex: FlexProperties): React.CSSProperties {
  const style: React.CSSProperties = {
    display: flex.display,
    flexDirection: flex.flexDirection,
    flexWrap: flex.flexWrap,
    justifyContent: flex.justifyContent,
    alignItems: flex.alignItems,
    alignContent: flex.alignContent,
    flex: flex.flex,
    flexGrow: flex.flexGrow,
    flexShrink: flex.flexShrink,
    flexBasis: flex.flexBasis,
    alignSelf: flex.alignSelf,
    order: flex.order,
    width: flex.width,
    minWidth: flex.minWidth,
    maxWidth: flex.maxWidth,
    height: flex.height,
    minHeight: flex.minHeight,
    maxHeight: flex.maxHeight,
    padding: flex.padding,
    margin: flex.margin,
    backgroundColor: flex.backgroundColor,
    border: flex.border,
    borderRadius: flex.borderRadius,
  };

  // Only add gap properties if they have valid values (not undefined, not "0", not empty)
  // This ensures React properly applies the styles
  const normalizedGap = normalizeGapValue(flex.gap);
  if (normalizedGap !== undefined) {
    style.gap = normalizedGap;
  }

  const normalizedRowGap = normalizeGapValue(flex.rowGap);
  if (normalizedRowGap !== undefined) {
    style.rowGap = normalizedRowGap;
  }

  const normalizedColumnGap = normalizeGapValue(flex.columnGap);
  if (normalizedColumnGap !== undefined) {
    style.columnGap = normalizedColumnGap;
  }

  return style;
}
