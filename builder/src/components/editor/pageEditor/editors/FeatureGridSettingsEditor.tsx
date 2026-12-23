import { localizeSampleSchema, translateSampleText } from '../../../../utils/sampleContent';
import { useI18n } from "../../../../i18n";
import { useState } from 'react';
import type { Plugin } from '../../../../api/client';
import type { FeatureGridEditorTarget } from '../../LayoutCanvas';
import DynamicForm from '../../../form/DynamicForm';
import { IconPicker } from '../../../ui';
import {
  FEATURE_GRID_DESCRIPTION_FIELDS,
  FEATURE_GRID_GENERAL_FIELDS,
  FEATURE_GRID_SUBTITLE_FIELDS,
  FEATURE_GRID_TITLE_FIELDS,
} from '../fieldSets';
import EditorElementRow from '../EditorElementRow';
import {
  getDefaultsFromSchema,
  pickSchemaFields,
  pickUiFields,
} from '../schemaUtils';

interface FeatureGridSettingsEditorProps {
  plugin: Plugin;
  data: Record<string, any>;
  target: FeatureGridEditorTarget;
  onTargetChange: (target: FeatureGridEditorTarget) => void;
  parentLabel?: string;
  onParentSelect?: () => void;
  onChange: (data: Record<string, any>) => void;
  onDelete: () => void;
}

