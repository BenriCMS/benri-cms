import { translateSampleText } from '../../../../utils/sampleContent';
import { useI18n } from "../../../../i18n";
import { useState } from 'react';
import type { Plugin } from '../../../../api/client';
import type { HeroEditorTarget } from '../../LayoutCanvas';
import DynamicForm from '../../../form/DynamicForm';
import {
  HERO_ADVANCED_FIELDS,
  HERO_BASIC_FIELDS,
  HERO_DESCRIPTION_FIELDS,
  HERO_EYEBROW_FIELDS,
  HERO_ICON_FIELDS,
  HERO_IMAGE_FIELDS,
  HERO_PRIMARY_CTA_FIELDS,
  HERO_SECONDARY_CTA_FIELDS,
  HERO_SUBTITLE_FIELDS,
  HERO_TITLE_FIELDS,
} from '../fieldSets';
import AdvancedToggle from '../AdvancedToggle';
import PluginElementTree from '../PluginElementTree';
import {
  addPluginLayoutElement,
  getPluginLayoutElement,
  getPluginLayoutElementLabel,
  normalizeOrderWithPluginLayouts,
  movePluginElement,
  removePluginLayoutElement,
  type PluginLayoutElementType,
} from '../layoutElements';
import {
  getDefaultsFromSchema,
  pickSchemaFields,
  pickUiFields,
} from '../schemaUtils';

interface HeroSettingsEditorProps {
  plugin: Plugin;
  data: Record<string, any>;
  target: HeroEditorTarget;
  onTargetChange: (target: HeroEditorTarget) => void;
  parentLabel?: string;
  onParentSelect?: () => void;
  onChange: (data: Record<string, any>) => void;
  onDelete: () => void;
}

