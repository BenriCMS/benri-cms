import { localizeSampleSchema, translateSampleText } from '../../../../utils/sampleContent';
import { useI18n } from "../../../../i18n";
import { useState } from 'react';
import type { Plugin } from '../../../../api/client';
import { useTheme } from '../../../../contexts/ThemeContext';
import type { CounterEditorTarget } from '../../LayoutCanvas';
import DynamicForm from '../../../form/DynamicForm';
import AdvancedToggle from '../AdvancedToggle';
import EditorElementRow from '../EditorElementRow';
import {
  getDefaultsFromSchema,
  pickSchemaFields,
  pickUiFields,
} from '../schemaUtils';

interface CounterSettingsEditorProps {
  plugin: Plugin;
  data: Record<string, any>;
  target: CounterEditorTarget;
  onTargetChange: (target: CounterEditorTarget) => void;
  parentLabel?: string;
  onParentSelect?: () => void;
  onChange: (data: Record<string, any>) => void;
  onDelete: () => void;
}

const COUNTER_GENERAL_FIELDS = [
  'columns',
  'alignment',
  'gap',
  'number_size',
  'number_font_family',
  'description_size',
  'description_font_family',
  'number_color',
  'description_color',
  'background_color',
  'padding_top',
  'padding_bottom',
  'padding_horizontal',
  'max_width',
];

const NUMBER_STYLE_FIELDS = [
  'number_size',
  'number_font_family',
  'number_color',
];
const DESCRIPTION_STYLE_FIELDS = [
  'description_size',
  'description_font_family',
  'description_color',
];

const SIZE_TOKEN_VALUES: Record<string, number> = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 20,
  xl: 24,
  '2xl': 32,
  '3xl': 40,
  '4xl': 48,
  '5xl': 64,
};

