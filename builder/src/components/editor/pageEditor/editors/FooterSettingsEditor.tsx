import { translateSampleText } from '../../../../utils/sampleContent';
import { useI18n } from "../../../../i18n";
import { useState } from 'react';
import type { Plugin } from '../../../../api/client';
import { useTheme } from '../../../../contexts/ThemeContext';
import type { FooterEditorTarget } from '../../LayoutCanvas';
import DynamicForm from '../../../form/DynamicForm';
import AdvancedToggle from '../AdvancedToggle';
import PageVisibilityToggle from '../PageVisibilityToggle';
import {
  FOOTER_ADVANCED_FIELDS,
  FOOTER_BASIC_FIELDS,
  FOOTER_BRAND_NAME_FIELDS,
  FOOTER_DESCRIPTION_FIELDS,
  FOOTER_LOGO_FIELDS,
  FOOTER_NEWSLETTER_FIELDS,
  FOOTER_STYLE_PRESETS,
  type NavbarStylePreset,
} from '../fieldSets';
import EditorElementRow from '../EditorElementRow';
import { getDefaultFooterElementOrder, getFooterElementOrder } from '../footerOrder';
import {
  addPluginLayoutElement,
  getPluginLayoutElement,
  getPluginLayoutElementLabel,
  movePluginElement,
  removePluginLayoutElement,
  updatePluginLayoutElement,
} from '../layoutElements';
import {
  getDefaultsFromSchema,
  pickSchemaFields,
  pickUiFields,
} from '../schemaUtils';

function getFooterLinkColumnSchema(plugin: Plugin) {
  const columnSchema = plugin.schema?.properties?.link_columns?.items || {};
  return {
    type: 'object',
    properties: Object.fromEntries(
      ['title_font_family', 'title_text_decoration', 'title_color'].map(
        (field) => [field, columnSchema.properties?.[field] || { type: 'string' }]
      )
    ),
  };
}

function getFooterLinkColumnUiConfig(plugin: Plugin) {
  const fields = plugin.ui_config?.fields?.link_columns?.fields || {};
  const order = ['title_font_family', 'title_text_decoration', 'title_color'];
  return {
    order,
    groups: {},
    fields: Object.fromEntries(order.map((field) => [field, fields[field] || {}])),
  };
}

function getFooterLinkSchema(plugin: Plugin) {
  const linkSchema =
    plugin.schema?.properties?.link_columns?.items?.properties?.links?.items || {
      type: 'object',
      properties: {},
    };
  return { ...linkSchema, required: linkSchema.required || [] };
}

function getFooterLinkUiConfig(plugin: Plugin) {
  const fields =
    plugin.ui_config?.fields?.link_columns?.fields?.links?.fields || {};
  return {
    order: ['label', 'url', 'target', 'icon'],
    groups: {},
    fields,
  };
}

function getFooterLegalLinkSchema(plugin: Plugin) {
  const itemSchema = plugin.schema?.properties?.legal_links?.items || {
    type: 'object',
    properties: {},
  };
  return { ...itemSchema, required: itemSchema.required || [] };
}

function getFooterLegalLinkUiConfig(plugin: Plugin) {
  const fields = plugin.ui_config?.fields?.legal_links?.fields || {};
  return { order: ['label', 'url', 'target'], groups: {}, fields };
}

function getFooterSocialLinkSchema(plugin: Plugin) {
  const itemSchema = plugin.schema?.properties?.social_links?.items || {
    type: 'object',
    properties: {},
  };
  return { ...itemSchema, required: itemSchema.required || [] };
}

function getFooterSocialLinkUiConfig(plugin: Plugin) {
  const fields = plugin.ui_config?.fields?.social_links?.fields || {};
  return {
    order: ['platform', 'url'],
    groups: {},
    fields: { platform: fields.platform || {}, url: fields.url || {} },
  };
}

