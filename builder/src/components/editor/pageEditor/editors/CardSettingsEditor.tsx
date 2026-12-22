import { translateSampleText } from '../../../../utils/sampleContent';
import { useI18n } from "../../../../i18n";
import { useState } from 'react';
import type { Plugin } from '../../../../api/client';
import type { CardEditorTarget } from '../../LayoutCanvas';
import DynamicForm from '../../../form/DynamicForm';
import { VisualSelect } from '../../../ui';
import AdvancedToggle from '../AdvancedToggle';
import {
  getCardElementKey,
  getCardTexts,
  getDefaultCardElementOrder,
  getNormalizedCardElementOrder,
  hasCardImageArea,
} from '../cardUtils';
import {
  CARD_ADVANCED_FIELDS,
  CARD_BADGE_FIELDS,
  CARD_BASIC_FIELDS,
  CARD_BUTTON_FIELDS,
  CARD_ICON_FIELDS,
  CARD_IMAGE_FIELDS,
  CARD_LINK_FIELDS,
  CARD_TEXT_FIELDS,
} from '../fieldSets';
import PluginElementTree from '../PluginElementTree';
import {
  addPluginLayoutElement,
  movePluginElement,
  removePluginLayoutElement,
  type PluginLayoutElementType,
} from '../layoutElements';
import {
  getDefaultsFromSchema,
  limitArrayItemFields,
  pickSchemaFields,
  pickUiFields,
} from '../schemaUtils';

interface CardSettingsEditorProps {
  plugin: Plugin;
  data: Record<string, any>;
  target: CardEditorTarget;
  onTargetChange: (target: CardEditorTarget) => void;
  onChange: (data: Record<string, any>) => void;
  onDelete?: () => void;
  embedded?: boolean;
  contentOnly?: boolean;
  onGeneralChange?: (data: Record<string, any>) => void;
  onStructureChange?: (data: Record<string, any>) => void;
  parentLabel?: string;
  onParentSelect?: () => void;
}

const BADGE_POSITION_OPTIONS = [
  { value: 'top-left', label: 'Top Left' },
  { value: 'top-center', label: 'Top Center' },
  { value: 'top-right', label: 'Top Right' },
  { value: 'center-left', label: 'Center Left' },
  { value: 'center', label: 'Center' },
  { value: 'bottom-left', label: 'Bottom Left' },
  { value: 'bottom-right', label: 'Bottom Right' },
];
const CARD_TOP_BADGE_POSITION_OPTIONS = BADGE_POSITION_OPTIONS.filter(
  (option) =>
    option.value === 'top-left' ||
    option.value === 'top-center' ||
    option.value === 'top-right'
);

const normalizeBadgeIconFields = (badge: Record<string, any>) => {
  if (badge.icon_position !== 'both') return badge;

  const fallbackIcon = badge.icon || badge.icon_left || badge.icon_right || '';
  if (!fallbackIcon) return badge;

  return {
    ...badge,
    icon_left: badge.icon_left || fallbackIcon,
    icon_right: badge.icon_right || fallbackIcon,
  };
};