export default function CounterSettingsEditor({
  plugin,
  data,
  target,
  onTargetChange,
  parentLabel,
  onParentSelect,
  onChange,
  onDelete,
}: CounterSettingsEditorProps) {
  const { text, language } = useI18n();
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [draggedCounterIndex, setDraggedCounterIndex] = useState<number | null>(
    null
  );
  const [dropCounterIndex, setDropCounterIndex] = useState<number | null>(null);
  const { themeColors } = useTheme();
  const mergedData = { ...getDefaultsFromSchema(plugin.schema, language), ...data };
  const items = Array.isArray(mergedData.items) ? mergedData.items : [];
  const applyToAll = mergedData.apply_to_all !== false;
  const updateData = (nextData: Record<string, any>) =>
    onChange({ ...mergedData, ...nextData });
  const itemSchema = plugin.schema?.properties?.items?.items || {
    type: 'object',
    properties: {},
  };
  const itemUiFields = plugin.ui_config?.fields?.items?.fields || {};

  const renderForm = (key: string, fields: string[]) => (
    <DynamicForm
      key={key}
      schema={pickSchemaFields(plugin.schema, fields)}
      uiConfig={pickUiFields(plugin.ui_config, fields)}
      data={mergedData}
      onChange={updateData}
    />
  );

  const updateItem = (index: number, nextItem: Record<string, any>) => {
    const nextItems = [...items];
    nextItems[index] = nextItem;
    updateData({ items: nextItems });
  };

  const activeNumberColor = (value?: unknown) =>
    typeof value === 'string' && value && value !== '#ffbd38' ? value : '';

  const textSizeValue = (value: unknown, fallback: number) => {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && value.trim()) {
      const tokenValue = SIZE_TOKEN_VALUES[value];
      if (tokenValue) return tokenValue;

      const numericValue = parseFloat(value);
      if (Number.isFinite(numericValue)) return numericValue;
    }
    return fallback;
  };

  const getEffectiveItemStyle = (item: Record<string, any>) => ({
    ...item,
    custom_style: true,
    number_size: textSizeValue(
      item.number_size || mergedData.number_size,
      64
    ),
    number_font_family:
      item.number_font_family || mergedData.number_font_family || 'inherit',
    number_color:
      activeNumberColor(item.number_color) ||
      activeNumberColor(mergedData.number_color) ||
      themeColors.accent ||
      themeColors.primary ||
      '#0a74da',
    description_size: textSizeValue(
      item.description_size || mergedData.description_size,
      24
    ),
    description_font_family:
      item.description_font_family ||
      mergedData.description_font_family ||
      'inherit',
    description_color:
      item.description_color ||
      mergedData.description_color ||
      themeColors.text ||
      '#073044',
  });

  const createDefaultItem = () => {
    const properties = localizeSampleSchema(itemSchema, language).properties || {};
    const item = Object.entries(properties).reduce<Record<string, any>>(
      (nextItem, [fieldName, fieldSchema]: [string, any]) => {
        if (fieldSchema.default !== undefined) {
          nextItem[fieldName] = JSON.parse(
            JSON.stringify(fieldSchema.default)
          );
        } else if (fieldSchema.type === 'boolean') {
          nextItem[fieldName] = false;
        } else if (fieldSchema.type === 'array') {
          nextItem[fieldName] = [];
        } else {
          nextItem[fieldName] = '';
        }
        return nextItem;
      },
      {}
    );
    return {
      ...item,
      number: '0',
      description: translateSampleText("Description", language),
    };
  };

  const addCounter = () => {
    const nextItems = [...items, createDefaultItem()];
    updateData({ items: nextItems });
    onTargetChange({
      type: 'text',
      index: nextItems.length - 1,
      field: 'number',
    });
  };

  const deleteCounter = (index: number) => {
    const nextItems = items.filter(
      (_item: any, itemIndex: number) => itemIndex !== index
    );
    updateData({ items: nextItems });
    onTargetChange({ type: 'elements' });
  };

  const moveCounter = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) return;
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= items.length ||
      toIndex >= items.length
    )
      return;
    const nextItems = [...items];
    const [movedItem] = nextItems.splice(fromIndex, 1);
    nextItems.splice(toIndex, 0, movedItem);
    updateData({ items: nextItems });
  };

  const renderItemStyleForm = (
    index: number,
    fields: string[],
    key: string
  ) => {
    const item = items[index] || {};
    const properties = localizeSampleSchema(itemSchema, language).properties || {};
    const effectiveItem = getEffectiveItemStyle(item);
    const pickStyleUpdates = (nextItem: Record<string, any>) =>
      fields.reduce<Record<string, any>>((updates, fieldName) => {
        updates[fieldName] = nextItem[fieldName] ?? '';
        return updates;
      }, {});
    const updateSelectedTextStyle = (nextItem: Record<string, any>) => {
      const styleUpdates = pickStyleUpdates(nextItem);
      const applyStyle = (currentItem: Record<string, any>) => ({
        ...currentItem,
        ...styleUpdates,
        custom_style: true,
      });

      if (applyToAll) {
        updateData({
          items: items.map((currentItem: Record<string, any>) =>
            applyStyle(currentItem)
          ),
        });
        return;
      }

      updateItem(index, applyStyle(item));
    };

    return (
      <DynamicForm
        key={key}
        schema={{
          ...itemSchema,
          properties: Object.fromEntries(
            Object.entries(properties).filter(([fieldName]) =>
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
            Object.entries(itemUiFields).filter(([fieldName]) =>
              fields.includes(fieldName)
            )
          ),
        }}
        data={effectiveItem}
        onChange={updateSelectedTextStyle}
      />
    );
  };

  const elements = (
    <div className="editor-elements">
      <div className="editor-elements__header">
        <span>{text("Counters")}</span>
        <button
          type="button"
          className="editor-elements__add"
          onClick={addCounter}
          aria-label={text("Add counter")}
          title={text("Add counter")}
        >
          +
        </button>
      </div>
      <div className="editor-elements__list">
        {items.length > 0 ? (
          items.map((item: any, index: number) => (
            <div
              className="editor-element-group"
              key={`counter-${index}`}
              onDragOver={(event) => {
                if (draggedCounterIndex === null) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
              }}
              onDragEnter={() => {
                if (draggedCounterIndex !== null) setDropCounterIndex(index);
              }}
              onDrop={(event) => {
                event.preventDefault();
                const fromIndex = Number(
                  event.dataTransfer.getData('text/plain')
                );
                if (Number.isInteger(fromIndex)) moveCounter(fromIndex, index);
                setDraggedCounterIndex(null);
                setDropCounterIndex(null);
              }}
            >
              <EditorElementRow
                label={text("Counter {value0}", { value0: index + 1 })}
                onDelete={() => deleteCounter(index)}
                editable={false}
                draggable={items.length > 1}
                isDragging={draggedCounterIndex === index}
                isDropTarget={
                  dropCounterIndex === index && draggedCounterIndex !== index
                }
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', String(index));
                  setDraggedCounterIndex(index);
                  setDropCounterIndex(index);
                }}
                onDragEnd={() => {
                  setDraggedCounterIndex(null);
                  setDropCounterIndex(null);
                }}
              />
              <div className="editor-element-group__children">
                <EditorElementRow
                  label={text("Number")}
                  textContent={item.number}
                  onEdit={() =>
                    onTargetChange({ type: 'text', index, field: 'number' })
                  }
                />
                <EditorElementRow
                  label={text("Description")}
                  textContent={item.description}
                  onEdit={() =>
                    onTargetChange({
                      type: 'text',
                      index,
                      field: 'description',
                    })
                  }
                />
              </div>
            </div>
          ))
        ) : (
          <div className="editor-elements__empty">
            {text("Use + to add a counter.")}</div>
        )}
      </div>
    </div>
  );

  const advancedContent = (
    <div className="counter-advanced-fields">
      <div className="form-field">
        <button
          type="button"
          className={`form-switch ${applyToAll ? 'form-switch--selected' : ''}`}
          onClick={() => updateData({ apply_to_all: !applyToAll })}
          aria-pressed={applyToAll}
          data-selected={applyToAll || undefined}
        >
          <span className="form-switch-track" aria-hidden="true">
            <span className="form-switch-thumb" />
          </span>
          <span className="form-switch-label">{text("Apply to all counters")}</span>
        </button>
        <p className="form-field-description">
          {text("When enabled, selected text settings update every counter of the same kind.")}</p>
      </div>

      <div className="form-field">
        <label>{text("Custom CSS Class")}</label>
        <input
          type="text"
          value={(mergedData.custom_class ?? '') as string}
          onChange={(event) =>
            updateData({ custom_class: event.target.value })
          }
          className="ui-field-input"
        />
      </div>
    </div>
  );

  let editorTitle = 'General settings';
  let editorContent = renderForm('counter-general', COUNTER_GENERAL_FIELDS);
  const isTextTarget = target.type === 'text';

  if (target.type === 'elements') {
    editorTitle = 'Counters';
    editorContent = elements;
  } else if (isTextTarget) {
    const textIndex = Math.min(
      Math.max(target.index, 0),
      Math.max(items.length - 1, 0)
    );
    const item = items[textIndex] || {};
    const isNumber = target.field === 'number';
    const fields = isNumber ? NUMBER_STYLE_FIELDS : DESCRIPTION_STYLE_FIELDS;
    editorTitle = text(isNumber ? 'Number {number}' : 'Description {number}', { number: textIndex + 1 });
    editorContent = (
      <>
        {renderItemStyleForm(
          textIndex,
          fields,
          `counter-item-${target.field}-${textIndex}`
        )}
        {!item.custom_style && (
          <p className="form-field-description">
            {applyToAll
              ? text("These controls update every counter of the same kind.")
              : text("These controls will customize only this counter.")}
          </p>
        )}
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
          {isTextTarget ? (
            <>
              <button
                type="button"
                className="page-part-editor-breadcrumb-link"
                onClick={() => onTargetChange({ type: 'elements' })}
              >
                {text("Counters")}</button>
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
              {text("Counters")}</span>
          )}
        </div>
      </div>

      <div
        className="editor-tabs"
        role="tablist"
        aria-label={text("Counter editor sections")}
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
        <div className="editor-section-title">{text(editorTitle)}</div>
      )}
      <div
        className={
          target.type === 'elements' ? 'editor-elements-panel' : 'editor-panel-flat'
        }
      >
        {editorContent}
        {target.type !== 'elements' && (
          <>
            <AdvancedToggle
              isSelected={showAdvanced}
              onChange={setShowAdvanced}
              controls="counter-advanced-settings"
            />
            {showAdvanced && (
              <div
                id="counter-advanced-settings"
                className="counter-advanced-panel"
              >
                {advancedContent}
              </div>
            )}
          </>
        )}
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
