import { localizeSampleSchema, translateSampleText } from '../../../../utils/sampleContent';
import { useI18n } from "../../../../i18n";
import { useState } from 'react';
import type { Plugin } from '../../../../api/client';
import type { CtaSectionEditorTarget } from '../../LayoutCanvas';
import DynamicForm from '../../../form/DynamicForm';
import AdvancedToggle from '../AdvancedToggle';
import {
  CTA_SECTION_BADGE_FIELDS,
  CTA_SECTION_ADVANCED_FIELDS,
  CTA_SECTION_BASIC_FIELDS,
  CTA_SECTION_BUTTON_ADVANCED_FIELDS,
  CTA_SECTION_BUTTON_BASIC_FIELDS,
  CTA_SECTION_BUTTON_PRESET_VALUES,
  CTA_SECTION_DESCRIPTION_FIELDS,
  CTA_SECTION_EYEBROW_FIELDS,
  CTA_SECTION_HEADLINE_FIELDS,
  CTA_SECTION_IMAGE_FIELDS,
  CTA_SECTION_VIDEO_FIELDS,
  type CtaSectionButtonPreset,
} from '../fieldSets';
import PluginElementTree from '../PluginElementTree';
import {
  addPluginLayoutElement,
  getPluginLayoutElement,
  getPluginLayoutElementLabel,
  normalizeOrderWithPluginLayouts,
  movePluginElement,
  removePluginLayoutElement,
} from '../layoutElements';
import {
  getDefaultsFromSchema,
  pickSchemaFields,
  pickUiFields,
} from '../schemaUtils';
import { getCtaSplitPositionFromOrder } from '../ctaSectionLayout';

interface CtaSectionSettingsEditorProps {
  plugin: Plugin;
  data: Record<string, any>;
  target: CtaSectionEditorTarget;
  onTargetChange: (target: CtaSectionEditorTarget) => void;
  parentLabel?: string;
  onParentSelect?: () => void;
  onChange: (data: Record<string, any>) => void;
  onDelete: () => void;
}

