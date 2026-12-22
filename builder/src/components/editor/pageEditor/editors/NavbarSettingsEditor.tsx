import { translateSampleText } from '../../../../utils/sampleContent';
import { useI18n } from "../../../../i18n";
import { useState } from 'react';
import type { LayoutNode, Plugin, PageLayout } from '../../../../api/client';
import NavbarMenuItemEditor from '../NavbarMenuItemEditor';
import NavigationAppearanceSettings from '../NavigationAppearanceSettings';
import { collectSectionTargets } from '../sectionNavigation';
import { navigationWithAppearanceFallback } from '../siteElementEditing';
import type { NavbarEditorTarget } from '../../LayoutCanvas';
import DynamicForm from '../../../form/DynamicForm';
import AdvancedToggle from '../AdvancedToggle';
import PageVisibilityToggle from '../PageVisibilityToggle';
import {
  NAVBAR_ADVANCED_FIELDS,
  NAVBAR_BASIC_FIELDS,
  NAVBAR_BRAND_FIELDS,
  NAVBAR_CTA_PRESET_VALUES,
  NAVBAR_LOGO_FIELDS,
  NAVBAR_PRIMARY_CTA_ADVANCED_FIELDS,
  NAVBAR_PRIMARY_CTA_BASIC_FIELDS,
  NAVBAR_SECONDARY_CTA_ADVANCED_FIELDS,
  NAVBAR_SECONDARY_CTA_BASIC_FIELDS,
  NAVBAR_STYLE_PRESET_RESET,
  NAVBAR_STYLE_PRESETS,
  type NavbarCtaPreset,
  type NavbarStylePreset,
} from '../fieldSets';
import EditorElementRow from '../EditorElementRow';
import {
  getDefaultsFromSchema,
  pickSchemaFields,
  pickUiFields,
} from '../schemaUtils';
import {
  getEffectiveLogoType,
  normalizeNavbarMenuPlacement,
} from '../siteElementUtils';

interface NavbarSettingsEditorProps {
  plugin: Plugin;
  pageRoot?: LayoutNode;
  pagePath?: string;
  data: Record<string, any>;
  appearanceFallback?: PageLayout['appearance'];
  target: NavbarEditorTarget;
  onTargetChange: (target: NavbarEditorTarget) => void;
  onChange: (data: Record<string, any>) => void;
  onSave: () => void;
  saving: boolean;
  hiddenOnPage: boolean;
  onHiddenOnPageChange: (hidden: boolean) => void;
}

function getMenuItemSchema(plugin: Plugin) {
  const itemSchema = plugin.schema?.properties?.menu_items?.items || {
    type: 'object',
    properties: {},
  };
  return {
    ...itemSchema,
    required: itemSchema.required || [],
  };
}

function getMenuItemUiConfig(plugin: Plugin) {
  const fields = plugin.ui_config?.fields?.menu_items?.fields || {};
  return {
    order: [
      'label',
      'url',
      'target',
      'icon',
      'icon_position',
      'icon_left',
      'icon_right',
      'highlight',
      'submenu',
    ],
    groups: {},
    fields,
  };
}