export default function FeatureGridSettingsEditor({
  plugin,
  data,
  target,
  onTargetChange,
  parentLabel,
  onParentSelect,
  onChange,
  onDelete,
}: FeatureGridSettingsEditorProps) {
  const { text, language } = useI18n();
  const [draggedElementKey, setDraggedElementKey] = useState<string | null>(
    null
  );
  const [dropElementKey, setDropElementKey] = useState<string | null>(null);
  const [draggedFeatureElementKey, setDraggedFeatureElementKey] = useState<
    string | null
  >(null);
  const [dropFeatureElementKey, setDropFeatureElementKey] = useState<
    string | null
  >(null);
  const mergedData = { ...getDefaultsFromSchema(plugin.schema, language), ...data };
  const features = Array.isArray(mergedData.features)
    ? mergedData.features
    : [];
  const updateData = (nextData: Record<string, any>) =>
    onChange({ ...mergedData, ...nextData });
  const renderForm = (key: string, fields: string[]) => (
    <DynamicForm
      key={key}
      schema={pickSchemaFields(plugin.schema, fields)}
      uiConfig={pickUiFields(plugin.ui_config, fields)}
      data={mergedData}
      onChange={(_nextData, changes) => updateData({
        ...changes,
        ...(Object.prototype.hasOwnProperty.call(changes || {}, 'card_background_color')
          ? { card_background_light_explicit: Boolean(changes.card_background_color) }
          : {}),
      })}
    />
  );
  const updateFeature = (index: number, feature: Record<string, any>) => {
    const nextFeatures = [...features];
    nextFeatures[index] = feature;
    updateData({ features: nextFeatures });
  };
  const getDefaultElementOrder = (sourceFeatures = features) => [
    'subtitle',
    'title',
    'description',
    ...sourceFeatures.map((_feature: any, index: number) => `feature:${index}`),
  ];
  const getNormalizedElementOrder = (
    sourceData: Record<string, any> = mergedData,
    sourceFeatures = features
  ) => {
    const visible = getDefaultElementOrder(sourceFeatures);
    const saved = Array.isArray(sourceData.element_order)
      ? sourceData.element_order
      : [];
    const order = saved.filter(
      (key: string, index: number) =>
        visible.includes(key) && saved.indexOf(key) === index
    );
    visible.forEach((key) => {
      if (!order.includes(key)) order.push(key);
    });
    return order;
  };
  const moveElement = (fromKey: string, toKey: string) => {
    if (fromKey === toKey) return;
    const order = getNormalizedElementOrder();
    const fromIndex = order.indexOf(fromKey);
    const toIndex = order.indexOf(toKey);
    if (fromIndex < 0 || toIndex < 0) return;
    const nextOrder = [...order];
    const [moved] = nextOrder.splice(fromIndex, 1);
    nextOrder.splice(toIndex, 0, moved);
    updateData({ element_order: nextOrder });
  };
  const getFeatureElementOrder = (feature: Record<string, any>): string[] => {
    const savedSharedOrder = Array.isArray(mergedData.card_element_order)
      ? mergedData.card_element_order
      : [];
    const sharedOrder =
      savedSharedOrder.length > 0
        ? savedSharedOrder
        : Array.isArray(features[0]?.element_order)
          ? features[0].element_order
          : [];
    const saved: string[] =
      sharedOrder.length > 0
        ? sharedOrder.filter(
            (key: unknown): key is string => typeof key === 'string'
          )
        : Array.isArray(feature.element_order)
          ? feature.element_order.filter(
              (key: unknown): key is string => typeof key === 'string'
            )
          : [];
    const visible = ['icon', 'title', 'description', 'link'];
    if (feature.image || saved.includes('image')) visible.splice(1, 0, 'image');
    const order = saved.filter(
      (key: string, index: number) =>
        visible.includes(key) && saved.indexOf(key) === index
    );
    visible.forEach((key) => {
      if (!order.includes(key)) order.push(key);
    });
    return order;
  };
  const moveFeatureElement = (
    featureIndex: number,
    fromKey: string,
    toKey: string
  ) => {
    if (fromKey === toKey) return;
    const feature = features[featureIndex] || {};
    const order = getFeatureElementOrder(feature);
    const fromIndex = order.indexOf(fromKey);
    const toIndex = order.indexOf(toKey);
    if (fromIndex < 0 || toIndex < 0) return;
    const nextOrder = [...order];
    const [moved] = nextOrder.splice(fromIndex, 1);
    nextOrder.splice(toIndex, 0, moved);
    updateData({
      card_element_order: nextOrder,
      features: features.map((item: Record<string, any>) => ({
        ...item,
        element_order: nextOrder,
      })),
    });
  };
  const addFeature = () => {
    const defaultFeature = plugin.ui_config?.fields?.features?.defaultItem || {
      icon: '⭐',
      icon_type: 'emoji',
      title: translateSampleText("New Feature", language),
      description: translateSampleText("Describe this feature...", language),
      link_url: '',
      link_text: 'Learn more',
    };
    const sharedOrder =
      features.length > 0
        ? getFeatureElementOrder(features[0])
        : ['icon', 'title', 'description', 'link'];
    const nextFeatures = [
      ...features,
      { ...localizeSampleSchema({ ...plugin.schema?.properties?.features?.items, default: defaultFeature }, language).default, element_order: sharedOrder },
    ];
    updateData({
      features: nextFeatures,
      card_element_order: sharedOrder,
      element_order: [
        ...getNormalizedElementOrder(),
        `feature:${nextFeatures.length - 1}`,
      ],
    });
    onTargetChange({
      type: 'feature',
      index: nextFeatures.length - 1,
      element: 'elements',
    });
  };
  const deleteFeature = (index: number) => {
    const nextOrder = getNormalizedElementOrder()
      .filter((key) => key !== `feature:${index}`)
      .map((key) => {
        const featureIndex = Number(key.replace('feature:', ''));
        return key.startsWith('feature:') && featureIndex > index
          ? `feature:${featureIndex - 1}`
          : key;
      });
    updateData({
      features: features.filter(
        (_: any, featureIndex: number) => featureIndex !== index
      ),
      element_order: nextOrder,
    });
    onTargetChange({ type: 'elements' });
  };

  const editElement = (key: string) => {
    if (key === 'subtitle') onTargetChange({ type: 'subtitle' });
    else if (key === 'title') onTargetChange({ type: 'title' });
    else if (key === 'description') onTargetChange({ type: 'description' });
    else {
      const index = Number(key.replace('feature:', ''));
      if (Number.isInteger(index)) {
        onTargetChange({ type: 'feature', index, element: 'general' });
      }
    }
  };
  const deleteElement = (key: string) => {
    if (key === 'subtitle') updateData({ section_subtitle: '' });
    else if (key === 'title') updateData({ section_title: '' });
    else if (key === 'description') updateData({ section_description: '' });
    else {
      const index = Number(key.replace('feature:', ''));
      if (Number.isInteger(index)) deleteFeature(index);
    }
  };
  const elementLabel = (key: string) => {
    if (key === 'subtitle') return 'Eyebrow text';
    if (key === 'title') return 'Heading';
    if (key === 'description') return 'Description';
    return 'Card';
  };
  const elementTextContent = (key: string) => {
    if (key === 'subtitle') return mergedData.section_subtitle;
    if (key === 'title') return mergedData.section_title;
    if (key === 'description') return mergedData.section_description;
    const index = Number(key.replace('feature:', ''));
    return features[index]?.title;
  };

  const elements = (
    <div className="editor-elements">
      <div className="editor-elements__header editor-elements__header--actions">
        <button
          type="button"
          className="editor-elements__add"
          onClick={addFeature}
          aria-label={text("Add feature")}
          title={text("Add feature")}
        >
          +
        </button>
      </div>
      <div className="editor-elements__list">
        {getNormalizedElementOrder().map((elementKey) => (
          <EditorElementRow
            key={elementKey}
            label={elementLabel(elementKey)}
            textContent={elementTextContent(elementKey)}
            onEdit={() => editElement(elementKey)}
            onDelete={
              (elementKey === 'subtitle' && !mergedData.section_subtitle) ||
              (elementKey === 'title' && !mergedData.section_title) ||
              (elementKey === 'description' && !mergedData.section_description)
                ? undefined
                : () => deleteElement(elementKey)
            }
            draggable={getNormalizedElementOrder().length > 1}
            isDragging={draggedElementKey === elementKey}
            isDropTarget={
              dropElementKey === elementKey && draggedElementKey !== elementKey
            }
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', elementKey);
              setDraggedElementKey(elementKey);
              setDropElementKey(elementKey);
            }}
            onDragOver={(event) => {
              if (!draggedElementKey) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
            }}
            onDragEnter={() => {
              if (draggedElementKey) setDropElementKey(elementKey);
            }}
            onDrop={(event) => {
              event.preventDefault();
              const fromKey =
                event.dataTransfer.getData('text/plain') || draggedElementKey;
              if (fromKey) moveElement(fromKey, elementKey);
              setDraggedElementKey(null);
              setDropElementKey(null);
            }}
            onDragEnd={() => {
              setDraggedElementKey(null);
              setDropElementKey(null);
            }}
          />
        ))}
      </div>
    </div>
  );

  let editorTitle = 'General settings';
  let editorContent = renderForm(
    'feature-grid-general',
    FEATURE_GRID_GENERAL_FIELDS
  );

  if (target.type === 'elements') {
    editorTitle = 'Elements';
    editorContent = elements;
  } else if (target.type === 'title') {
    editorTitle = 'Heading';
    editorContent = renderForm('feature-grid-title', FEATURE_GRID_TITLE_FIELDS);
  } else if (target.type === 'subtitle') {
    editorTitle = 'Eyebrow text';
    editorContent = renderForm(
      'feature-grid-subtitle',
      FEATURE_GRID_SUBTITLE_FIELDS
    );
  } else if (target.type === 'description') {
    editorTitle = 'Description';
    editorContent = renderForm(
      'feature-grid-description',
      FEATURE_GRID_DESCRIPTION_FIELDS
    );
  } else if (target.type === 'feature') {
    const featureIndex = Math.min(
      Math.max(target.index, 0),
      Math.max(features.length - 1, 0)
    );
    const itemSchema = plugin.schema?.properties?.features?.items || {
      type: 'object',
      properties: {},
    };
    const itemFields = plugin.ui_config?.fields?.features?.fields || {};
    const feature = features[featureIndex] || {};
    const renderFeatureForm = (key: string, fields: string[]) => (
      <DynamicForm
        key={key}
        schema={{
          ...itemSchema,
          properties: Object.fromEntries(
            Object.entries(itemSchema.properties || {}).filter(([fieldName]) =>
              fields.includes(fieldName)
            )
          ),
          required: (itemSchema.required || []).filter((fieldName: string) =>
            fields.includes(fieldName)
          ),
        }}
        uiConfig={{
          order: fields,
          groups: {},
          fields: Object.fromEntries(
            Object.entries(itemFields).filter(([fieldName]) =>
              fields.includes(fieldName)
            )
          ),
        }}
        data={feature}
        onChange={(_nextFeature, changes) =>
          updateFeature(featureIndex, { ...feature, ...changes })
        }
      />
    );

    editorTitle = 'Card';
    if (features.length === 0) {
      editorContent = elements;
    } else if (target.element === 'elements') {
      editorContent = (
        <div className="editor-elements">
          <div className="editor-elements__header">
            <span>{text("Card elements")}</span>
            {!getFeatureElementOrder(feature).includes('image') && (
              <button
                type="button"
                className="editor-elements__add"
                onClick={() => {
                  const nextOrder = [
                    ...getFeatureElementOrder(feature),
                    'image',
                  ];
                  updateData({
                    card_element_order: nextOrder,
                    features: features.map((item: Record<string, any>) => ({
                      ...item,
                      element_order: nextOrder,
                    })),
                  });
                  onTargetChange({
                    type: 'feature',
                    index: featureIndex,
                    element: 'image',
                  });
                }}
                aria-label={text("Add image")}
                title={text("Add image")}
              >
                +
              </button>
            )}
          </div>
          <div className="editor-elements__list">
            {getFeatureElementOrder(feature).map((elementKey) => {
              const label =
                elementKey === 'icon'
                  ? 'Icon'
                  : elementKey === 'image'
                    ? 'Image'
                    : elementKey === 'title'
                      ? 'Heading'
                      : elementKey === 'description'
                        ? 'Description'
                        : 'Link';
              const hasContent =
                elementKey === 'link'
                  ? feature.link_url || feature.link_text
                  : elementKey === 'image'
                    ? true
                    : Boolean(feature[elementKey]);
              return (
                <EditorElementRow
                  key={elementKey}
                  label={label}
                  textContent={
                    elementKey === 'title'
                      ? feature.title
                      : elementKey === 'description'
                        ? feature.description
                        : elementKey === 'link'
                          ? feature.link_text
                          : undefined
                  }
                  onEdit={() =>
                    onTargetChange({
                      type: 'feature',
                      index: featureIndex,
                      element: elementKey as
                        | 'icon'
                        | 'image'
                        | 'title'
                        | 'description'
                        | 'link',
                    })
                  }
                  onDelete={
                    hasContent
                      ? () => {
                          if (elementKey === 'image') {
                            const nextOrder = getFeatureElementOrder(
                              feature
                            ).filter((key) => key !== 'image');
                            updateData({
                              card_element_order: nextOrder,
                              features: features.map(
                                (item: Record<string, any>, index: number) => ({
                                  ...item,
                                  ...(index === featureIndex
                                    ? { image: '', image_alt: '' }
                                    : {}),
                                  element_order: nextOrder,
                                })
                              ),
                            });
                            return;
                          }
                          updateFeature(featureIndex, {
                            ...feature,
                            ...(elementKey === 'link'
                              ? { link_url: '', link_text: '' }
                              : { [elementKey]: '' }),
                          });
                        }
                      : undefined
                  }
                  draggable
                  isDragging={draggedFeatureElementKey === elementKey}
                  isDropTarget={
                    dropFeatureElementKey === elementKey &&
                    draggedFeatureElementKey !== elementKey
                  }
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', elementKey);
                    setDraggedFeatureElementKey(elementKey);
                    setDropFeatureElementKey(elementKey);
                  }}
                  onDragOver={(event) => {
                    if (!draggedFeatureElementKey) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                  }}
                  onDragEnter={() => {
                    if (draggedFeatureElementKey)
                      setDropFeatureElementKey(elementKey);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const fromKey =
                      event.dataTransfer.getData('text/plain') ||
                      draggedFeatureElementKey;
                    if (fromKey)
                      moveFeatureElement(featureIndex, fromKey, elementKey);
                    setDraggedFeatureElementKey(null);
                    setDropFeatureElementKey(null);
                  }}
                  onDragEnd={() => {
                    setDraggedFeatureElementKey(null);
                    setDropFeatureElementKey(null);
                  }}
                />
              );
            })}
          </div>
        </div>
      );
    } else if (target.element === 'general') {
      editorTitle = 'Card settings';
      editorContent = renderForm('feature-grid-card-settings', [
        'card_style',
        'card_hover',
        'card_hover_effect',
        'card_background_color',
        'card_padding',
        'card_border_color',
        'card_border_width',
        'card_border_radius',
        'card_shadow_size',
        'card_shadow_color',
      ]);
    } else if (target.element === 'icon') {
      editorTitle = 'Icon';
      editorContent = (
        <div className="form-field">
          <IconPicker
            label={text("Icon")}
            value={feature.icon || ''}
            onChange={(icon) =>
              updateFeature(featureIndex, { ...feature, icon })
            }
            onChangeWithType={(icon, iconType) =>
              updateFeature(featureIndex, {
                ...feature,
                icon,
                icon_type: iconType,
              })
            }
            mode="rich"
            allowUpload={false}
            description={itemSchema.properties?.icon?.description ? text(itemSchema.properties.icon.description) : undefined}
          />
          {feature.icon_type === 'image' && renderFeatureForm(`feature-grid-${featureIndex}-icon-image`, [
            'icon_image_scale', 'icon_image_focus_x', 'icon_image_focus_y',
          ])}
        </div>
      );
    } else if (target.element === 'image') {
      editorTitle = 'Image';
      editorContent = renderFeatureForm(`feature-grid-${featureIndex}-image`, [
        'image',
        'image_alt',
        'image_scale',
        'image_focus_x',
        'image_focus_y',
      ]);
    } else if (target.element === 'title') {
      editorTitle = 'Heading';
      editorContent = renderFeatureForm(`feature-grid-${featureIndex}-title`, [
        'title',
        'title_font_family',
        'title_text_decoration',
        'title_color',
      ]);
    } else if (target.element === 'description') {
      editorTitle = 'Description';
      editorContent = renderFeatureForm(
        `feature-grid-${featureIndex}-description`,
        [
          'description',
          'description_font_family',
          'description_text_decoration',
          'description_color',
        ]
      );
    } else {
      editorTitle = 'Link';
      editorContent = renderFeatureForm(`feature-grid-${featureIndex}-link`, [
        'link_text',
        'link_font_family',
        'link_text_decoration',
        'link_color',
        'link_url',
      ]);
    }
  }

  const isElementsMenu =
    target.type === 'elements' ||
    (target.type === 'feature' && target.element === 'elements');
  const isCardContext = target.type === 'feature';
  const cardIndex = isCardContext ? target.index : 0;
  const cardLabel = 'Card';
  const isCardElement =
    isCardContext &&
    target.element !== 'general' &&
    target.element !== 'elements';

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
          {target.type === 'general' || target.type === 'elements' ? (
            <span className="block-editor-title" aria-current="page">
              {text("Feature Grid")}</span>
          ) : (
            <>
              <button
                type="button"
                className="page-part-editor-breadcrumb-link"
                onClick={() => onTargetChange({ type: 'general' })}
              >
                {text("Feature Grid")}</button>
              <span
                className="page-part-editor-breadcrumb-separator"
                aria-hidden="true"
              >
                /
              </span>
              {isCardElement ? (
                <>
                  <button
                    type="button"
                    className="page-part-editor-breadcrumb-link"
                    onClick={() =>
                      onTargetChange({
                        type: 'feature',
                        index: cardIndex,
                        element: 'general',
                      })
                    }
                  >
                    {text(cardLabel)}
                  </button>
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
                  {text(isCardContext ? cardLabel : editorTitle)}
                </span>
              )}
            </>
          )}
        </div>
      </div>

      <div
        className="editor-tabs"
        role="tablist"
        aria-label={text("Feature Grid editor sections")}
      >
        <button
          type="button"
          className={
            isCardContext
              ? target.element === 'general'
                ? 'editor-tab editor-tab--active'
                : 'editor-tab'
              : target.type !== 'elements'
                ? 'editor-tab editor-tab--active'
                : 'editor-tab'
          }
          onClick={() =>
            isCardContext
              ? onTargetChange({
                  type: 'feature',
                  index: cardIndex,
                  element: 'general',
                })
              : onTargetChange({ type: 'general' })
          }
        >
          {isCardContext ? text("Card") : text("Grid")}
        </button>
        <button
          type="button"
          className={
            isElementsMenu ? 'editor-tab editor-tab--active' : 'editor-tab'
          }
          onClick={() =>
            isCardContext
              ? onTargetChange({
                  type: 'feature',
                  index: cardIndex,
                  element: 'elements',
                })
              : onTargetChange({ type: 'elements' })
          }
        >
          {text("Elements")}</button>
      </div>

      {!isElementsMenu && target.type !== 'general' && !(target.type === 'feature' && target.element === 'general') && (
        <div className="editor-section-title">{text(editorTitle)}</div>
      )}
      <div
        className={
          isElementsMenu ? 'editor-elements-panel' : 'editor-panel-flat'
        }
      >
        {editorContent}
      </div>
      {target.type === 'general' && (
        <div className="block-editor-danger-zone">
          <button
            onClick={onDelete}
            className="ui-button ui-button--danger ui-button--sm"
          >
            {text("Remove whole section")}</button>
        </div>
      )}
    </div>
  );
}