export default function FooterSettingsEditor({
  plugin,
  data,
  target,
  onTargetChange,
  onChange,
  onSave,
  saving,
  hiddenOnPage,
  onHiddenOnPageChange,
}: {
  plugin: Plugin;
  data: Record<string, any>;
  target: FooterEditorTarget;
  onTargetChange: (target: FooterEditorTarget) => void;
  onChange: (data: Record<string, any>) => void;
  onSave: () => void;
  saving: boolean;
  hiddenOnPage: boolean;
  onHiddenOnPageChange: (hidden: boolean) => void;
}) {
  const { text, language } = useI18n();
  const { themeColors } = useTheme();
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [selectedPresetId, setSelectedPresetId] = useState('custom');
  const [revision, setRevision] = useState(0);
  const [draggedElementKey, setDraggedElementKey] = useState<string | null>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);
  const basicFields = selectedPresetId === 'custom'
    ? FOOTER_BASIC_FIELDS
    : FOOTER_BASIC_FIELDS.filter((field) => field !== 'layout');
  const mergedData = { ...getDefaultsFromSchema(plugin.schema, language), ...data };
  const linkColumns = Array.isArray(mergedData.link_columns)
    ? mergedData.link_columns
    : [];
  const legalLinks = Array.isArray(mergedData.legal_links)
    ? mergedData.legal_links
    : [];
  const socialLinks = Array.isArray(mergedData.social_links)
    ? mergedData.social_links
    : [];
  const hasBrandName = Boolean(mergedData.logo_text?.trim());
  const hasDescription = Boolean(mergedData.tagline?.trim());
  const hasLogoImage = Boolean(mergedData.logo_image_url?.trim());
  const hasSocial = Boolean(mergedData.social_enabled);
  const hasNewsletter = Boolean(mergedData.newsletter_enabled);
  const hasSeparator = Boolean(mergedData.divider_enabled);
  const hasLegal = Boolean(
    mergedData.copyright_text?.trim() || mergedData.legal_links?.length
  );

  const updateData = (next: Record<string, any>) =>
    onChange({ ...mergedData, ...next });
  const updateLayoutElement = (id: string, patch: Record<string, any>) =>
    updateData(updatePluginLayoutElement(mergedData, id, patch));
  const getDefaultElementOrder = (source = mergedData) =>
    getDefaultFooterElementOrder(source);
  const getNormalizedElementOrder = (source = mergedData) =>
    getFooterElementOrder(source);
  const getNormalizedBrandOrder = (source = mergedData) => {
    const visible: string[] = [];
    if (source.logo_image_url?.trim()) visible.push('logo');
    if (source.logo_text?.trim()) visible.push('brandName');
    if (source.tagline?.trim()) visible.push('description');
    const saved = Array.isArray(source.brand_element_order)
      ? source.brand_element_order
      : [];
    const normalized: string[] = [];
    saved.forEach((savedKey: string) => {
      const keys = savedKey === 'branding' ? ['brandName', 'description'] : [savedKey];
      keys.forEach((key) => {
        if (visible.includes(key) && !normalized.includes(key)) normalized.push(key);
      });
    });
    visible.forEach((key) => {
      if (!normalized.includes(key)) normalized.push(key);
    });
    return normalized;
  };
  const getNormalizedLegalOrder = (source = mergedData) => {
    const sourceLinks = Array.isArray(source.legal_links)
      ? source.legal_links
      : [];
    const visible: string[] = [];
    if (source.copyright_text?.trim()) visible.push('copyright');
    sourceLinks.forEach((_link: unknown, index: number) =>
      visible.push(`link:${index}`)
    );
    const saved = Array.isArray(source.legal_element_order)
      ? source.legal_element_order
      : [];
    const normalized = saved.filter(
      (key: string, index: number) =>
        visible.includes(key) && saved.indexOf(key) === index
    );
    visible.forEach((key) => {
      if (!normalized.includes(key)) normalized.push(key);
    });
    return normalized;
  };
  const moveBrandElement = (fromKey: string, toKey: string) => {
    const order = getNormalizedBrandOrder();
    const fromIndex = order.indexOf(fromKey);
    const toIndex = order.indexOf(toKey);
    if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return;
    const next = [...order];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    updateData({ brand_element_order: next });
  };
  const moveLinkColumn = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    const next = [...linkColumns];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    updateData({ link_columns: next });
    onTargetChange({ type: 'links', index: toIndex });
  };
  const moveLink = (columnIndex: number, fromIndex: number, toIndex: number) => {
    const links = Array.isArray(linkColumns[columnIndex]?.links)
      ? [...linkColumns[columnIndex].links]
      : [];
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    const [moved] = links.splice(fromIndex, 1);
    if (!moved) return;
    links.splice(toIndex, 0, moved);
    const nextColumns = linkColumns.map((column: Record<string, any>, index: number) =>
      index === columnIndex ? { ...column, links } : column
    );
    updateData({ link_columns: nextColumns });
    onTargetChange({ type: 'links', index: columnIndex, linkIndex: toIndex });
  };
  const updateLinkColumn = (columnIndex: number, nextColumn: Record<string, any>) => {
    const nextColumns = linkColumns.map((column: Record<string, any>, index: number) =>
      index === columnIndex ? { ...column, ...nextColumn } : column
    );
    updateData({ link_columns: nextColumns });
  };
  const updateLink = (
    columnIndex: number,
    linkIndex: number,
    nextLink: Record<string, any>
  ) => {
    const nextColumns = linkColumns.map((column: Record<string, any>, index: number) => {
      if (index !== columnIndex) return column;
      const links = Array.isArray(column.links) ? [...column.links] : [];
      links[linkIndex] = { ...(links[linkIndex] || {}), ...nextLink };
      return { ...column, links };
    });
    updateData({ link_columns: nextColumns });
  };
  const moveElement = (fromKey: string, toKey: string) => {
    updateData(
      movePluginElement(
        mergedData,
        fromKey,
        toKey,
        getDefaultElementOrder(mergedData)
      )
    );
  };
  const renderForm = (key: string, fields: string[]) => (
    <DynamicForm
      key={`${key}-${revision}`}
      schema={pickSchemaFields(plugin.schema, fields)}
      uiConfig={pickUiFields(plugin.ui_config, fields)}
      data={target.type === 'logo' ? { ...mergedData, logo_type: 'image' } : mergedData}
      onChange={(nextData) => {
        if (target.type === 'logo') {
          const { logo_type: _editorLogoType, ...nextFields } = nextData;
          updateData(nextFields);
        } else updateData(nextData);
      }}
    />
  );

  const applyPreset = (preset: NavbarStylePreset) => {
    setSelectedPresetId(preset.id);
    if (!preset.isCustom) updateData(preset.values);
    setRevision((value) => value + 1);
  };

  const finishAdd = (nextTarget: FooterEditorTarget) => {
    setAddMenuOpen(false);
    onTargetChange(nextTarget);
  };

  const addWithOrder = (next: Record<string, any>, key: string) => {
    const source = { ...mergedData, ...next };
    updateData({
      ...next,
      element_order: [...getNormalizedElementOrder(source), key].filter(
        (item, index, order) => order.indexOf(item) === index
      ),
    });
  };

  const addBrandName = () => {
    addWithOrder({
      logo_text: translateSampleText("Your Brand", language),
      brand_element_order: [...getNormalizedBrandOrder(), 'brandName'].filter(
        (key, index, order) => order.indexOf(key) === index
      ),
    }, 'brand');
    finishAdd({ type: 'brandName' });
  };

  const addDescription = () => {
    addWithOrder({
      tagline: translateSampleText("Building amazing experiences for our customers.", language),
      brand_element_order: [...getNormalizedBrandOrder(), 'description'].filter(
        (key, index, order) => order.indexOf(key) === index
      ),
    }, 'brand');
    finishAdd({ type: 'description' });
  };

  const addLogoImage = () => {
    addWithOrder({
      logo_type: mergedData.logo_text?.trim() ? 'both' : 'image',
      brand_element_order: [...getNormalizedBrandOrder(), 'logo'].filter(
        (key, index, order) => order.indexOf(key) === index
      ),
    }, 'brand');
    finishAdd({ type: 'logo' });
  };

  const addLinkColumn = () => {
    const nextColumns = [...linkColumns, { title: translateSampleText("New column", language), links: [] }];
    addWithOrder({ link_columns: nextColumns }, 'links');
    finishAdd({ type: 'links', index: nextColumns.length - 1 });
  };
  const addLayoutElement = (type: 'row' | 'column') => {
    updateData(
      addPluginLayoutElement(
        mergedData,
        type,
        getDefaultElementOrder(mergedData)
      )
    );
    setAddMenuOpen(false);
  };

  const addSocial = () => {
    addWithOrder({ social_enabled: true }, 'social');
    finishAdd({ type: 'social' });
  };

  const addSocialLink = () => {
    const nextLinks = [
      ...socialLinks,
      { platform: 'instagram', url: 'https://instagram.com' },
    ];
    addWithOrder({ social_enabled: true, social_links: nextLinks }, 'social');
    finishAdd({ type: 'social', index: nextLinks.length - 1 });
  };

  const addNewsletter = () => {
    addWithOrder({ newsletter_enabled: true }, 'newsletter');
    finishAdd({ type: 'newsletter' });
  };

  const addSeparator = () => {
    addWithOrder({ divider_enabled: true }, 'separator');
    finishAdd({ type: 'separator' });
  };

  const addLegal = () => {
    addWithOrder({
      copyright_text: translateSampleText("© {year} Your Brand. All rights reserved.", language),
      legal_links: [],
    }, 'legal');
    finishAdd({ type: 'legal' });
  };

  const addLegalLink = () => {
    const nextLinks = [...legalLinks, { label: translateSampleText("New legal link", language), url: '/', target: '_self' }];
    addWithOrder({
      legal_links: nextLinks,
      legal_element_order: [
        ...getNormalizedLegalOrder(),
        `link:${nextLinks.length - 1}`,
      ],
    }, 'legal');
    finishAdd({ type: 'legal', item: 'link', index: nextLinks.length - 1 });
  };

  const removeBrandName = () => {
    updateData({
      logo_text: '',
      logo_type: hasLogoImage ? 'image' : 'none',
    });
    onTargetChange({ type: 'elements' });
  };

  const removeDescription = () => {
    updateData({ tagline: '' });
    onTargetChange({ type: 'elements' });
  };

  const removeLogoImage = () => {
    updateData({
      logo_image_url: '',
      logo_type: mergedData.logo_text?.trim() ? 'text' : 'none',
    });
    onTargetChange({ type: 'elements' });
  };

  const removeLinkList = () => {
    updateData({ link_columns: [] });
    onTargetChange({ type: 'elements' });
  };

  const removeLinkColumn = (index: number) => {
    const nextColumns = linkColumns.filter((_: unknown, columnIndex: number) => columnIndex !== index);
    updateData({ link_columns: nextColumns });
    onTargetChange({ type: 'elements' });
  };

  const removeLink = (columnIndex: number, linkIndex: number) => {
    const nextColumns = linkColumns.map((column: Record<string, any>, index: number) => {
      if (index !== columnIndex) return column;
      const links = Array.isArray(column.links) ? column.links : [];
      return {
        ...column,
        links: links.filter((_: unknown, indexToKeep: number) => indexToKeep !== linkIndex),
      };
    });
    updateData({ link_columns: nextColumns });
    onTargetChange({ type: 'links', index: columnIndex });
  };

  const removeSocial = () => {
    updateData({ social_enabled: false });
    onTargetChange({ type: 'elements' });
  };

  const moveSocialLink = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    const next = [...socialLinks];
    const [moved] = next.splice(fromIndex, 1);
    if (!moved) return;
    next.splice(toIndex, 0, moved);
    updateData({ social_links: next });
    onTargetChange({ type: 'social', index: toIndex });
  };

  const removeSocialLink = (index: number) => {
    const next = socialLinks.filter((_: unknown, linkIndex: number) => linkIndex !== index);
    updateData({ social_links: next });
    onTargetChange(next.length
      ? { type: 'social', index: Math.min(index, next.length - 1) }
      : { type: 'elements' });
  };

  const updateSocialLink = (index: number, nextLink: Record<string, any>) => {
    const next = socialLinks.map((link: Record<string, any>, linkIndex: number) =>
      linkIndex === index ? { ...link, ...nextLink } : link
    );
    updateData({ social_links: next });
  };

  const removeNewsletter = () => {
    updateData({ newsletter_enabled: false });
    onTargetChange({ type: 'elements' });
  };

  const removeSeparator = () => {
    updateData({
      divider_enabled: false,
      element_order: getNormalizedElementOrder().filter(
        (key) => key !== 'separator'
      ),
    });
    onTargetChange({ type: 'elements' });
  };

  const removeLegal = () => {
    updateData({ copyright_text: '', legal_links: [] });
    onTargetChange({ type: 'elements' });
  };

  const moveLegalElement = (fromKey: string, toKey: string) => {
    if (fromKey === toKey) return;
    const order = getNormalizedLegalOrder();
    const fromIndex = order.indexOf(fromKey);
    const toIndex = order.indexOf(toKey);
    if (fromIndex < 0 || toIndex < 0) return;
    const next = [...order];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    updateData({ legal_element_order: next });
  };

  const removeLegalLink = (index: number) => {
    const next = legalLinks.filter((_: unknown, linkIndex: number) => linkIndex !== index);
    const legalElementOrder = getNormalizedLegalOrder()
      .filter((key) => key !== `link:${index}`)
      .map((key) => {
        const linkIndex = Number(key.replace('link:', ''));
        return key.startsWith('link:') && linkIndex > index
          ? `link:${linkIndex - 1}`
          : key;
      });
    updateData({ legal_links: next, legal_element_order: legalElementOrder });
    onTargetChange(next.length
      ? { type: 'legal', item: 'link', index: Math.min(index, next.length - 1) }
      : { type: 'elements' });
  };

  const updateLegalLink = (index: number, nextLink: Record<string, any>) => {
    const next = legalLinks.map((link: Record<string, any>, linkIndex: number) =>
      linkIndex === index ? { ...link, ...nextLink } : link
    );
    updateData({ legal_links: next });
  };

  const renderDraggableRow = ({
    dragKey,
    label,
    textContent,
    target: rowTarget,
    onDelete,
    onMove,
  }: {
    dragKey: string;
    label: string;
    textContent?: unknown;
    target: FooterEditorTarget;
    onDelete?: () => void;
    onMove: (fromKey: string) => void;
  }) => (
    <EditorElementRow
      key={dragKey}
      label={label}
      textContent={textContent}
      draggable
      isDragging={draggedElementKey === dragKey}
      isDropTarget={dropTargetKey === dragKey && draggedElementKey !== dragKey}
      onEdit={() => onTargetChange(rowTarget)}
      onDelete={onDelete}
      onDragStart={(event) => {
        setDraggedElementKey(dragKey);
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', dragKey);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
      }}
      onDragEnter={(event) => {
        event.preventDefault();
        setDropTargetKey(dragKey);
      }}
      onDrop={(event) => {
        event.preventDefault();
        onMove(event.dataTransfer.getData('text/plain') || draggedElementKey || '');
        setDraggedElementKey(null);
        setDropTargetKey(null);
      }}
      onDragEnd={() => {
        setDraggedElementKey(null);
        setDropTargetKey(null);
      }}
    />
  );

  const elements = (
    <div className="editor-elements">
      <div className="editor-elements__header">
        <span>{text("Sections")}</span>
        <div className="editor-elements__add-wrap">
          <button
            type="button"
            className="editor-elements__add"
            onClick={() => setAddMenuOpen((open) => !open)}
            aria-label={text("Add footer section")}
            aria-expanded={addMenuOpen}
            title={text("Add footer section")}
          >
            +
          </button>
          {addMenuOpen && (
            <div className="editor-elements__add-menu">
              {!hasBrandName && (
                <button type="button" onClick={addBrandName}>
                  {text("Brand name")}</button>
              )}
              {!hasDescription && (
                <button type="button" onClick={addDescription}>
                  {text("Description")}</button>
              )}
              {!hasLogoImage && (
                <button type="button" onClick={addLogoImage}>
                  {text("Logo image")}</button>
              )}
              <button type="button" onClick={addLinkColumn}>
                {text("Link column")}</button>
              {!hasSocial && (
                <button type="button" onClick={addSocial}>
                  {text("Social links")}</button>
              )}
              <button type="button" onClick={addSocialLink}>
                {text("Social link")}</button>
              {!hasNewsletter && (
                <button type="button" onClick={addNewsletter}>
                  {text("Newsletter")}</button>
              )}
              {!hasSeparator && (
                <button type="button" onClick={addSeparator}>
                  {text("Separator")}</button>
              )}
              {!hasLegal && (
                <button type="button" onClick={addLegal}>
                  {text("Copyright and legal links")}</button>
              )}
              <button type="button" onClick={addLegalLink}>
                {text("Legal link")}</button>
              <button type="button" onClick={() => addLayoutElement('row')}>
                {text("Row")}</button>
              <button type="button" onClick={() => addLayoutElement('column')}>
                {text("Column")}</button>
            </div>
          )}
        </div>
      </div>
      <div className="editor-elements__list">
        {getNormalizedElementOrder().map(function renderFooterElement(key) {
          const layoutElement = getPluginLayoutElement(mergedData, key);
          if (layoutElement) {
            return (
              <div className="editor-element-group" key={key}>
                {renderDraggableRow({
                  dragKey: `section:${key}`,
                  label: getPluginLayoutElementLabel(layoutElement),
                  target: { type: 'layout', id: layoutElement.id },
                  onDelete: () =>
                    updateData(
                      removePluginLayoutElement(
                        mergedData,
                        key,
                        getDefaultElementOrder(mergedData)
                      )
                    ),
                  onMove: (from) =>
                    moveElement(from.replace('section:', ''), key),
                })}
                {layoutElement.type !== 'separator' && (
                  <div
                    className={`editor-element-group__children plugin-layout-slots${
                      dropTargetKey === `section:${key}`
                        ? ' plugin-layout-slots--drop-target'
                        : ''
                    }`}
                    onDragOver={(event) => {
                      if (!draggedElementKey) return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = 'move';
                    }}
                    onDragEnter={() => setDropTargetKey(`section:${key}`)}
                    onDrop={(event) => {
                      event.preventDefault();
                      const from =
                        event.dataTransfer.getData('text/plain') ||
                        draggedElementKey;
                      if (from) moveElement(from.replace('section:', ''), key);
                      setDraggedElementKey(null);
                      setDropTargetKey(null);
                    }}
                  >
                    {layoutElement.children.length > 0 ? (
                      layoutElement.children.map(renderFooterElement)
                    ) : (
                      <div className="plugin-layout-slots__empty">
                        {text("Drag an element here")}</div>
                    )}
                  </div>
                )}
              </div>
            );
          }
          if (key === 'brand') {
            return (
              <div className="editor-element-group" key="brand">
                {renderDraggableRow({
                  dragKey: 'section:brand',
                  label: 'Brand',
                  target: hasBrandName
                    ? { type: 'brandName' }
                    : hasDescription
                      ? { type: 'description' }
                      : { type: 'logo' },
                  onMove: (from) => moveElement(from.replace('section:', ''), 'brand'),
                })}
                <div className="editor-element-group__children">
                  {getNormalizedBrandOrder().map((brandKey) =>
                    renderDraggableRow({
                      dragKey: `brand:${brandKey}`,
                      label: brandKey === 'logo'
                        ? 'Logo image'
                        : brandKey === 'brandName'
                          ? 'Brand name'
                          : 'Description',
                      textContent: brandKey === 'brandName'
                        ? mergedData.logo_text
                        : brandKey === 'description'
                          ? mergedData.tagline
                          : undefined,
                      target: brandKey === 'logo'
                        ? { type: 'logo' }
                        : brandKey === 'brandName'
                          ? { type: 'brandName' }
                          : { type: 'description' },
                      onDelete: brandKey === 'logo'
                        ? removeLogoImage
                        : brandKey === 'brandName'
                          ? removeBrandName
                          : removeDescription,
                      onMove: (from) => moveBrandElement(from.replace('brand:', ''), brandKey),
                    })
                  )}
                </div>
              </div>
            );
          }
          if (key === 'links') {
            return (
              <div className="editor-element-group" key="links">
                {renderDraggableRow({
                  dragKey: 'section:links',
                  label: 'Link list',
                  target: linkColumns.length
                    ? { type: 'links', index: 0 }
                    : { type: 'elements' },
                  onDelete: removeLinkList,
                  onMove: (from) => moveElement(from.replace('section:', ''), 'links'),
                })}
                <div className="editor-element-group__children">
                  {linkColumns.map((column: Record<string, any>, index: number) => {
                    const links = Array.isArray(column.links) ? column.links : [];
                    return (
                      <div className="editor-element-group" key={`link-column:${index}`}>
                        {renderDraggableRow({
                          dragKey: `link-column:${index}`,
                          label: 'Link column',
                          textContent: column.title,
                          target: { type: 'links', index },
                          onDelete: () => removeLinkColumn(index),
                          onMove: (from) => moveLinkColumn(Number(from.replace('link-column:', '')), index),
                        })}
                        <div className="editor-element-group__children">
                          {links.map((link: Record<string, any>, linkIndex: number) =>
                            renderDraggableRow({
                              dragKey: `link-item:${index}:${linkIndex}`,
                              label: 'Link',
                              textContent: link.label,
                              target: { type: 'links', index, linkIndex },
                              onDelete: () => removeLink(index, linkIndex),
                              onMove: (from) => {
                                const [prefix, fromColumn, fromLink] = from.split(':');
                                if (prefix !== 'link-item' || Number(fromColumn) !== index) return;
                                moveLink(index, Number(fromLink), linkIndex);
                              },
                            })
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          }
          if (key === 'legal') {
            return (
              <div className="editor-element-group" key="legal">
                {renderDraggableRow({
                  dragKey: 'section:legal',
                  label: 'Copyright and legal links',
                  target: mergedData.copyright_text?.trim()
                    ? { type: 'legal', item: 'copyright' }
                    : legalLinks.length
                      ? { type: 'legal', item: 'link', index: 0 }
                      : { type: 'elements' },
                  onDelete: removeLegal,
                  onMove: (from) => moveElement(from.replace('section:', ''), 'legal'),
                })}
                <div className="editor-element-group__children">
                  {getNormalizedLegalOrder().map((legalKey) => {
                    const isCopyright = legalKey === 'copyright';
                    const index = Number(legalKey.replace('link:', ''));
                    return renderDraggableRow({
                      dragKey: `legal:${legalKey}`,
                      label: isCopyright
                        ? 'Copyright'
                        : 'Legal link',
                      textContent: isCopyright
                        ? mergedData.copyright_text
                        : legalLinks[index]?.label,
                      target: isCopyright
                        ? { type: 'legal', item: 'copyright' }
                        : { type: 'legal', item: 'link', index },
                      onDelete: isCopyright
                        ? () => updateData({ copyright_text: '' })
                        : () => removeLegalLink(index),
                      onMove: (from) =>
                        moveLegalElement(from.replace('legal:', ''), legalKey),
                    });
                  })}
                </div>
              </div>
            );
          }
          if (key === 'separator') {
            return renderDraggableRow({
              dragKey: 'section:separator',
              label: 'Separator',
              target: { type: 'separator' },
              onDelete: removeSeparator,
              onMove: (from) =>
                moveElement(from.replace('section:', ''), 'separator'),
            });
          }
          if (key === 'social') {
            return (
              <div className="editor-element-group" key="social">
                {renderDraggableRow({
                  dragKey: 'section:social',
                  label: 'Social links',
                  textContent: mergedData.social_title,
                  target: socialLinks.length
                    ? { type: 'social', index: 0 }
                    : { type: 'social' },
                  onDelete: removeSocial,
                  onMove: (from) => moveElement(from.replace('section:', ''), 'social'),
                })}
                <div className="editor-element-group__children">
                  {socialLinks.map((link: Record<string, any>, index: number) =>
                    renderDraggableRow({
                      dragKey: `social-link:${index}`,
                      label: 'Social link',
                      textContent: link.platform,
                      target: { type: 'social', index },
                      onDelete: () => removeSocialLink(index),
                      onMove: (from) =>
                        moveSocialLink(Number(from.replace('social-link:', '')), index),
                    })
                  )}
                </div>
              </div>
            );
          }
          const config = key === 'social'
            ? { label: 'Social links', target: { type: 'social' } as FooterEditorTarget, remove: removeSocial }
            : key === 'newsletter'
              ? { label: 'Newsletter', target: { type: 'newsletter' } as FooterEditorTarget, remove: removeNewsletter }
              : { label: 'Copyright and legal links', target: { type: 'legal' } as FooterEditorTarget, remove: removeLegal };
          return renderDraggableRow({
            dragKey: `section:${key}`,
            label: config.label,
            textContent:
              key === 'newsletter'
                ? mergedData.newsletter_title
                : key === 'social'
                  ? mergedData.social_title
                  : undefined,
            target: config.target,
            onDelete: config.remove,
            onMove: (from) => moveElement(from.replace('section:', ''), key),
          });
        })}
      </div>
    </div>
  );

  let title = 'General settings';
  let content = (
    <>
      <AdvancedToggle
        isSelected={showAdvanced}
        onChange={setShowAdvanced}
        controls="footer-settings-panel"
      />
      <div id="footer-settings-panel">
        {showAdvanced ? (
          <>
            <div className="editor-section-label">{text("Advanced")}</div>
            <PageVisibilityToggle
              element="footer"
              hidden={hiddenOnPage}
              onChange={onHiddenOnPageChange}
            />
            {renderForm('footer-advanced', FOOTER_ADVANCED_FIELDS)}
          </>
        ) : (
          <>
            <div className="editor-style-presets">
              <div className="editor-style-presets-heading">{text("Preset styles")}</div>
              <div className="editor-style-preset-grid">
                {FOOTER_STYLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`editor-style-preset ${selectedPresetId === preset.id ? 'editor-style-preset--active' : ''}`}
                    onClick={() => applyPreset(preset)}
                  >
                    <span className="editor-style-preset-label">
                      {text(preset.label)}
                    </span>
                    <span className="editor-style-preset-description">
                      {text(preset.description)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <div className="editor-section-label">{text("Basics")}</div>
            {renderForm('footer-basic', basicFields)}
          </>
        )}
      </div>
    </>
  );

  if (target.type === 'elements') {
    content = elements;
  } else if (target.type === 'layout') {
    const layoutElement = getPluginLayoutElement(
      mergedData,
      `layout:${target.id}`
    );
    title = layoutElement?.type === 'row' ? 'Footer row' : 'Footer column';
    content = layoutElement?.type === 'row' ? (
      <div className="editor-panel-flat">
        <label className="form-field">
          <span>{text("Columns")}</span>
          <select
            className="ui-field-input"
            value={layoutElement.columns || 0}
            onChange={(event) =>
              updateLayoutElement(layoutElement.id, {
                columns: Number(event.target.value),
              })
            }
          >
            <option value={0}>{text("Automatic")}</option>
            <option value={2}>{text("2 columns")}</option>
            <option value={3}>{text("3 columns")}</option>
            <option value={4}>{text("4 columns")}</option>
          </select>
        </label>
        <label className="form-field">
          <span>{text("Horizontal alignment")}</span>
          <select
            className="ui-field-input"
            value={layoutElement.justify || 'stretch'}
            onChange={(event) =>
              updateLayoutElement(layoutElement.id, {
                justify: event.target.value,
              })
            }
          >
            <option value="stretch">{text("Fill columns")}</option>
            <option value="start">{text("Left")}</option>
            <option value="center">{text("Center")}</option>
            <option value="end">{text("Right")}</option>
            <option value="space-between">{text("Justified")}</option>
          </select>
        </label>
        <p className="form-field-description">
          {text("Drag three footer elements into this row, choose 3 columns, then use Justified to place them at the left, center, and right.")}</p>
      </div>
    ) : (
      <p>{text("Drag footer elements into this column from the Elements list.")}</p>
    );
  } else if (target.type === 'links') {
    const columnIndex = Math.min(
      Math.max(target.index ?? 0, 0),
      Math.max(linkColumns.length - 1, 0)
    );
    const column = linkColumns[columnIndex] || {};
    const links = Array.isArray(column.links) ? column.links : [];
    if (typeof target.linkIndex === 'number' && links.length > 0) {
      const linkIndex = Math.min(
        Math.max(target.linkIndex, 0),
        links.length - 1
      );
      title = text('Link {number}', { number: linkIndex + 1 });
      content = (
        <>
          <DynamicForm
            key={`footer-link-${columnIndex}-${linkIndex}`}
            schema={getFooterLinkSchema(plugin)}
            uiConfig={getFooterLinkUiConfig(plugin)}
            data={links[linkIndex] || {}}
            onChange={(nextLink) => updateLink(columnIndex, linkIndex, nextLink)}
          />
          <div className="editor-section-label">{text("Shared link hover")}</div>
          {renderForm('footer-link-hover', [
            'link_hover_effect',
            'link_hover_color',
          ])}
        </>
      );
    } else if (linkColumns.length > 0) {
      title = text('Link column {number}', { number: columnIndex + 1 });
      content = (
        <DynamicForm
          key={`footer-link-column-${columnIndex}`}
          schema={getFooterLinkColumnSchema(plugin)}
          uiConfig={getFooterLinkColumnUiConfig(plugin)}
          data={{
            ...column,
            title_color:
              column.title_color ||
              mergedData.heading_color ||
              themeColors.text ||
              '#1e293b',
          }}
          onChange={(nextColumn) => updateLinkColumn(columnIndex, nextColumn)}
        />
      );
    } else {
      content = elements;
    }
  } else if (target.type === 'social') {
    const sharedSocialFields = [
      'social_style',
      'social_icon_size',
      'social_icon_style',
      'social_icon_color',
      'social_icon_hover_color',
    ];
    if (typeof target.index === 'number' && socialLinks.length > 0) {
      const socialLinkIndex = Math.min(
        Math.max(target.index, 0),
        socialLinks.length - 1
      );
      title = text('Social link {number}', { number: socialLinkIndex + 1 });
      content = (
        <>
          <DynamicForm
            key={`footer-social-link-${socialLinkIndex}`}
            schema={getFooterSocialLinkSchema(plugin)}
            uiConfig={getFooterSocialLinkUiConfig(plugin)}
            data={socialLinks[socialLinkIndex] || {}}
            onChange={(nextLink) => updateSocialLink(socialLinkIndex, nextLink)}
          />
          <div className="editor-section-label">{text("Shared social appearance")}</div>
          {renderForm('footer-social-appearance', sharedSocialFields)}
        </>
      );
    } else {
      title = 'Social links';
      content = renderForm('footer-social-settings', [
        'social_title',
        ...sharedSocialFields,
      ]);
    }
  } else if (target.type === 'legal') {
    if (target.item === 'link' && legalLinks.length > 0) {
      const legalLinkIndex = Math.min(
        Math.max(target.index ?? 0, 0),
        legalLinks.length - 1
      );
      title = text('Legal link {number}', { number: legalLinkIndex + 1 });
      content = (
        <>
          <DynamicForm
            key={`footer-legal-link-${legalLinkIndex}`}
            schema={getFooterLegalLinkSchema(plugin)}
            uiConfig={getFooterLegalLinkUiConfig(plugin)}
            data={legalLinks[legalLinkIndex] || {}}
            onChange={(nextLink) => updateLegalLink(legalLinkIndex, nextLink)}
          />
          <div className="editor-section-label">{text("Shared link hover")}</div>
          {renderForm('footer-legal-link-hover', [
            'link_hover_effect',
            'link_hover_color',
          ])}
        </>
      );
    } else {
      title = 'Copyright';
      content = renderForm('footer-copyright', ['copyright_text']);
    }
  } else if (target.type === 'separator') {
    title = 'Separator';
    content = renderForm('footer-separator', ['divider_color']);
  } else if (target.type !== 'general') {
    const sectionMap: Record<
      'brandName' | 'description' | 'logo' | 'newsletter',
      { title: string; fields: string[] }
    > = {
      brandName: {
        title: 'Brand name',
        fields: FOOTER_BRAND_NAME_FIELDS,
      },
      description: {
        title: 'Description',
        fields: FOOTER_DESCRIPTION_FIELDS,
      },
      logo: { title: 'Logo image', fields: FOOTER_LOGO_FIELDS },
      newsletter: { title: 'Newsletter', fields: FOOTER_NEWSLETTER_FIELDS },
    };
    const section = sectionMap[target.type];
    title = section.title;
    content = renderForm(`footer-${target.type}`, section.fields);
  }

  return (
    <>
      <div
        className="editor-tabs"
        role="tablist"
        aria-label={text("Footer editor sections")}
      >
        <button
          type="button"
          className={
            target.type === 'general'
              ? 'editor-tab editor-tab--active'
              : 'editor-tab'
          }
          onClick={() => onTargetChange({ type: 'general' })}
        >
          {text("General")}</button>
        <button
          type="button"
          className={
            target.type !== 'general'
              ? 'editor-tab editor-tab--active'
              : 'editor-tab'
          }
          onClick={() => onTargetChange({ type: 'elements' })}
        >
          {text("Elements")}</button>
      </div>
      {target.type !== 'general' && target.type !== 'elements' && (
        <div className="editor-section-title">{text(title)}</div>
      )}
      <div>{content}</div>
      <div className="editor-actions">
        <button
          type="button"
          className="ui-button ui-button--primary"
          disabled={saving}
          onClick={onSave}
        >
          {saving ? text("Saving...") : text("Save Page")}
        </button>
      </div>
    </>
  );
}