export default function CtaSectionSettingsEditor({
  plugin,
  data,
  target,
  onTargetChange,
  parentLabel,
  onParentSelect,
  onChange,
  onDelete,
}: CtaSectionSettingsEditorProps) {
  const { text, language } = useI18n();
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showAdvancedGeneralSettings, setShowAdvancedGeneralSettings] =
    useState(false);
  const [showAdvancedButtonSettings, setShowAdvancedButtonSettings] =
    useState(false);
  const [draggedCtaElementKey, setDraggedCtaElementKey] = useState<
    string | null
  >(null);
  const [dragOverCtaElementKey, setDragOverCtaElementKey] = useState<
    string | null
  >(null);
  const mergedData = { ...getDefaultsFromSchema(plugin.schema, language), ...data };
  const buttons = Array.isArray(mergedData.buttons) ? mergedData.buttons : [];
  const activeMediaType = mergedData.split_media_type ||
    (mergedData.split_image?.trim() ? 'image' : 'video');
  const hasActiveMedia = activeMediaType === 'image'
    ? Boolean(mergedData.split_image?.trim())
    : Boolean(mergedData.split_video_url?.trim());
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
  const updateButton = (index: number, button: Record<string, any>) => {
    const nextButtons = [...buttons];
    nextButtons[index] = button;
    updateData({ buttons: nextButtons });
  };
  const addButton = () => {
    const defaultButton = plugin.ui_config?.fields?.buttons?.defaultItem || {
      text: translateSampleText("Get Started", language),
      url: '#',
      style: 'solid',
      size: 'md',
      icon: '',
      icon_position: 'right',
      icon_left: '',
      icon_right: '',
      new_tab: false,
      ...CTA_SECTION_BUTTON_PRESET_VALUES.solid,
    };
    const nextButtons = [...buttons, localizeSampleSchema({ ...plugin.schema?.properties?.buttons?.items, default: defaultButton }, language).default];
    updateData({
      buttons: nextButtons,
      element_order: [...getNormalizedElementOrder(), `button:${buttons.length}`],
    });
    onTargetChange({ type: 'button', index: nextButtons.length - 1 });
  };
  const chooseMedia = (type: 'image' | 'video') => {
    const otherKey = type === 'image' ? 'video' : 'image';
    updateData({
      layout: 'split',
      split_media_type: type,
      element_order: getNormalizedElementOrder().filter(
        (key) => key !== otherKey
      ),
    });
    onTargetChange({ type });
  };
  const getDefaultElementOrder = (sourceData: Record<string, any>) => {
    const sourceButtons = Array.isArray(sourceData.buttons)
      ? sourceData.buttons
      : [];
    const order: string[] = [];
    if (
      sourceData.badge_text?.trim() ||
      sourceData.badge_icon ||
      sourceData.badge_icon_left ||
      sourceData.badge_icon_right
    ) order.push('badge');
    if (sourceData.eyebrow?.trim()) order.push('eyebrow');
    if (sourceData.headline?.trim()) order.push('headline');
    if (sourceData.description?.trim()) order.push('description');
    sourceButtons.forEach((button: any, index: number) => {
      if (button?.text?.trim()) order.push(`button:${index}`);
    });
    const mediaType = sourceData.split_media_type ||
      (sourceData.split_image?.trim() ? 'image' : 'video');
    if (sourceData.layout === 'split' && mediaType === 'image' && sourceData.split_image?.trim())
      order.push('image');
    if (sourceData.layout === 'split' && mediaType === 'video' && sourceData.split_video_url?.trim())
      order.push('video');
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

  const moveCtaElement = (fromKey: string, toKey: string) => {
    const movedData = movePluginElement(
      mergedData,
      fromKey,
      toKey,
      getDefaultElementOrder(mergedData)
    );
    const mediaKey = activeMediaType === 'image' ? 'image' : 'video';
    const movedOrder = Array.isArray(movedData.element_order)
      ? movedData.element_order
      : getNormalizedElementOrder();
    const mediaMoved = fromKey === mediaKey || toKey === mediaKey;

    updateData({
      ...movedData,
      ...(mediaMoved
        ? {
            split_position: getCtaSplitPositionFromOrder(
              movedOrder,
              mediaKey
            ),
          }
        : {}),
    });
  };

  const getOrderAfterDeletingButton = (buttonIndexToDelete: number) =>
    getNormalizedElementOrder()
      .map((key) => {
        if (!key.startsWith('button:')) return key;
        const index = Number(key.replace('button:', ''));
        if (!Number.isFinite(index) || index === buttonIndexToDelete)
          return null;
        return index > buttonIndexToDelete ? `button:${index - 1}` : key;
      })
      .filter(Boolean) as string[];

  const elementRows: Array<{
    key: string;
    label: string;
    textContent?: unknown;
    target?: CtaSectionEditorTarget;
    onDelete: () => void;
  }> = getDefaultElementOrder(mergedData)
    .map((key) => {
      const layoutElement = getPluginLayoutElement(mergedData, key);
      if (layoutElement) {
        return {
          key,
          label: getPluginLayoutElementLabel(layoutElement),
          onDelete: () =>
            updateData(
              removePluginLayoutElement(
                mergedData,
                key,
                getDefaultElementOrder(mergedData)
              )
            ),
        };
      }
      if (key === 'badge') {
        return {
          key,
          label: 'Badge',
          textContent: mergedData.badge_text,
          target: { type: 'badge' } as CtaSectionEditorTarget,
          onDelete: () =>
            updateData({
              badge_text: '',
              badge_icon: '',
              badge_icon_left: '',
              badge_icon_right: '',
              element_order: getNormalizedElementOrder().filter(
                (elementKey) => elementKey !== key
              ),
            }),
        };
      }
      if (key === 'eyebrow') {
        return {
          key,
          label: 'Eyebrow',
          textContent: mergedData.eyebrow,
          target: { type: 'eyebrow' } as CtaSectionEditorTarget,
          onDelete: () =>
            updateData({
              eyebrow: '',
              element_order: getNormalizedElementOrder().filter(
                (elementKey) => elementKey !== key
              ),
            }),
        };
      }
      if (key === 'headline') {
        return {
          key,
          label: 'Heading',
          textContent: mergedData.headline,
          target: { type: 'headline' } as CtaSectionEditorTarget,
          onDelete: () =>
            updateData({
              headline: '',
              element_order: getNormalizedElementOrder().filter(
                (elementKey) => elementKey !== key
              ),
            }),
        };
      }
      if (key === 'description') {
        return {
          key,
          label: 'Description',
          textContent: mergedData.description,
          target: { type: 'description' } as CtaSectionEditorTarget,
          onDelete: () =>
            updateData({
              description: '',
              element_order: getNormalizedElementOrder().filter(
                (elementKey) => elementKey !== key
              ),
            }),
        };
      }
      if (key.startsWith('button:')) {
        const index = Number(key.replace('button:', ''));
        const button = buttons[index];
        if (!button) return null;
        return {
          key,
          label: 'Button',
          textContent: button.text,
          target: { type: 'button', index } as CtaSectionEditorTarget,
          onDelete: () => {
            updateData({
              buttons: buttons.filter(
                (_: any, buttonIndex: number) => buttonIndex !== index
              ),
              element_order: getOrderAfterDeletingButton(index),
            });
            onTargetChange({ type: 'elements' });
          },
        };
      }
      if (key === 'image') {
        return {
          key,
          label: 'Image',
          target: { type: 'image' } as CtaSectionEditorTarget,
          onDelete: () =>
            updateData({
              split_image: '',
              split_image_alt: '',
              element_order: getNormalizedElementOrder().filter(
                (elementKey) => elementKey !== key
              ),
            }),
        };
      }
      if (key === 'video') {
        return {
          key,
          label: 'Video',
          target: { type: 'video' } as CtaSectionEditorTarget,
          onDelete: () =>
            updateData({
              split_video_url: '',
              split_video_title: '',
              element_order: getNormalizedElementOrder().filter(
                (elementKey) => elementKey !== key
              ),
            }),
        };
      }
      return null;
    })
    .filter(Boolean) as Array<{
    key: string;
    label: string;
    textContent?: unknown;
    target?: CtaSectionEditorTarget;
    onDelete: () => void;
  }>;

  const addOptions: Array<{
    key: string;
    label: string;
    target: CtaSectionEditorTarget;
    show: boolean;
    values?: Record<string, any>;
    add?: () => void;
  }> = [
    {
      key: 'badge',
      label: 'Badge',
      target: { type: 'badge' },
      show: !mergedData.badge_text,
      values: { badge_text: translateSampleText("New Feature", language), badge_icon_position: 'left' },
    },
    {
      key: 'eyebrow',
      label: 'Eyebrow text',
      target: { type: 'eyebrow' },
      show: !mergedData.eyebrow,
      values: { eyebrow: translateSampleText("Limited offer", language) },
    },
    {
      key: 'headline',
      label: 'Heading',
      target: { type: 'headline' },
      show: !mergedData.headline,
      values: { headline: translateSampleText("Ready to Get Started?", language) },
    },
    {
      key: 'description',
      label: 'Description',
      target: { type: 'description' },
      show: !mergedData.description,
      values: { description: translateSampleText("Add supporting text for your call to action.", language) },
    },
    {
      key: 'button',
      label: buttons.length === 0 ? 'Button' : 'Another button',
      target: { type: 'button', index: buttons.length },
      show: true,
      add: addButton,
    },
    {
      key: 'image',
      label: 'Image',
      target: { type: 'image' },
      show: activeMediaType !== 'image' || !mergedData.split_image?.trim(),
      add: () => chooseMedia('image'),
    },
    {
      key: 'video',
      label: 'Video',
      target: { type: 'video' },
      show: activeMediaType !== 'video' || !mergedData.split_video_url?.trim(),
      add: () => chooseMedia('video'),
    },
  ];

  const addElement = (option: (typeof addOptions)[number]) => {
    setShowAddMenu(false);
    if (option.add) {
      option.add();
      return;
    }
    const nextOrder = option.values
      ? [
          ...getNormalizedElementOrder({
            ...mergedData,
            ...option.values,
          }).filter((key) => key !== option.key),
          option.key,
        ]
      : getNormalizedElementOrder();
    if (option.values) {
      updateData({ ...option.values, element_order: nextOrder });
    }
    onTargetChange(option.target);
  };
  const ctaElementItems = new Map(
    elementRows.map((element) => [
      element.key,
      {
        key: element.key,
        label: element.label,
        textContent: element.textContent,
        onEdit: () => {
          if (element.target) onTargetChange(element.target);
        },
        onDelete: element.onDelete,
        editable: Boolean(element.target),
      },
    ])
  );
  const addLayoutElement = (type: 'column' | 'separator') => {
    updateData(
      addPluginLayoutElement(
        mergedData,
        type,
        getDefaultElementOrder(mergedData)
      )
    );
    setShowAddMenu(false);
  };

  const elements = (
    <div className="editor-elements">
      <div className="editor-elements__header editor-elements__header--actions">
        <div className="editor-elements__add-wrap">
          <button
            type="button"
            className="editor-elements__add"
            onClick={() => setShowAddMenu((visible) => !visible)}
            aria-label={text("Add CTA element")}
            aria-expanded={showAddMenu}
            title={text("Add CTA element")}
          >
            +
          </button>
          {showAddMenu && (
            <div className="editor-elements__add-menu">
              {addOptions
                .filter((option) => option.show)
                .map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => addElement(option)}
                  >
                    {text(option.label)}
                  </button>
                ))}
              <button type="button" onClick={() => addLayoutElement('column')}>
                {text("Column")}</button>
              <button type="button" onClick={() => addLayoutElement('separator')}>
                {text("Separator")}</button>
            </div>
          )}
        </div>
      </div>
      {mergedData.layout === 'split' && !hasActiveMedia && (
        <div className="editor-elements__empty">
          {text("Select the empty media slot on the canvas, or use + to add an image or video.")}</div>
      )}
      {getNormalizedElementOrder().length > 0 ? (
        <div className="editor-elements__list">
          <PluginElementTree
            data={mergedData}
            order={getNormalizedElementOrder()}
            items={ctaElementItems}
            draggedKey={draggedCtaElementKey}
            dropTargetKey={dragOverCtaElementKey}
            onDraggedKeyChange={setDraggedCtaElementKey}
            onDropTargetKeyChange={setDragOverCtaElementKey}
            onMove={moveCtaElement}
            onDeleteLayout={(key) => {
              updateData(
                removePluginLayoutElement(
                  mergedData,
                  key,
                  getDefaultElementOrder(mergedData)
                )
              );
            }}
          />
        </div>
      ) : (
        <div className="editor-elements__empty">{text("Use + to add CTA content.")}</div>
      )}
    </div>
  );

  let editorTitle = 'General settings';
  const emptyMediaEditor = (
    <>
      {renderForm('cta-section-empty-image', CTA_SECTION_IMAGE_FIELDS)}
      <div className="editor-elements__actions">
        <button
          type="button"
          className="ui-button ui-button--sm"
          onClick={() => chooseMedia('video')}
        >
          {text("Use video instead")}</button>
      </div>
    </>
  );
  let editorContent = (
    <>
      <AdvancedToggle
        isSelected={showAdvancedGeneralSettings}
        onChange={setShowAdvancedGeneralSettings}
        controls="cta-section-settings-panel"
      />
      <div id="cta-section-settings-panel">
        <div className="editor-section-label">
          {showAdvancedGeneralSettings ? text("Advanced") : text("Basics")}
        </div>
        {renderForm(
          showAdvancedGeneralSettings
            ? 'cta-section-advanced'
            : 'cta-section-basics',
          showAdvancedGeneralSettings
            ? CTA_SECTION_ADVANCED_FIELDS
            : CTA_SECTION_BASIC_FIELDS
        )}
      </div>
    </>
  );

  if (target.type === 'elements') {
    editorTitle = 'Elements';
    editorContent = elements;
  } else if (target.type === 'badge') {
    editorTitle = 'Badge';
    editorContent = renderForm('cta-section-badge', CTA_SECTION_BADGE_FIELDS);
  } else if (target.type === 'eyebrow') {
    editorTitle = 'Eyebrow text';
    editorContent = renderForm(
      'cta-section-eyebrow',
      CTA_SECTION_EYEBROW_FIELDS
    );
  } else if (target.type === 'headline') {
    editorTitle = 'Heading';
    editorContent = renderForm(
      'cta-section-headline',
      CTA_SECTION_HEADLINE_FIELDS
    );
  } else if (target.type === 'description') {
    editorTitle = 'Description';
    editorContent = renderForm(
      'cta-section-description',
      CTA_SECTION_DESCRIPTION_FIELDS
    );
  } else if (target.type === 'image') {
    editorTitle = 'Image';
    editorContent = renderForm('cta-section-image', CTA_SECTION_IMAGE_FIELDS);
  } else if (target.type === 'video') {
    editorTitle = 'Video';
    editorContent = renderForm('cta-section-video', CTA_SECTION_VIDEO_FIELDS);
  } else if (target.type === 'media') {
    editorTitle = 'Image';
    editorContent = emptyMediaEditor;
  } else if (target.type === 'button') {
    const buttonIndex = Math.min(
      Math.max(target.index, 0),
      Math.max(buttons.length - 1, 0)
    );
    const button = buttons[buttonIndex] || {};
    const itemSchema = plugin.schema?.properties?.buttons?.items || {
      type: 'object',
      properties: {},
    };
    const itemFields = plugin.ui_config?.fields?.buttons?.fields || {};
    const handleButtonChange = (nextButton: Record<string, any>) => {
      const nextStyle = nextButton.style as CtaSectionButtonPreset | undefined;
      const currentStyle = button.style;
      const presetValues =
        nextStyle && CTA_SECTION_BUTTON_PRESET_VALUES[nextStyle];

      updateButton(buttonIndex, {
        ...button,
        ...nextButton,
        ...(presetValues && nextStyle !== currentStyle ? presetValues : {}),
      });
    };
    const buttonFields = showAdvancedButtonSettings
      ? CTA_SECTION_BUTTON_ADVANCED_FIELDS
      : CTA_SECTION_BUTTON_BASIC_FIELDS;
    editorTitle = text('Button {number}', { number: buttonIndex + 1 });
    editorContent =
      buttons.length === 0 ? (
        elements
      ) : (
        <>
          <AdvancedToggle
            isSelected={showAdvancedButtonSettings}
            onChange={setShowAdvancedButtonSettings}
            controls={`cta-section-button-${buttonIndex}-settings-panel`}
          />
          <div id={`cta-section-button-${buttonIndex}-settings-panel`}>
            <div className="editor-section-label">
              {showAdvancedButtonSettings ? text("Advanced") : text("Basics")}
            </div>
            <DynamicForm
              key={`cta-section-button-${buttonIndex}-${showAdvancedButtonSettings ? 'advanced' : 'basic'}`}
              schema={pickSchemaFields(itemSchema, buttonFields)}
              uiConfig={{
                ...pickUiFields(
                  {
                    order: Object.keys(itemSchema.properties || {}),
                    groups: {},
                    fields: itemFields,
                  },
                  buttonFields
                ),
                fields: itemFields,
              }}
              data={button}
              onChange={handleButtonChange}
            />
          </div>
        </>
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
                {text("CTA Section")}</button>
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
              {text("CTA Section")}</span>
          )}
        </div>
      </div>

      <div
        className="editor-tabs"
        role="tablist"
        aria-label={text("CTA Section editor sections")}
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
            : 'editor-panel-flat'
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