export default function HeroSettingsEditor({
  plugin,
  data,
  target,
  onTargetChange,
  parentLabel,
  onParentSelect,
  onChange,
  onDelete,
}: HeroSettingsEditorProps) {
  const { text, language } = useI18n();
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [showAdvancedGeneralSettings, setShowAdvancedGeneralSettings] =
    useState(false);
  const [draggedHeroElementKey, setDraggedHeroElementKey] = useState<
    string | null
  >(null);
  const [dragOverHeroElementKey, setDragOverHeroElementKey] = useState<
    string | null
  >(null);
  const mergedData: Record<string, any> = {
    ...getDefaultsFromSchema(plugin.schema, language),
    ...data,
    background_focus_x: data.background_focus_x ?? (data.background_position === 'left' ? 0 : data.background_position === 'right' ? 100 : 50),
    background_focus_y: data.background_focus_y ?? (data.background_position === 'top' ? 0 : data.background_position === 'bottom' ? 100 : 50),
  };
  const updateData = (nextData: Record<string, any>) =>
    onChange({ ...mergedData, ...nextData });
  const renderForm = (key: string, fields: string[]) => (
    <DynamicForm
      key={key}
      schema={pickSchemaFields(plugin.schema, fields)}
      uiConfig={pickUiFields(plugin.ui_config, fields)}
      data={mergedData}
      onChange={updateData}
    />
  );

  const getDefaultElementOrder = (sourceData: Record<string, any>) => {
    const order: string[] = [];
    if (sourceData.image_enabled || sourceData.image_url?.trim())
      order.push('image');
    if (sourceData.icon?.trim()) order.push('icon');
    if (sourceData.eyebrow?.trim()) order.push('eyebrow');
    if (sourceData.subtitle?.trim()) order.push('tagline');
    if (sourceData.title?.trim()) order.push('heading');
    if (sourceData.description?.trim()) order.push('text');
    if (sourceData.primary_button_text?.trim()) order.push('button:primary');
    if (sourceData.secondary_button_text?.trim())
      order.push('button:secondary');
    return order;
  };

  const getNormalizedElementOrder = (
    sourceData: Record<string, any> = mergedData
  ) => {
    return normalizeOrderWithPluginLayouts(
      sourceData,
      getDefaultElementOrder(sourceData)
    );
  };

  const moveHeroElement = (fromKey: string, toKey: string) => {
    updateData(
      movePluginElement(
        mergedData,
        fromKey,
        toKey,
        getDefaultElementOrder(mergedData)
      )
    );
  };

  const getElementLabel = (key: string) => {
    const layoutElement = getPluginLayoutElement(mergedData, key);
    if (layoutElement) return getPluginLayoutElementLabel(layoutElement);
    if (key === 'image') return 'Image';
    if (key === 'icon') return 'Icon';
    if (key === 'eyebrow') return 'Eyebrow';
    if (key === 'tagline') return 'Tagline';
    if (key === 'heading') return 'Heading';
    if (key === 'text') return 'Text';
    return 'Button';
  };

  const getElementTextContent = (key: string) => {
    if (key === 'eyebrow') return mergedData.eyebrow;
    if (key === 'tagline') return mergedData.subtitle;
    if (key === 'heading') return mergedData.title;
    if (key === 'text') return mergedData.description;
    if (key === 'button:primary') return mergedData.primary_button_text;
    if (key === 'button:secondary') return mergedData.secondary_button_text;
    return undefined;
  };

  const editElementByKey = (key: string) => {
    if (getPluginLayoutElement(mergedData, key)) return;
    if (key === 'image') onTargetChange({ type: 'image' });
    else if (key === 'icon') onTargetChange({ type: 'icon' });
    else if (key === 'eyebrow') onTargetChange({ type: 'eyebrow' });
    else if (key === 'tagline') onTargetChange({ type: 'subtitle' });
    else if (key === 'heading') onTargetChange({ type: 'title' });
    else if (key === 'text') onTargetChange({ type: 'description' });
    else if (key === 'button:primary')
      onTargetChange({ type: 'cta', variant: 'primary' });
    else if (key === 'button:secondary')
      onTargetChange({ type: 'cta', variant: 'secondary' });
  };

  const deleteElementByKey = (key: string) => {
    if (getPluginLayoutElement(mergedData, key)) {
      updateData(
        removePluginLayoutElement(
          mergedData,
          key,
          getDefaultElementOrder(mergedData)
        )
      );
      return;
    }
    const nextOrder = getNormalizedElementOrder().filter(
      (elementKey) => elementKey !== key
    );
    if (key === 'image')
      updateData({
        image_enabled: false,
        image_url: '',
        image_alt: '',
        element_order: nextOrder,
      });
    else if (key === 'icon')
      updateData({ icon: '', element_order: nextOrder });
    else if (key === 'eyebrow')
      updateData({ eyebrow: '', element_order: nextOrder });
    else if (key === 'tagline')
      updateData({ subtitle: '', element_order: nextOrder });
    else if (key === 'heading')
      updateData({ title: '', element_order: nextOrder });
    else if (key === 'text')
      updateData({ description: '', element_order: nextOrder });
    else if (key === 'button:primary') {
      updateData({
        primary_button_text: '',
        primary_button_url: '',
        element_order: nextOrder,
      });
    } else if (key === 'button:secondary') {
      updateData({
        secondary_button_text: '',
        secondary_button_url: '',
        element_order: nextOrder,
      });
    }
    onTargetChange({ type: 'elements' });
  };

  const finishAdd = (nextData: Record<string, any>, nextKey: string) => {
    updateData({
      ...nextData,
      element_order: [
        ...getNormalizedElementOrder({ ...mergedData, ...nextData }),
        nextKey,
      ].filter((key, index, order) => order.indexOf(key) === index),
    });
    setAddMenuOpen(false);
    editElementByKey(nextKey);
  };

  const addImage = () =>
    finishAdd(
      {
        image_enabled: true,
        image_alt: '',
      },
      'image'
    );
  const addIcon = () => finishAdd({ icon: '★' }, 'icon');
  const addEyebrow = () => finishAdd({ eyebrow: translateSampleText("New eyebrow", language) }, 'eyebrow');
  const addTagline = () => finishAdd({ subtitle: translateSampleText("New tagline", language) }, 'tagline');
  const addHeading = () => finishAdd({ title: translateSampleText("New heading", language) }, 'heading');
  const addText = () => finishAdd({ description: translateSampleText("New text", language) }, 'text');
  const addButton = () => {
    if (!mergedData.primary_button_text?.trim()) {
      finishAdd(
        { primary_button_text: translateSampleText("Get started", language), primary_button_url: '#' },
        'button:primary'
      );
      return;
    }
    finishAdd(
      { secondary_button_text: translateSampleText("Learn more", language), secondary_button_url: '#' },
      'button:secondary'
    );
  };
  const addLayoutElement = (type: PluginLayoutElementType) => {
    updateData(
      addPluginLayoutElement(
        mergedData,
        type,
        getDefaultElementOrder(mergedData)
      )
    );
    setAddMenuOpen(false);
  };

  const canAddButton =
    !mergedData.primary_button_text?.trim() ||
    !mergedData.secondary_button_text?.trim();
  const heroElementItems = new Map(
    getDefaultElementOrder(mergedData).map((key) => [
      key,
      {
        key,
        label: getElementLabel(key),
        textContent: getElementTextContent(key),
        onEdit: () => editElementByKey(key),
        onDelete: () => deleteElementByKey(key),
      },
    ])
  );

  let editorTitle = 'General settings';
  let editorContent = (
    <>
      <AdvancedToggle
        isSelected={showAdvancedGeneralSettings}
        onChange={setShowAdvancedGeneralSettings}
        controls="hero-settings-panel"
      />
      <div id="hero-settings-panel">
        <div className="editor-section-label">
          {showAdvancedGeneralSettings ? text("Advanced") : text("Basics")}
        </div>
        {renderForm(
          showAdvancedGeneralSettings ? 'hero-advanced' : 'hero-basics',
          showAdvancedGeneralSettings
            ? HERO_ADVANCED_FIELDS
            : HERO_BASIC_FIELDS
        )}
      </div>
    </>
  );

  if (target.type === 'elements') {
    editorTitle = 'Elements';
    editorContent = (
      <div className="editor-elements">
        <div className="editor-elements__header">
          <span>{text("Sections")}</span>
          <div className="editor-elements__add-wrap">
            <button
              type="button"
              className="editor-elements__add"
              onClick={() => setAddMenuOpen((open) => !open)}
              aria-label={text("Add hero element")}
              aria-expanded={addMenuOpen}
              title={text("Add hero element")}
            >
              +
            </button>
            {addMenuOpen && (
              <div className="editor-elements__add-menu">
                {!mergedData.image_enabled && !mergedData.image_url?.trim() && (
                  <button type="button" onClick={addImage}>
                    {text("Image")}</button>
                )}
                {!mergedData.icon?.trim() && (
                  <button type="button" onClick={addIcon}>
                    {text("Icon")}</button>
                )}
                {!mergedData.eyebrow?.trim() && (
                  <button type="button" onClick={addEyebrow}>
                    {text("Eyebrow")}</button>
                )}
                {!mergedData.subtitle?.trim() && (
                  <button type="button" onClick={addTagline}>
                    {text("Tagline")}</button>
                )}
                {!mergedData.title?.trim() && (
                  <button type="button" onClick={addHeading}>
                    {text("Heading")}</button>
                )}
                {!mergedData.description?.trim() && (
                  <button type="button" onClick={addText}>
                    {text("Text")}</button>
                )}
                {canAddButton && (
                  <button type="button" onClick={addButton}>
                    {text("Button")}</button>
                )}
                <button type="button" onClick={() => addLayoutElement('row')}>
                  {text("Row")}</button>
                <button type="button" onClick={() => addLayoutElement('column')}>
                  {text("Column")}</button>
                <button type="button" onClick={() => addLayoutElement('separator')}>
                  {text("Separator")}</button>
              </div>
            )}
          </div>
        </div>
        <div className="editor-elements__list">
          <PluginElementTree
            data={mergedData}
            order={getNormalizedElementOrder()}
            items={heroElementItems}
            draggedKey={draggedHeroElementKey}
            dropTargetKey={dragOverHeroElementKey}
            onDraggedKeyChange={setDraggedHeroElementKey}
            onDropTargetKeyChange={setDragOverHeroElementKey}
            onMove={moveHeroElement}
            onDeleteLayout={deleteElementByKey}
          />
        </div>
      </div>
    );
  } else if (target.type === 'image') {
    editorTitle = 'Image';
    editorContent = renderForm('hero-image', HERO_IMAGE_FIELDS);
  } else if (target.type === 'icon') {
    editorTitle = 'Icon';
    editorContent = renderForm('hero-icon', HERO_ICON_FIELDS);
  } else if (target.type === 'eyebrow') {
    editorTitle = 'Eyebrow';
    editorContent = renderForm('hero-eyebrow', HERO_EYEBROW_FIELDS);
  } else if (target.type === 'title') {
    editorTitle = 'Heading';
    editorContent = renderForm('hero-title', HERO_TITLE_FIELDS);
  } else if (target.type === 'subtitle') {
    editorTitle = 'Tagline';
    editorContent = renderForm('hero-subtitle', HERO_SUBTITLE_FIELDS);
  } else if (target.type === 'description') {
    editorTitle = 'Description';
    editorContent = renderForm('hero-description', HERO_DESCRIPTION_FIELDS);
  } else if (target.type === 'cta') {
    const isPrimary = target.variant === 'primary';
    editorTitle = isPrimary ? 'Primary button' : 'Secondary button';
    editorContent = renderForm(
      `hero-${target.variant}-button`,
      isPrimary ? HERO_PRIMARY_CTA_FIELDS : HERO_SECONDARY_CTA_FIELDS
    );
  }

  return (
    <div className="block-editor block-editor--sectioned">
      <div className="block-editor-header">
        <div className="block-editor-breadcrumb">
          {parentLabel && onParentSelect && (
            <>
              <button
                type="button"
                className="page-part-editor-breadcrumb-link"
                onClick={onParentSelect}
              >
                {parentLabel}
              </button>
              <span
                className="page-part-editor-breadcrumb-separator"
                aria-hidden="true"
              >
                /
              </span>
            </>
          )}
          {target.type !== 'general' && target.type !== 'elements' ? (
            <>
              <button
                type="button"
                className="page-part-editor-breadcrumb-link"
                onClick={() => onTargetChange({ type: 'elements' })}
              >
                {text("Hero section")}</button>
              <span
                className="page-part-editor-breadcrumb-separator"
                aria-hidden="true"
              >
                /
              </span>
              <span className="block-editor-title" aria-current="page">
                {text(editorTitle)}
              </span>
            </>
          ) : (
            <span className="block-editor-title" aria-current="page">
              {text("Hero section")}</span>
          )}
        </div>
      </div>

      <div
        className="editor-tabs"
        role="tablist"
        aria-label={text("Hero editor sections")}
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
            target.type === 'elements'
              ? 'editor-tab editor-tab--active'
              : 'editor-tab'
          }
          onClick={() => onTargetChange({ type: 'elements' })}
        >
          {text("Elements")}</button>
      </div>

      {target.type !== 'general' && target.type !== 'elements' && (
        <div className="editor-section-title">{text(editorTitle)}</div>
      )}
      <div
        className={
          target.type === 'elements'
            ? 'editor-elements-panel'
            : 'editor-panel-flat editor-panel--card'
        }
      >
        {editorContent}
      </div>
      {target.type === 'general' && (
        <div className="block-editor-danger-zone">
          <button onClick={onDelete} className="ui-button ui-button--danger ui-button--sm">
            {text("Remove whole section")}</button>
        </div>
      )}
    </div>
  );
}