export default function NavbarSettingsEditor({
  plugin,
  pageRoot,
  pagePath = '',
  data,
  appearanceFallback,
  target,
  onTargetChange,
  onChange,
  onSave,
  saving,
  hiddenOnPage,
  onHiddenOnPageChange,
}: NavbarSettingsEditorProps) {
  const { text, language } = useI18n();
  const [presetRevision, setPresetRevision] = useState(0);
  const [selectedStylePresetId, setSelectedStylePresetId] = useState('custom');
  const [showAdvancedNavbarSettings, setShowAdvancedNavbarSettings] =
    useState(false);
  const [showAdvancedCtaSettings, setShowAdvancedCtaSettings] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [draggedNavbarElementKey, setDraggedNavbarElementKey] = useState<
    string | null
  >(null);
  const [dragOverNavbarElementKey, setDragOverNavbarElementKey] = useState<
    string | null
  >(null);
  const mergedDataWithDefaults: Record<string, any> = {
    ...getDefaultsFromSchema(plugin.schema, language),
    ...data,
  };
  const writableData: Record<string, any> = {
    ...mergedDataWithDefaults,
    logo_type: getEffectiveLogoType(mergedDataWithDefaults),
    item_placement: normalizeNavbarMenuPlacement(
      mergedDataWithDefaults.item_placement
    ),
  };
  const mergedData = navigationWithAppearanceFallback(writableData, appearanceFallback);
  const sectionTargets = collectSectionTargets(pageRoot, pagePath);
  const menuItems = Array.isArray(mergedData.menu_items)
    ? mergedData.menu_items
    : [];
  const additionalCtas = Array.isArray(mergedData.additional_ctas)
    ? mergedData.additional_ctas
    : [];
  const dividers = Array.isArray(mergedData.dividers)
    ? mergedData.dividers
    : [];
  const hasLogoImage = Boolean(mergedData.logo_image_url?.trim());
  const hasBrandName = Boolean(mergedData.logo_text?.trim());
  const hasPrimaryCta = Boolean(mergedData.cta_enabled);
  const hasSecondaryCta = Boolean(mergedData.secondary_cta_enabled);

  const updateData = (nextPartial: Record<string, any>) => {
    onChange({ ...writableData, ...nextPartial });
  };

  const getDefaultElementOrder = (
    sourceData: Record<string, any> = mergedData,
    sourceMenuItems: any[] = menuItems
  ) => {
    const order: string[] = [];
    if (sourceData.logo_image_url?.trim()) order.push('logo:image');
    if (sourceData.logo_text?.trim()) order.push('logo:brand');
    sourceMenuItems.forEach((item: any, index: number) => {
      if (item?.label?.trim()) order.push(`menu:${index}`);
    });
    if (sourceData.appearance?.enabled) order.push('appearance');
    if (sourceData.cta_enabled) order.push('cta:primary');
    if (sourceData.secondary_cta_enabled) order.push('cta:secondary');
    const sourceAdditionalCtas = Array.isArray(sourceData.additional_ctas)
      ? sourceData.additional_ctas
      : [];
    sourceAdditionalCtas.forEach((_cta: any, index: number) =>
      order.push(`cta:additional:${index}`)
    );
    const sourceDividers = Array.isArray(sourceData.dividers)
      ? sourceData.dividers
      : [];
    sourceDividers.forEach((_divider: any, index: number) =>
      order.push(`divider:${index}`)
    );
    return order;
  };

  const getNormalizedElementOrder = (
    sourceData: Record<string, any> = mergedData,
    sourceMenuItems: any[] = menuItems
  ) => {
    const visible = getDefaultElementOrder(sourceData, sourceMenuItems);
    const savedOrder = Array.isArray(sourceData.element_order)
      ? sourceData.element_order
      : [];
    const normalized = savedOrder.filter(
      (key: string, index: number) =>
        visible.includes(key) && savedOrder.indexOf(key) === index
    );
    visible.forEach((key) => {
      if (!normalized.includes(key)) normalized.push(key);
    });
    return normalized;
  };

  const moveNavbarElement = (fromKey: string, toKey: string) => {
    if (fromKey === toKey) return;
    const order = getNormalizedElementOrder();
    const fromIndex = order.indexOf(fromKey);
    const toIndex = order.indexOf(toKey);
    if (fromIndex < 0 || toIndex < 0) return;
    const nextOrder = [...order];
    const [movedKey] = nextOrder.splice(fromIndex, 1);
    nextOrder.splice(toIndex, 0, movedKey);
    updateData({ element_order: nextOrder });
  };

  const getElementLabel = (key: string) => {
    if (key === 'appearance') return 'Appearance switch';
    if (key === 'logo:image') return 'Logo image';
    if (key === 'logo:brand') return 'Brand name';
    if (key === 'cta:primary') return 'Primary CTA button';
    if (key === 'cta:secondary') return 'Secondary CTA button';
    if (key.startsWith('cta:additional:')) return 'CTA button';
    if (key.startsWith('divider:')) return 'Divider';
    return 'Menu item';
  };

  const getElementTextContent = (key: string) => {
    if (key === 'logo:brand') return mergedData.logo_text;
    if (key === 'cta:primary') return mergedData.cta_text;
    if (key === 'cta:secondary') return mergedData.secondary_cta_text;
    if (key.startsWith('cta:additional:')) {
      const index = Number(key.replace('cta:additional:', ''));
      return additionalCtas[index]?.cta_text;
    }
    if (key.startsWith('menu:')) {
      const index = Number(key.replace('menu:', ''));
      return menuItems[index]?.label;
    }
    return undefined;
  };

  const editElementByKey = (key: string) => {
    if (key === 'appearance') { onTargetChange({ type: 'appearance' }); return; }
    if (key === 'logo:image') {
      onTargetChange({ type: 'logo' });
      return;
    }
    if (key === 'logo:brand') {
      onTargetChange({ type: 'brand' });
      return;
    }
    if (key === 'cta:primary') {
      onTargetChange({ type: 'cta', variant: 'primary' });
      return;
    }
    if (key === 'cta:secondary') {
      onTargetChange({ type: 'cta', variant: 'secondary' });
      return;
    }
    if (key.startsWith('cta:additional:')) {
      const index = Number(key.replace('cta:additional:', ''));
      if (Number.isFinite(index)) {
        onTargetChange({ type: 'additionalCta', index });
      }
      return;
    }
    if (key.startsWith('divider:')) {
      const index = Number(key.replace('divider:', ''));
      if (Number.isFinite(index)) onTargetChange({ type: 'divider', index });
      return;
    }
    if (key.startsWith('menu:')) {
      const menuIndex = Number(key.replace('menu:', ''));
      if (Number.isFinite(menuIndex)) {
        onTargetChange({ type: 'menuItem', index: menuIndex });
      }
    }
  };

  const deleteElementByKey = (key: string) => {
    if (key === 'appearance') {
      updateData({ appearance: { ...mergedData.appearance, enabled: false }, element_order: getNormalizedElementOrder().filter((element) => element !== 'appearance') });
      onTargetChange({ type: 'elements' });
      return;
    }
    if (key === 'logo:image') removeLogoImage();
    else if (key === 'logo:brand') removeBrandName();
    else if (key === 'cta:primary') removePrimaryCta();
    else if (key === 'cta:secondary') removeSecondaryCta();
    else if (key.startsWith('cta:additional:')) {
      const index = Number(key.replace('cta:additional:', ''));
      if (Number.isFinite(index)) removeAdditionalCta(index);
    } else if (key.startsWith('divider:')) {
      const index = Number(key.replace('divider:', ''));
      if (Number.isFinite(index)) removeDivider(index);
    }
    else if (key.startsWith('menu:')) {
      const menuIndex = Number(key.replace('menu:', ''));
      if (Number.isFinite(menuIndex)) deleteMenuItem(menuIndex);
    }
  };

  const applyStylePreset = (preset: NavbarStylePreset) => {
    setSelectedStylePresetId(preset.id);
    if (!preset.isCustom) {
      updateData({ ...NAVBAR_STYLE_PRESET_RESET, ...preset.values });
    }
    setPresetRevision((revision) => revision + 1);
  };

  const isStylePresetActive = (preset: NavbarStylePreset) => {
    if (preset.isCustom) {
      return selectedStylePresetId === preset.id;
    }

    const presetValues = { ...NAVBAR_STYLE_PRESET_RESET, ...preset.values };

    return (
      selectedStylePresetId === preset.id &&
      Object.entries(presetValues).every(
        ([fieldName, value]) => mergedData[fieldName] === value
      )
    );
  };

  const updateMenuItem = (index: number, itemData: Record<string, any>) => {
    const nextItems = [...menuItems];
    nextItems[index] = itemData;
    updateData({ menu_items: nextItems });
  };

  const addMenuItem = () => {
    const nextItems = [
      ...menuItems,
      { label: translateSampleText("New item", language), url: '/', target: '_self' },
    ];
    updateData({
      menu_items: nextItems,
      element_order: [
        ...getNormalizedElementOrder(mergedData, menuItems),
        `menu:${nextItems.length - 1}`,
      ],
    });
    setAddMenuOpen(false);
    onTargetChange({ type: 'menuItem', index: nextItems.length - 1 });
  };

  const addLogoImage = () => {
    updateData({
      logo_type: hasBrandName ? 'both' : 'image',
      element_order: [...getNormalizedElementOrder(), 'logo:image'].filter(
        (key, index, order) => order.indexOf(key) === index
      ),
    });
    setAddMenuOpen(false);
    onTargetChange({ type: 'logo' });
  };

  const addBrandName = () => {
    const nextData = {
      logo_type: hasLogoImage ? 'both' : 'text',
      logo_text: translateSampleText("Brand Name", language),
    };
    updateData({
      ...nextData,
      element_order: [
        ...getNormalizedElementOrder({ ...mergedData, ...nextData }, menuItems),
        'logo:brand',
      ].filter((key, index, order) => order.indexOf(key) === index),
    });
    setAddMenuOpen(false);
    onTargetChange({ type: 'brand' });
  };

  const addCtaButton = () => {
    if (hasPrimaryCta && hasSecondaryCta) {
      const nextIndex = additionalCtas.length;
      const defaultCta = {
        cta_enabled: true,
        cta_type: 'button',
        cta_text: `CTA ${nextIndex + 3}`,
        cta_url: '#',
        cta_icon: '',
        cta_icon_position: 'left',
        cta_icon_size: 20,
        cta_icon_padding_x: 10,
        cta_icon_padding_y: 10,
        cta_style: 'solid',
        cta_size: 'md',
      };
      updateData({
        additional_ctas: [...additionalCtas, defaultCta],
        element_order: [
          ...getNormalizedElementOrder(),
          `cta:additional:${nextIndex}`,
        ],
      });
      setAddMenuOpen(false);
      onTargetChange({ type: 'additionalCta', index: nextIndex });
      return;
    }

    const nextVariant = hasPrimaryCta ? 'secondary' : 'primary';
    const nextPartial = hasPrimaryCta
      ? { secondary_cta_enabled: true }
      : { cta_enabled: true };
    updateData({
      ...nextPartial,
      element_order: [
        ...getNormalizedElementOrder(
          { ...mergedData, ...nextPartial },
          menuItems
        ),
        `cta:${nextVariant}`,
      ].filter((key, index, order) => order.indexOf(key) === index),
    });
    setAddMenuOpen(false);
    onTargetChange({ type: 'cta', variant: nextVariant });
  };

  const addDivider = () => {
    const nextIndex = dividers.length;
    updateData({
      dividers: [...dividers, { color: '', thickness: 1, height: 'md' }],
      element_order: [...getNormalizedElementOrder(), `divider:${nextIndex}`],
    });
    setAddMenuOpen(false);
    onTargetChange({ type: 'divider', index: nextIndex });
  };

  const removeIndexedElement = (
    collectionKey: 'cta:additional' | 'divider',
    indexToDelete: number
  ) =>
    getNormalizedElementOrder()
      .map((key) => {
        const prefix = `${collectionKey}:`;
        if (!key.startsWith(prefix)) return key;
        const index = Number(key.replace(prefix, ''));
        if (!Number.isFinite(index) || index === indexToDelete) return null;
        return index > indexToDelete ? `${collectionKey}:${index - 1}` : key;
      })
      .filter(Boolean) as string[];

  const removeAdditionalCta = (index: number) => {
    updateData({
      additional_ctas: additionalCtas.filter(
        (_cta: any, ctaIndex: number) => ctaIndex !== index
      ),
      element_order: removeIndexedElement('cta:additional', index),
    });
    onTargetChange({ type: 'elements' });
  };

  const removeDivider = (index: number) => {
    updateData({
      dividers: dividers.filter(
        (_divider: any, dividerIndex: number) => dividerIndex !== index
      ),
      element_order: removeIndexedElement('divider', index),
    });
    onTargetChange({ type: 'elements' });
  };

  const deleteMenuItem = (index: number) => {
    const nextItems = menuItems.filter(
      (_: any, itemIndex: number) => itemIndex !== index
    );
    const nextOrder = getNormalizedElementOrder()
      .filter((key) => key !== `menu:${index}`)
      .map((key) => {
        if (!key.startsWith('menu:')) return key;
        const menuIndex = Number(key.replace('menu:', ''));
        return menuIndex > index ? `menu:${menuIndex - 1}` : key;
      });
    updateData({ menu_items: nextItems, element_order: nextOrder });
    onTargetChange({ type: 'elements' });
  };

  const removeLogoImage = () => {
    const nextLogoType =
      mergedData.logo_type === 'both'
        ? 'text'
        : mergedData.logo_type === 'image'
          ? 'none'
          : mergedData.logo_type;

    updateData({
      logo_type: nextLogoType,
      logo_image_url: '',
      element_order: getNormalizedElementOrder().filter(
        (key) => key !== 'logo:image'
      ),
    });
    onTargetChange({ type: 'elements' });
  };

  const removeBrandName = () => {
    const nextLogoType =
      mergedData.logo_type === 'both'
        ? 'image'
        : mergedData.logo_type === 'text'
          ? 'none'
          : mergedData.logo_type;

    updateData({
      logo_type: nextLogoType,
      logo_text: '',
      element_order: getNormalizedElementOrder().filter(
        (key) => key !== 'logo:brand'
      ),
    });
    onTargetChange({ type: 'elements' });
  };

  const removePrimaryCta = () => {
    updateData({
      cta_enabled: false,
      element_order: getNormalizedElementOrder().filter(
        (key) => key !== 'cta:primary'
      ),
    });
    onTargetChange({ type: 'elements' });
  };

  const removeSecondaryCta = () => {
    updateData({
      secondary_cta_enabled: false,
      element_order: getNormalizedElementOrder().filter(
        (key) => key !== 'cta:secondary'
      ),
    });
    onTargetChange({ type: 'elements' });
  };

  const renderLogoEditor = () =>
    renderForm(
      'navbar-logo',
      NAVBAR_LOGO_FIELDS,
      { ...mergedData, logo_type: 'image' },
      (nextData) => {
        const { logo_type: _editorLogoType, ...nextFields } = nextData;
        updateData(nextFields);
      }
    );

  const renderForm = (
    key: string,
    fields: string[],
    formData: Record<string, any>,
    onFormChange: (next: Record<string, any>) => void
  ) => (
    <DynamicForm
      key={key}
      schema={pickSchemaFields(plugin.schema, fields)}
      uiConfig={pickUiFields(plugin.ui_config, fields)}
      data={Object.fromEntries([...fields, '_dark_colors'].filter(field => field in formData).map(field => [field, formData[field]]))}
      onChange={(_next, changes) => {
        const current = { ...formData, ...changes };
        onFormChange(Object.fromEntries([...fields, '_dark_colors'].filter(field => field in current).map(field => [field, current[field]])));
      }}
    />
  );

  const renderElementsMenu = () => (
    <div className="editor-elements">
      <div className="editor-elements__header">
        <span>{text("Sections")}</span>
        <div className="editor-elements__add-wrap">
          <button
            type="button"
            className="editor-elements__add"
            onClick={() => setAddMenuOpen((open) => !open)}
            aria-label={text("Add navigation element")}
            aria-expanded={addMenuOpen}
            title={text("Add navigation element")}
          >
            +
          </button>
          {addMenuOpen && (
            <div className="editor-elements__add-menu">
              {!mergedData.appearance?.enabled && <button type="button" onClick={() => {
                updateData({ appearance: { enabled: true, default_mode: 'system' }, element_order: [...getNormalizedElementOrder(), 'appearance'] });
                setAddMenuOpen(false);
                onTargetChange({ type: 'appearance' });
              }}>{text('Appearance switch')}</button>}
              <button type="button" onClick={addMenuItem}>
                {text("Menu item")}</button>
              <button type="button" onClick={addCtaButton}>
                {text("CTA button")}</button>
              <button type="button" onClick={addDivider}>
                {text("Divider")}</button>
              {!hasLogoImage && (
                <button type="button" onClick={addLogoImage}>
                  {text("Logo image")}</button>
              )}
              {!hasBrandName && (
                <button type="button" onClick={addBrandName}>
                  {text("Brand name")}</button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="editor-elements__list">
        {getNormalizedElementOrder().map((elementKey) => (
          <EditorElementRow
            key={elementKey}
            label={getElementLabel(elementKey)}
            textContent={getElementTextContent(elementKey)}
            onEdit={() => editElementByKey(elementKey)}
            onDelete={() => deleteElementByKey(elementKey)}
            draggable={getNormalizedElementOrder().length > 1}
            isDragging={draggedNavbarElementKey === elementKey}
            isDropTarget={
              dragOverNavbarElementKey === elementKey &&
              draggedNavbarElementKey !== elementKey
            }
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', elementKey);
              setDraggedNavbarElementKey(elementKey);
              setDragOverNavbarElementKey(elementKey);
            }}
            onDragOver={(event) => {
              if (draggedNavbarElementKey === null) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
            }}
            onDragEnter={() => {
              if (draggedNavbarElementKey !== null) {
                setDragOverNavbarElementKey(elementKey);
              }
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (draggedNavbarElementKey !== null) {
                moveNavbarElement(draggedNavbarElementKey, elementKey);
              }
              setDraggedNavbarElementKey(null);
              setDragOverNavbarElementKey(null);
            }}
            onDragEnd={() => {
              setDraggedNavbarElementKey(null);
              setDragOverNavbarElementKey(null);
            }}
          />
        ))}
      </div>
    </div>
  );

  const renderGeneralEditor = () => (
    <>
      <AdvancedToggle
        isSelected={showAdvancedNavbarSettings}
        onChange={setShowAdvancedNavbarSettings}
        controls="editor-settings-panel"
      />
      <div id="editor-settings-panel">
        {showAdvancedNavbarSettings ? (
          <>
            <div className="editor-section-label">{text("Advanced")}</div>
            <PageVisibilityToggle
              element="navigation"
              hidden={hiddenOnPage}
              onChange={onHiddenOnPageChange}
            />
            {renderForm(
              `editor-advanced-${presetRevision}`,
              NAVBAR_ADVANCED_FIELDS,
              mergedData,
              (nextData) => {
                setSelectedStylePresetId('custom');
                updateData(nextData);
              }
            )}
          </>
        ) : (
          <>
            <div className="editor-style-presets">
              <div className="editor-style-presets-heading">{text("Preset styles")}</div>
              <div className="editor-style-preset-grid">
                {NAVBAR_STYLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`editor-style-preset ${isStylePresetActive(preset) ? 'editor-style-preset--active' : ''}`}
                    onClick={() => applyStylePreset(preset)}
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
            {renderForm(
              `navbar-basic-${presetRevision}`,
              selectedStylePresetId === 'custom'
                ? NAVBAR_BASIC_FIELDS
                : NAVBAR_BASIC_FIELDS.filter(
                    (fieldName) => fieldName !== 'background_type'
                  ),
              mergedData,
              (nextData) => {
                setSelectedStylePresetId('custom');
                updateData(nextData);
              }
            )}
          </>
        )}
      </div>
    </>
  );

  const renderCtaEditor = (
    variant: 'primary' | 'secondary',
    additionalIndex?: number
  ) => {
    const isPrimary = variant === 'primary';
    const basicFields = isPrimary
      ? NAVBAR_PRIMARY_CTA_BASIC_FIELDS
      : NAVBAR_SECONDARY_CTA_BASIC_FIELDS;
    const advancedFields = isPrimary
      ? NAVBAR_PRIMARY_CTA_ADVANCED_FIELDS
      : NAVBAR_SECONDARY_CTA_ADVANCED_FIELDS;
    const ctaData =
      additionalIndex === undefined
        ? mergedData
        : {
            ...getDefaultsFromSchema(plugin.schema, language),
            ...(additionalCtas[additionalIndex] || {}),
            cta_enabled: true,
          };
    const commitCtaData = (nextData: Record<string, any>) => {
      if (additionalIndex === undefined) {
        updateData(nextData);
        return;
      }
      const allowedFields = new Set([...basicFields, ...advancedFields, '_dark_colors']);
      const nextCta = Object.fromEntries(
        Object.entries(nextData).filter(([fieldName]) =>
          allowedFields.has(fieldName)
        )
      );
      const nextAdditionalCtas = [...additionalCtas];
      nextAdditionalCtas[additionalIndex] = nextCta;
      updateData({ additional_ctas: nextAdditionalCtas });
    };
    const styleField = isPrimary ? 'cta_style' : 'secondary_cta_style';
    const typeField = isPrimary ? 'cta_type' : 'secondary_cta_type';
    const textField = isPrimary ? 'cta_text' : 'secondary_cta_text';
    const ariaLabelField = isPrimary
      ? 'cta_aria_label'
      : 'secondary_cta_aria_label';
    const iconField = isPrimary ? 'cta_icon' : 'secondary_cta_icon';
    const iconPositionField = isPrimary
      ? 'cta_icon_position'
      : 'secondary_cta_icon_position';
    const iconLeftField = isPrimary
      ? 'cta_icon_left'
      : 'secondary_cta_icon_left';
    const iconRightField = isPrimary
      ? 'cta_icon_right'
      : 'secondary_cta_icon_right';
    const isIconType = ctaData[typeField] === 'icon';
    const visibleBasicFields = isIconType
      ? basicFields.filter(
          (fieldName) =>
            fieldName !== iconPositionField &&
            fieldName !== iconLeftField &&
            fieldName !== iconRightField
        )
      : basicFields;
    const basicFormData = isIconType
      ? {
          ...ctaData,
          [iconField]:
            ctaData[iconField] ||
            ctaData[iconLeftField] ||
            ctaData[iconRightField] ||
            '',
          [iconPositionField]: 'left',
        }
      : ctaData;
    const handleBasicChange = (nextData: Record<string, any>) => {
      if (
        nextData[typeField] === 'icon' &&
        ctaData[typeField] !== 'icon' &&
        !nextData[ariaLabelField]?.trim()
      ) {
        nextData = {
          ...nextData,
          [ariaLabelField]: nextData[textField]?.trim() || translateSampleText('Icon action', language),
          [iconField]:
            nextData[iconField] ||
            nextData[iconLeftField] ||
            nextData[iconRightField] ||
            '',
          [iconPositionField]: 'left',
          [iconLeftField]: '',
          [iconRightField]: '',
        };
      }

      const nextStyle = nextData[styleField] as NavbarCtaPreset | undefined;
      const currentStyle = ctaData[styleField];

      if (
        nextStyle &&
        nextStyle !== currentStyle &&
        NAVBAR_CTA_PRESET_VALUES[variant][nextStyle]
      ) {
        commitCtaData({
          ...nextData,
          ...NAVBAR_CTA_PRESET_VALUES[variant][nextStyle],
        });
        return;
      }

      commitCtaData(nextData);
    };

    return (
      <>
        <AdvancedToggle
          isSelected={showAdvancedCtaSettings}
          onChange={setShowAdvancedCtaSettings}
          controls={`navbar-${variant}-cta-settings-panel`}
        />
        <div id={`navbar-${variant}-cta-settings-panel`}>
          {showAdvancedCtaSettings ? (
            <>
              <div className="editor-section-label">{text("Advanced")}</div>
              {renderForm(
                `navbar-${variant}-cta-advanced`,
                advancedFields,
                ctaData,
                commitCtaData
              )}
            </>
          ) : (
            <>
              <div className="editor-section-label">{text("Basics")}</div>
              {renderForm(
                `navbar-${variant}-cta-basic`,
                visibleBasicFields,
                basicFormData,
                handleBasicChange
              )}
            </>
          )}
        </div>
      </>
    );
  };

  let editorTitle = text('General settings');
  let editorContent = renderGeneralEditor();

  if (target.type === 'appearance') {
    editorTitle = text('Appearance switch');
    editorContent = <NavigationAppearanceSettings value={mergedData.appearance} onChange={(appearance) => updateData({ appearance })} />;
  } else if (target.type === 'elements') {
    editorTitle = text('Elements');
    editorContent = renderElementsMenu();
  } else if (target.type === 'logo') {
    editorTitle = text('Logo image');
    editorContent = renderLogoEditor();
  } else if (target.type === 'brand') {
    editorTitle = text('Brand name');
    editorContent = renderForm(
      'navbar-brand',
      NAVBAR_BRAND_FIELDS,
      { ...mergedData, logo_type: 'text' },
      (nextData) => {
        const { logo_type: _editorLogoType, ...nextFields } = nextData;
        const hasBrandName = Boolean(nextFields.logo_text?.trim());
        let nextLogoType = mergedData.logo_type;

        if (
          hasBrandName &&
          (nextLogoType === 'image' || nextLogoType === 'none')
        ) {
          nextLogoType = nextLogoType === 'image' ? 'both' : 'text';
        } else if (
          !hasBrandName &&
          (nextLogoType === 'both' || nextLogoType === 'text')
        ) {
          nextLogoType = nextLogoType === 'both' ? 'image' : 'none';
        }

        updateData({ ...nextFields, logo_type: nextLogoType });
      }
    );
  } else if (target.type === 'menuItem') {
    const itemIndex = Math.min(
      Math.max(target.index, 0),
      Math.max(menuItems.length - 1, 0)
    );
    editorTitle = menuItems[itemIndex]?.label || text('Menu item {number}', { number: itemIndex + 1 });
    editorContent =
      menuItems.length > 0 ? (
        <NavbarMenuItemEditor
          key={`navbar-menu-item-${itemIndex}`}
          item={menuItems[itemIndex] || {}}
          schema={getMenuItemSchema(plugin)}
          uiConfig={getMenuItemUiConfig(plugin)}
          sectionTargets={sectionTargets}
          pagePath={pagePath}
          onChange={(nextItem) => updateMenuItem(itemIndex, nextItem)}
        />
      ) : (
        renderElementsMenu()
      );
  } else if (target.type === 'cta') {
    const isPrimary = target.variant === 'primary';
    editorTitle = text(isPrimary ? 'Primary CTA' : 'Secondary CTA');
    editorContent = renderCtaEditor(target.variant);
  } else if (target.type === 'additionalCta') {
    const index = Math.min(
      Math.max(target.index, 0),
      Math.max(additionalCtas.length - 1, 0)
    );
    editorTitle = text('CTA button {number}', { number: index + 3 });
    editorContent =
      additionalCtas.length > 0
        ? renderCtaEditor('primary', index)
        : renderElementsMenu();
  } else if (target.type === 'divider') {
    const index = Math.min(
      Math.max(target.index, 0),
      Math.max(dividers.length - 1, 0)
    );
    editorTitle = text('Divider {number}', { number: index + 1 });
    editorContent =
      dividers.length > 0 ? (
        <DynamicForm
          key={`navbar-divider-${index}`}
          schema={{
            type: 'object',
            properties: {
              color: { type: 'string', description: 'Divider color' },
              thickness: {
                type: 'number',
                minimum: 1,
                maximum: 8,
                default: 1,
              },
              height: {
                type: 'string',
                enum: ['sm', 'md', 'lg', 'full'],
                default: 'md',
              },
            },
          }}
          uiConfig={{
            order: ['height', 'thickness', 'color'],
            groups: {},
            fields: {
              height: { label: 'Height', type: 'visual-select' },
              thickness: {
                label: 'Thickness',
                type: 'range',
                suffix: 'px',
              },
              color: { label: 'Color', type: 'color' },
            },
          }}
          data={dividers[index] || {}}
          onChange={(nextDivider) => {
            const nextDividers = [...dividers];
            nextDividers[index] = nextDivider;
            updateData({ dividers: nextDividers });
          }}
        />
      ) : (
        renderElementsMenu()
      );
  }

  return (
    <div className="navbar-settings-editor">
      <div className="navbar-settings-editor__content">
        <div
          className="editor-tabs"
          role="tablist"
          aria-label={text("Navbar editor sections")}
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
          <div className="editor-section-title">{editorTitle}</div>
        )}
        {editorContent}
      </div>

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
    </div>
  );
}