export default function CardSettingsEditor({
  plugin,
  data,
  target,
  onTargetChange,
  onChange,
  onDelete,
  embedded = false,
  contentOnly = false,
  onGeneralChange,
  onStructureChange,
  parentLabel,
  onParentSelect,
}: CardSettingsEditorProps) {
  const { text, language } = useI18n();
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showAdvancedCardSettings, setShowAdvancedCardSettings] =
    useState(false);
  const [showAdvancedBadgeSettings, setShowAdvancedBadgeSettings] =
    useState(false);
  const [draggedCardElement, setDraggedCardElement] = useState<string | null>(
    null
  );
  const [dragOverCardElement, setDragOverCardElement] = useState<string | null>(
    null
  );
  const mergedData: Record<string, any> = {
    ...getDefaultsFromSchema(plugin.schema, language),
    ...data,
    image_padding: data.image_padding || 'none',
  };
  const updateData = (nextData: Record<string, any>) => {
    const merged = { ...mergedData, ...nextData };
    if (target.type === 'general' && onGeneralChange) {
      onGeneralChange(merged);
    } else {
      onChange(merged);
    }
  };
  const isBadgeOnlyChange = (values: Record<string, any>) =>
    Object.keys(values).every(
      (field) => field === 'badges' || field === 'element_order'
    );
  const removeElement = (values: Record<string, any>) => {
    const merged = { ...mergedData, ...values };
    const orderedValues = {
      ...values,
      element_order: getNormalizedCardElementOrder(merged),
    };
    if (contentOnly && onStructureChange && !isBadgeOnlyChange(orderedValues)) {
      onStructureChange(orderedValues);
    } else {
      updateData(orderedValues);
    }
  };
  const renderForm = (
    key: string,
    fields: string[],
    itemFieldLimits?: Record<string, string[]>
  ) => {
    const pickedSchema = pickSchemaFields(plugin.schema, fields);
    const pickedUi = pickUiFields(plugin.ui_config, fields);
    if (key === 'card-link' && fields.includes('link_overlay_action')) {
      pickedUi.groups = {
        advanced: {
          label: 'Advanced',
          fields: ['link_overlay_action'],
          collapsible: true,
        },
      };
    }
    const defaultItemLimits: Record<string, string[]> = contentOnly
      ? {
          badges: ['text', 'text_color', 'font_family', 'text_decoration'],
          texts: ['text', 'text_color', 'font_family', 'text_decoration'],
          buttons: [
            'text',
            'text_color',
            'background_color',
            'font_family',
            'text_decoration',
            'url',
            'action',
            'icon',
            'icon_position',
            'icon_left',
            'icon_right',
          ],
        }
      : {};
    const effectiveItemLimits = {
      ...defaultItemLimits,
      ...(itemFieldLimits || {}),
    };
    const limited =
      Object.keys(effectiveItemLimits).length > 0
        ? limitArrayItemFields(pickedSchema, pickedUi, effectiveItemLimits)
        : { schema: pickedSchema, uiConfig: pickedUi };
    return (
      <DynamicForm
        key={key}
        schema={limited.schema}
        uiConfig={limited.uiConfig}
        data={mergedData}
        onChange={updateData}
      />
    );
  };
  const renderArrayItemForm = (
    key: string,
    arrayFieldName: string,
    index: number,
    itemFields: string[],
    formDefaults: Record<string, any> = {}
  ) => {
    const itemSchema = plugin.schema?.properties?.[arrayFieldName]?.items;
    const itemProperties = itemSchema?.properties || {};
    const itemUiFields =
      plugin.ui_config?.fields?.[arrayFieldName]?.fields || {};
    const pickedProperties = itemFields.reduce<Record<string, any>>(
      (acc, fieldName) => {
        if (itemProperties[fieldName])
          acc[fieldName] = itemProperties[fieldName];
        return acc;
      },
      {}
    );
    const pickedUiFields = itemFields.reduce<Record<string, any>>(
      (acc, fieldName) => {
        if (itemUiFields[fieldName]) acc[fieldName] = itemUiFields[fieldName];
        return acc;
      },
      {}
    );
    if (arrayFieldName === 'texts' && itemFields.includes('text_color')) {
      pickedUiFields.text_color = {
        ...(pickedUiFields.text_color || {}),
        themeColor: 'text_muted',
      };
    }
    if (arrayFieldName === 'badges' && itemFields.includes('position')) {
      pickedUiFields.position = {
        ...(pickedUiFields.position || {}),
        label: pickedUiFields.position?.label || 'Position',
        type: 'visual-select',
        visualType: 'badge-position',
        columns: 4,
        options: pickedUiFields.position?.options || [
          { value: 'top-left', label: 'Top Left' },
          { value: 'top-center', label: 'Top Center' },
          { value: 'top-right', label: 'Top Right' },
          { value: 'center-left', label: 'Center Left' },
          { value: 'center', label: 'Center' },
          { value: 'bottom-left', label: 'Bottom Left' },
          { value: 'bottom-right', label: 'Bottom Right' },
        ],
      };
    }
    const items = arrayFieldName === 'texts'
      ? getCardTexts(mergedData)
      : Array.isArray(mergedData[arrayFieldName])
        ? mergedData[arrayFieldName]
        : [];
    const currentItem = items[index] || {};
    const formItem =
      arrayFieldName === 'badges'
        ? normalizeBadgeIconFields({ ...formDefaults, ...currentItem })
        : { ...formDefaults, ...currentItem };
    const formKey =
      arrayFieldName === 'badges' && itemFields.includes('icon_position')
        ? [
            key,
            index,
            formItem.icon_position || '',
            formItem.icon || '',
            formItem.icon_left || '',
            formItem.icon_right || '',
          ].join('-')
        : `${key}-${index}-${JSON.stringify(formDefaults)}`;

    return (
      <DynamicForm
        key={formKey}
        schema={{
          type: 'object',
          properties: pickedProperties,
          order: itemFields,
        }}
        uiConfig={{
          order: itemFields,
          groups:
            arrayFieldName === 'buttons' && itemFields.includes('action')
              ? {
                  advanced: {
                    label: 'Advanced',
                    fields: ['action'],
                    collapsible: true,
                  },
                }
              : {},
          fields: pickedUiFields,
        }}
        data={formItem}
        onChange={(nextItem) => {
          const scopedNextItem = itemFields.reduce<Record<string, any>>(
            (acc, fieldName) => {
              if (Object.prototype.hasOwnProperty.call(nextItem, fieldName)) {
                acc[fieldName] = nextItem[fieldName];
              }
              return acc;
            },
            {}
          );
          const dark = Object.fromEntries(itemFields.filter(field => typeof nextItem._dark_colors?.[field] === 'string').map(field => [field, nextItem._dark_colors[field]]));
          if (Object.keys(dark).length) scopedNextItem._dark_colors = { ...currentItem._dark_colors, ...dark };
          if (
            arrayFieldName === 'badges' &&
            scopedNextItem.icon_position === 'both'
          ) {
            Object.assign(
              scopedNextItem,
              normalizeBadgeIconFields({
                ...currentItem,
                ...scopedNextItem,
              })
            );
          }
          const nextItems = [...items];
          nextItems[index] = { ...currentItem, ...scopedNextItem };
          updateData({ [arrayFieldName]: nextItems });
        }}
      />
    );
  };
  const renderBadgePositionControl = (index: number) => {
    const badges = Array.isArray(mergedData.badges) ? mergedData.badges : [];
    const currentBadge = badges[index] || {};
    const positionOptions =
      currentBadge.area === 'card-top'
        ? CARD_TOP_BADGE_POSITION_OPTIONS
        : BADGE_POSITION_OPTIONS;
    const currentPosition = positionOptions.some(
      (option) => option.value === currentBadge.position
    )
      ? currentBadge.position
      : 'top-right';

    return (
      <div className="form-field" key={`badge-position-${index}`}>
        <VisualSelect
          label={text("Position")}
          value={currentPosition}
          onChange={(position) => {
            const nextBadges = [...badges];
            nextBadges[index] = { ...currentBadge, position };
            updateData({ badges: nextBadges });
          }}
          options={positionOptions}
          columns={currentBadge.area === 'card-top' ? 3 : 4}
          visualType="badge-position"
        />
      </div>
    );
  };

  const texts = getCardTexts(mergedData);
  const buttons = Array.isArray(mergedData.buttons)
    ? mergedData.buttons
    : mergedData.button_text
      ? [
          {
            text: mergedData.button_text,
            url: mergedData.button_url || '',
            action: mergedData.button_action || '',
            variant: mergedData.button_variant || 'solid',
            size: mergedData.button_size || 'md',
            text_color: '',
            background_color: '',
            font_family: 'inherit',
            text_decoration: ['none'],
            icon: mergedData.button_icon || '',
            icon_position: mergedData.button_icon_position || 'right',
            icon_left: mergedData.button_icon_left || '',
            icon_right: mergedData.button_icon_right || '',
            new_tab: mergedData.button_new_tab || false,
          },
        ]
      : [];
  const badges = Array.isArray(mergedData.badges) ? mergedData.badges : [];

  const elements: Array<{
    label: string;
    textContent?: unknown;
    target: CardEditorTarget;
    onDelete: () => void;
  }> = [
    hasCardImageArea(mergedData) && {
      label: 'Image',
      target: { type: 'image' },
      onDelete: () =>
        removeElement({
          show_image: false,
          image: '',
          image_alt: '',
          badges: badges.filter((badge: any) => badge?.area === 'content'),
        }),
    },
    mergedData.icon && {
      label: 'Icon',
      target: { type: 'icon' },
      onDelete: () => removeElement({ icon: '' }),
    },
    mergedData.title && {
      label: 'Heading',
      textContent: mergedData.title,
      target: { type: 'heading' },
      onDelete: () => removeElement({ title: '' }),
    },
    ...texts.map((text: any, index: number) => ({
      label: 'Text',
      textContent: text.text,
      target: { type: 'text' as const, index },
      onDelete: () =>
        removeElement({
          texts: texts.filter(
            (__: any, itemIndex: number) => itemIndex !== index
          ),
          description: '',
        }),
    })),
    ...badges.map((badge: any, index: number) => ({
      label: 'Badge',
      textContent: badge.text,
      target: { type: 'badge' as const, index },
      onDelete: () =>
        removeElement({
          badges: badges.filter(
            (__: any, itemIndex: number) => itemIndex !== index
          ),
        }),
    })),
    ...buttons.map((button: any, index: number) => ({
      label: 'Button',
      textContent: button.text,
      target: { type: 'button' as const, index },
      onDelete: () =>
        removeElement({
          buttons: buttons.filter(
            (__: any, itemIndex: number) => itemIndex !== index
          ),
          button_text: '',
          button_url: '',
          button_action: '',
        }),
    })),
    mergedData.link_overlay && {
      label: 'Whole-card link',
      target: { type: 'link' },
      onDelete: () =>
        removeElement({
          link_overlay: false,
          link_overlay_url: '',
          link_overlay_action: '',
        }),
    },
  ].filter(Boolean) as Array<{
    label: string;
    textContent?: unknown;
    target: CardEditorTarget;
    onDelete: () => void;
  }>;
  const elementByKey = new Map(
    elements.map((element) => [getCardElementKey(element.target), element])
  );
  const cardElementItems = new Map(
    Array.from(elementByKey.entries()).map(([key, element]) => [
      key,
      {
        key,
        label: element.label,
        textContent: element.textContent,
        onEdit: () => onTargetChange(element.target),
        onDelete: element.onDelete,
      },
    ])
  );

  const handleCardElementDrop = (fromKey: string, targetKey: string) => {
    if (fromKey === targetKey) return;
    removeElement(
      movePluginElement(
        mergedData,
        fromKey,
        targetKey,
        getDefaultCardElementOrder(mergedData)
      )
    );
    setDraggedCardElement(null);
    setDragOverCardElement(null);
  };

  const addOptions: Array<{
    label: string;
    target: CardEditorTarget;
    show: boolean;
    values?: Record<string, any>;
  }> = [
    {
      label: 'Image',
      target: { type: 'image' },
      show: !mergedData.show_image && !mergedData.image,
      values: { show_image: true, image_position: 'top' },
    },
    {
      label: 'Icon',
      target: { type: 'icon' },
      show: !mergedData.icon,
      values: {
        icon: '⭐',
        icon_type: 'emoji',
        icon_size: 96,
        icon_position: 'top-left',
        icon_color: '',
        icon_background: false,
        icon_background_color: '',
        icon_background_radius: 'full',
      },
    },
    {
      label: 'Heading',
      target: { type: 'heading' },
      show: !mergedData.title,
      values: { title: translateSampleText("Heading", language) },
    },
    {
      label: 'Text',
      target: { type: 'text', index: texts.length },
      show: true,
      values: {
        texts: [
          ...texts,
          {
            text: translateSampleText("Text", language),
            text_color: '',
            font_family: 'inherit',
            text_decoration: ['none'],
          },
        ],
        description: '',
      },
    },
    {
      label: 'Badge',
      target: { type: 'badge', index: badges.length },
      show: true,
      values: {
        badges: [
          ...badges,
          {
            text: translateSampleText("Badge", language),
            variant: 'pill',
            icon: '',
            icon_position: 'left',
            icon_left: '',
            icon_right: '',
            area:
              mergedData.show_image || mergedData.image ? 'image' : 'card-top',
            position: 'top-right',
            background_color: '',
            text_color: '',
            font_family: 'inherit',
            text_decoration: ['none'],
            border_color: '',
            border_width: 'thin',
            border_radius: 'default',
            font_size: 'default',
            font_weight: '600',
          },
        ],
      },
    },
    {
      label: 'Button',
      target: { type: 'button', index: buttons.length },
      show: true,
      values: {
        buttons: [
          ...buttons,
          {
            text: translateSampleText("Button", language),
            url: '',
            action: '',
            variant: 'solid',
            size: 'md',
            text_color: '',
            background_color: '',
            font_family: 'inherit',
            text_decoration: ['none'],
            icon: '',
            icon_position: 'right',
            icon_left: '',
            icon_right: '',
            new_tab: false,
          },
        ],
        button_text: '',
        button_url: '',
        button_action: '',
        button_full_width: true,
      },
    },
    {
      label: 'Whole-card link',
      target: { type: 'link' },
      show: !mergedData.link_overlay,
      values: { link_overlay: true },
    },
  ];

  const addElement = (option: (typeof addOptions)[number]) => {
    if (option.values) {
      const merged = { ...mergedData, ...option.values };
      const orderedValues = {
        ...option.values,
        element_order: getNormalizedCardElementOrder(merged),
      };
      if (
        contentOnly &&
        onStructureChange &&
        !isBadgeOnlyChange(orderedValues)
      ) {
        onStructureChange(orderedValues);
      } else {
        updateData(orderedValues);
      }
    }
    setShowAddMenu(false);
    onTargetChange(option.target);
  };
  const addLayoutElement = (type: PluginLayoutElementType) => {
    removeElement(
      addPluginLayoutElement(
        mergedData,
        type,
        getDefaultCardElementOrder(mergedData)
      )
    );
    setShowAddMenu(false);
  };

  const renderCardImageEditor = () =>
    renderForm(
      'card-image',
      contentOnly
        ? [
            'image',
            'image_alt',
            'image_height',
            'image_focus_x',
            'image_focus_y',
            'image_scale',
            'image_padding',
            'image_border_radius',
          ]
        : CARD_IMAGE_FIELDS
    );
  let editorTitle = 'Card settings';
  let editorContent = (
    <>
      <AdvancedToggle
        isSelected={showAdvancedCardSettings}
        onChange={setShowAdvancedCardSettings}
        controls="card-settings-panel"
      />
      <div id="card-settings-panel">
        <div className="editor-section-label">
          {showAdvancedCardSettings ? text("Advanced") : text("Basics")}
        </div>
        {renderForm(
          showAdvancedCardSettings ? 'card-advanced' : 'card-basics',
          showAdvancedCardSettings ? CARD_ADVANCED_FIELDS : CARD_BASIC_FIELDS
        )}
      </div>
    </>
  );

  if (target.type === 'elements') {
    editorTitle = 'Card elements';
    editorContent = (
      <div className="editor-elements">
        <div className="editor-elements__header editor-elements__header--actions">
          <div className="editor-elements__add-wrap">
            <button
              type="button"
              className="editor-elements__add"
              onClick={() => setShowAddMenu((visible) => !visible)}
              aria-label={text("Add card element")}
              aria-expanded={showAddMenu}
              title={text("Add card element")}
            >
              +
            </button>
            {showAddMenu && (
              <div className="editor-elements__add-menu">
                {addOptions
                  .filter((option) => option.show)
                  .filter(
                    (option) =>
                      !contentOnly ||
                      [
                        'Image',
                        'Icon',
                        'Heading',
                        'Text',
                        'Badge',
                        'Button',
                      ].includes(option.label)
                  )
                  .map((option) => (
                    <button
                      key={`${option.target.type}-${text(option.label)}`}
                      type="button"
                      onClick={() => addElement(option)}
                    >
                      {text(option.label)}
                    </button>
                  ))}
                <button type="button" onClick={() => addLayoutElement('row')}>
                  {text("Row")}</button>
                <button
                  type="button"
                  onClick={() => addLayoutElement('column')}
                >
                  {text("Column")}</button>
                <button
                  type="button"
                  onClick={() => addLayoutElement('separator')}
                >
                  {text("Separator")}</button>
              </div>
            )}
          </div>
        </div>
        {getNormalizedCardElementOrder(mergedData).length > 0 ? (
          <div className="editor-elements__list">
            <PluginElementTree
              data={mergedData}
              order={getNormalizedCardElementOrder(mergedData)}
              items={cardElementItems}
              draggedKey={draggedCardElement}
              dropTargetKey={dragOverCardElement}
              onDraggedKeyChange={setDraggedCardElement}
              onDropTargetKeyChange={setDragOverCardElement}
              onMove={handleCardElementDrop}
              onDeleteLayout={(key) =>
                removeElement(
                  removePluginLayoutElement(
                    mergedData,
                    key,
                    getDefaultCardElementOrder(mergedData)
                  )
                )
              }
            />
          </div>
        ) : (
          <div className="editor-elements__empty">
            {text("Use + to add card content.")}</div>
        )}
      </div>
    );
  } else if (target.type === 'image') {
    editorTitle = 'Image';
    editorContent = renderCardImageEditor();
  } else if (target.type === 'icon') {
    editorTitle = 'Icon';
    editorContent = renderForm('card-icon', CARD_ICON_FIELDS);
  } else if (target.type === 'heading') {
    editorTitle = 'Heading';
    editorContent = renderForm('card-heading-style', [
      'title_size',
      'title_color',
      'title_font_family',
      'title_text_decoration',
    ]);
  } else if (target.type === 'text') {
    editorTitle = 'Text';
    editorContent =
      typeof target.index === 'number'
        ? renderArrayItemForm('card-text-style', 'texts', target.index, [
            'text_color',
            'font_family',
            'text_decoration',
          ])
        : renderForm('card-text-style', CARD_TEXT_FIELDS, {
            texts: ['text_color', 'font_family', 'text_decoration'],
          });
  } else if (target.type === 'badge') {
    editorTitle =
      typeof target.index === 'number' ? text('Badge {number}', { number: target.index + 1 }) : 'Badges';
    const selectedBadge =
      typeof target.index === 'number' ? badges[target.index] || {} : {};
    const isContentBadge = selectedBadge.area === 'content';
    const badgeFields = [
      'text',
      'variant',
      'icon',
      'icon_position',
      'icon_left',
      'icon_right',
      'area',
      'position',
      'background_color',
      'text_color',
      'font_family',
      'text_decoration',
      'border_color',
      'border_width',
      'border_radius',
      'font_size',
      'font_weight',
    ];
    editorContent =
      typeof target.index === 'number' ? (
        <>
          {renderArrayItemForm(
            'card-badges-style-before-position',
            'badges',
            target.index,
            [
              'text',
              'variant',
              'icon',
              'icon_position',
              'icon_left',
              'icon_right',
              'area',
            ]
          )}
          {!isContentBadge && renderBadgePositionControl(target.index)}
          {renderArrayItemForm(
            'card-badges-style-after-position',
            'badges',
            target.index,
            [
              'background_color',
              'text_color',
              'font_family',
              'text_decoration',
              'border_color',
              'border_width',
              'border_radius',
              'font_size',
              'font_weight',
            ]
          )}
          <AdvancedToggle
            isSelected={showAdvancedBadgeSettings}
            onChange={setShowAdvancedBadgeSettings}
            controls="card-badge-advanced-settings"
          />
          {showAdvancedBadgeSettings && (
            <div id="card-badge-advanced-settings">
              <div className="editor-section-label">{text("Advanced")}</div>
              {renderArrayItemForm(
                'card-badges-advanced',
                'badges',
                target.index,
                ['elevation', 'shadow', 'custom_css'],
                selectedBadge.area === 'content' ||
                  selectedBadge.variant === 'ghost' ||
                  selectedBadge.variant === 'outline'
                  ? { elevation: 0, shadow: 0 }
                  : { elevation: 3, shadow: 10 }
              )}
            </div>
          )}
        </>
      ) : (
        renderForm('card-badges-style', CARD_BADGE_FIELDS, {
          badges: badgeFields,
        })
      );
  } else if (target.type === 'button') {
    editorTitle =
      typeof target.index === 'number'
        ? text('Button {number}', { number: target.index + 1 })
        : 'Button';
    const buttonFields = [
      'text',
      'url',
      'new_tab',
      'variant',
      'size',
      'background_color',
      'text_color',
      'border_color',
      'border_width',
      'border_radius',
      'font_family',
      'text_decoration',
      'icon',
      'icon_position',
      'icon_left',
      'icon_right',
      'action',
    ];
    editorContent =
      typeof target.index === 'number'
        ? renderArrayItemForm(
            'card-button',
            'buttons',
            target.index,
            buttonFields
          )
        : renderForm(
            'card-button',
            contentOnly ? ['buttons'] : CARD_BUTTON_FIELDS
          );
  } else if (target.type === 'link') {
    editorTitle = 'Whole-card link';
    editorContent = renderForm(
      'card-link',
      contentOnly
        ? ['link_overlay_url', 'link_overlay_new_tab', 'link_overlay_action']
        : CARD_LINK_FIELDS
    );
  }

  return (
    <div className="block-editor block-editor--sectioned">
      {!embedded && (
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
                  {text("Card")}</button>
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
                {text("Card")}</span>
            )}
          </div>
        </div>
      )}

      <div
        className="editor-tabs"
        role="tablist"
        aria-label={text("Card editor sections")}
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
          {text("Card")}</button>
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
      {!embedded && onDelete && target.type === 'general' && (
        <div className="block-editor-danger-zone">
          <button
            onClick={onDelete}
            className="ui-button ui-button--danger ui-button--sm"
          >
            {text("Remove whole card")}</button>
        </div>
      )}
    </div>
  );
}
