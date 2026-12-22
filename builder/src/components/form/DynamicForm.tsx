import { Input, Textarea, NativeSelect } from '../ui/primitives';
import { localizeSampleSchema } from '../../utils/sampleContent';
import { useI18n } from "../../i18n";
import { useEffect, useRef, useState } from 'react';
import { SwitchButton, SwitchField } from 'react-aria-components';
import { themesApi, type CustomFontConfig } from '../../api/client';
import RichTextEditor from './RichTextEditor';
import { formatEnumLabel, resolveEnumValue } from './enumUtils';
import { shouldUseSpacingControl } from './fieldRouting';
import MediaPicker from './MediaPicker';
import SliderControl from '../ui/SliderControl';
import {
  GradientPicker,
  SpacingControl,
  VisualSelect,
  IconPicker,
  // HORIZONTAL_ALIGN_OPTIONS,
  // VERTICAL_ALIGN_OPTIONS,
  // BUTTON_STYLE_OPTIONS,
  // HEIGHT_OPTIONS,
  // WIDTH_OPTIONS,
  // SIZE_OPTIONS,
} from '../ui';
import { useTheme } from '../../contexts/ThemeContext';
import {
  installFontCatalogLink,
  SITE_FONT_CHOICES,
} from '../../utils/fontCatalog';
import './DynamicForm.css';
import AppearanceColorPicker from '../ui/AppearanceColorPicker';

const ENUM_SLIDER_ORDERS = [
  ['auto', 'xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl'],
  ['none', 'xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl', '4xl', 'full'],
  ['thin', 'normal', 'thick'],
  ['compact', 'normal', 'tall'],
  ['tight', 'normal', 'relaxed', 'loose'],
  ['narrow', 'medium', 'wide', 'full'],
];

const ENUM_SLIDER_NEUTRAL_VALUES = new Set(['default', 'theme-default']);
const TEXT_DECORATION_OPTIONS = ['bold', 'italic', 'underline'] as const;

function isTextDecorationEnum(values: any[]): values is string[] {
  return TEXT_DECORATION_OPTIONS.every((option) => values.includes(option));
}

function TextDecorationTiles({
  selectedValues,
  onToggle,
}: {
  selectedValues: string[];
  onToggle: (option: string) => void;
}) {
  const { text } = useI18n();
  const enumLabel = (value: unknown) => text(formatEnumLabel(value));
  return (
    <div className="form-text-decoration" role="group" aria-label={text("Text style")}>
      {TEXT_DECORATION_OPTIONS.map((option) => (
        <button
          key={option}
          type="button"
          className={`form-text-decoration__tile form-text-decoration__tile--${option}`}
          aria-label={enumLabel(option)}
          aria-pressed={selectedValues.includes(option)}
          title={enumLabel(option)}
          onClick={() => onToggle(option)}
        >
          <span aria-hidden="true">
            {option === 'bold' ? 'B' : option === 'italic' ? 'I' : 'U'}
          </span>
        </button>
      ))}
    </div>
  );
}

const POSITION_OPTION_DESCRIPTIONS: Record<string, string> = {
  static: 'Sits in the page flow and scrolls away with the content.',
  sticky: 'Scrolls normally until it reaches the top, then stays visible.',
  fixed: 'Stays pinned to the top of the viewport at all times.',
};

const IMAGE_FIELD_EXCLUSIONS = [
  'action',
  'alt',
  'aspect',
  'border',
  'enabled',
  'fit',
  'height',
  'icon',
  'meta',
  'opacity',
  'overlay',
  'padding',
  'position',
  'size',
  'style',
  'text',
  'width',
];

function isImageSourceField(
  fieldName: string,
  fieldSchema: any,
  fieldUi: any
): boolean {
  if (fieldSchema?.type !== 'string') return false;
  if (fieldUi?.type === 'image' || fieldUi?.type === 'media') return true;

  const normalizedName = fieldName.toLowerCase();
  const containsImageWord =
    /(^|_)(image|photo|avatar|poster|thumbnail)(_|$)/.test(normalizedName);
  if (!containsImageWord) return false;

  return !IMAGE_FIELD_EXCLUSIONS.some((excluded) =>
    normalizedName.includes(`_${excluded}`)
  );
}

interface DynamicFormProps {
  schema: any; // JSON Schema
  uiConfig: any; // UI configuration
  data: Record<string, any>;
  onChange: (data: Record<string, any>, changes: Record<string, any>) => void;
  validationErrors?: Record<string, string>;
}

function CollapsibleFormGroup({
  label,
  defaultOpen = false,
  children,
}: {
  label: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <details
      className="form-group form-group--collapsible"
      open={isOpen}
      onToggle={(event) => setIsOpen(event.currentTarget.open)}
    >
      <summary className="form-group-title">{label}</summary>
      {children}
    </details>
  );
}

export default function DynamicForm({
  schema,
  uiConfig,
  data,
  onChange,
  validationErrors = {},
}: DynamicFormProps) {
  const { text, language } = useI18n();
  schema = localizeSampleSchema(schema, language);
  const enumLabel = (value: unknown) => text(formatEnumLabel(value));
  const { themeColors } = useTheme();
  const [customFont, setCustomFont] = useState<CustomFontConfig | null>(null);
  const [draggedArrayItem, setDraggedArrayItem] = useState<{
    fieldName: string;
    index: number;
  } | null>(null);
  const [dragOverArrayItem, setDragOverArrayItem] = useState<{
    fieldName: string;
    index: number;
  } | null>(null);

  // Initialize form data with defaults from schema
  // Note: Parent should use `key` prop to force remount when switching items
  const getInitialData = () => {
    const initializedData = { ...(data || {}) };
    const properties = schema?.properties || {};
    for (const [key, propSchema] of Object.entries(properties)) {
      const prop = propSchema as any;
      if (!(key in initializedData)) {
        if (prop.type === 'array' && !Array.isArray(initializedData[key])) {
          initializedData[key] = [];
        } else if (prop.default !== undefined) {
          initializedData[key] = prop.default;
        }
      }
    }
    return initializedData;
  };

  const [formData, setFormData] = useState<Record<string, any>>(getInitialData);
  const formRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const needsFontSelect = Object.values(uiConfig?.fields || {}).some(
      (field: any) => field?.type === 'font-select'
    );
    if (!needsFontSelect) return;

    installFontCatalogLink();
    let cancelled = false;
    themesApi
      .getActiveConfig()
      .then((config) => {
        if (!cancelled) setCustomFont(config.custom_font ?? null);
      })
      .catch(() => {
        if (!cancelled) setCustomFont(null);
      });

    return () => {
      cancelled = true;
    };
  }, [uiConfig]);

  const handleChange = (field: string, value: any) => {
    const newData = { ...formData, [field]: value };
    setFormData(newData);
    // Call onChange immediately to update parent state
    onChange(newData, { [field]: value });
  };

  const handleChanges = (updates: Record<string, any>) => {
    const newData = { ...formData, ...updates };
    setFormData(newData);
    onChange(newData, updates);
  };

  const moveArrayItem = (
    fieldName: string,
    arrayValue: any[],
    fromIndex: number,
    toIndex: number
  ) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    const newArray = [...arrayValue];
    const [movedItem] = newArray.splice(fromIndex, 1);
    if (!movedItem) return;
    newArray.splice(toIndex, 0, movedItem);
    handleChange(fieldName, newArray);
  };

  // Extract properties from JSON Schema
  const properties = schema?.properties || {};
  const order = uiConfig?.order || schema?.order || Object.keys(properties);
  const groups = uiConfig?.groups || {};
  const getFontOptions = () => [
    { value: 'inherit', label: text('Use site font'), stack: 'inherit' },
    ...SITE_FONT_CHOICES.map((font) => ({
      value: font.stack,
      label: font.label,
      stack: font.stack,
    })),
    ...(customFont
      ? [
          {
            value: `'${customFont.family}', var(--theme-font-body)`,
            label: customFont.family,
            stack: `'${customFont.family}', var(--theme-font-body)`,
          },
        ]
      : []),
  ];

  if (!schema || !properties || Object.keys(properties).length === 0) {
    return <div className="dynamic-form">{text("No schema or properties found")}</div>;
  }

  if (!order || order.length === 0) {
    return <div className="dynamic-form">{text("No fields to display")}</div>;
  }

  // Get visual select options based on enum values from schema
  const getVisualSelectOptions = (enumValues?: any[]) => {
    // If we have enum values from schema, use them for visual select
    if (enumValues && enumValues.length > 0) {
      return enumValues.map((value: unknown) => ({
        value: String(value),
        label: enumLabel(value),
      }));
    }

    return null;
  };
  const isBadgePositionField = (fieldName: string, enumValues?: any[]) => {
    if (fieldName !== 'position' || !Array.isArray(enumValues)) return false;
    return ['top-left', 'top-right', 'bottom-left', 'bottom-right'].every(
      (value) => enumValues.includes(value)
    );
  };

  // Render a single field
  const renderField = (fieldName: string) => {
    const fieldSchema = properties[fieldName];
    if (!fieldSchema) {
      return null;
    }

    const fieldUi = uiConfig?.fields?.[fieldName] || {};
    const fieldType = fieldSchema.type || 'string';
    const uiFieldType = fieldUi.type || fieldType; // Allow UI to override field type
    const label = text(fieldUi.label || formatFieldLabel(fieldName));
    const placeholder = text(fieldUi.placeholder || 'Placeholder text');
    const enumValues = fieldSchema.enum;
    const itemEnumValues = fieldSchema.items?.enum;

    // Check conditional display logic (showWhen)
    if (fieldUi.showWhen) {
      // showWhen can be an object with multiple conditions that all must be met
      const conditions = fieldUi.showWhen;
      const shouldShow = Object.entries(conditions).every(
        ([conditionField, expectedValue]) => {
          const actualValue = formData[conditionField];

          // Handle array of allowed values
          if (Array.isArray(expectedValue)) {
            return expectedValue.includes(actualValue);
          }

          // Handle single value
          return actualValue === expectedValue;
        }
      );

      if (!shouldShow) {
        return null;
      }
    }

    if (isImageSourceField(fieldName, fieldSchema, fieldUi)) {
      return (
        <div key={fieldName} className="form-field">
          <MediaPicker
            label={label}
            value={(formData[fieldName] ?? '') as string}
            onChange={(value) => handleChange(fieldName, value)}
            placeholder={placeholder}
            description={fieldSchema.description ? text(fieldSchema.description) : undefined}
          />
        </div>
      );
    }

    // Handle color picker
    if (
      uiFieldType === 'color' ||
      (fieldName.includes('color') && !fieldName.includes('gradient'))
    ) {
      const themeDefaultColor = getThemeTextColor(
        fieldName,
        fieldUi.themeColor,
        themeColors
      );
      return (
        <div key={fieldName} className="form-field" data-form-field={fieldName}>
          <AppearanceColorPicker
            showAlpha={fieldUi.showAlpha === true}
            label={label}
            data={formData}
            field={fieldName}
            onChange={handleChanges}
            defaultColor={fieldSchema.default || themeDefaultColor}
          />
        </div>
      );
    }

    // Handle gradient picker
    if (uiFieldType === 'gradient' || fieldName.includes('gradient')) {
      return (
        <div key={fieldName} className="form-field" data-form-field={fieldName}>
          <GradientPicker
            label={label}
            value={(formData[fieldName] ?? '') as string}
            onChange={(value) => handleChange(fieldName, value)}
            themeColors={themeColors}
          />
        </div>
      );
    }

    // Handle spacing control
    const usesInferredSpacingControl =
      !uiFieldType &&
      fieldType === 'string' &&
      (fieldName.includes('padding') ||
        fieldName.includes('margin') ||
        fieldName.includes('gap'));
    if (
      uiFieldType === 'spacing' ||
      usesInferredSpacingControl
    ) {
    if (shouldUseSpacingControl(fieldName, fieldType, uiFieldType)) {
      return (
        <div key={fieldName} className="form-field">
          <SpacingControl
            label={label}
            value={formData[fieldName] ?? ''}
            onChange={(value) => handleChange(fieldName, value)}
            placeholder={placeholder}
          />
        </div>
      );
    }
  }

    // Handle status toggle (draft/published)
    if (fieldSchema['ui:widget'] === 'status-toggle') {
      const isPublished = formData[fieldName] === 'published';
      return (
        <div key={fieldName} className="form-field status-toggle-field">
          <label>{label}</label>
          <div className="status-toggle-container">
            <button
              type="button"
              className={`status-toggle ${isPublished ? 'published' : 'draft'}`}
              onClick={() =>
                handleChange(fieldName, isPublished ? 'draft' : 'published')
              }
            >
              <span className="status-toggle-track">
                <span className="status-toggle-thumb" />
              </span>
              <span className="status-toggle-label">
                {isPublished ? text("✓ Published") : text("Draft")}
              </span>
            </button>
          </div>
        </div>
      );
    }

    if (fieldType === 'boolean' && uiFieldType === 'switch') {
      const isSelected = !!formData[fieldName];
      return (
        <div key={fieldName} className="form-field">
          <SwitchField
            isSelected={isSelected}
            onChange={(nextValue) => handleChange(fieldName, nextValue)}
          >
            <SwitchButton className="form-switch">
              <span className="form-switch-track" aria-hidden="true">
                <span className="form-switch-thumb" />
              </span>
              <span className="form-switch-label">{label}</span>
            </SwitchButton>
          </SwitchField>
          {fieldSchema.description && (
            <p className="form-field-description">{text(fieldSchema.description)}</p>
          )}
        </div>
      );
    }

    if (fieldName === 'position' && enumValues && Array.isArray(enumValues)) {
      return (
        <div key={fieldName} className="form-field">
          <label>{label}</label>
          <div className="form-column-options">
            {enumValues.map((enumValue: string) => (
              <button
                key={enumValue}
                type="button"
                className={`form-column-option ${formData[fieldName] === enumValue ? 'form-column-option--selected' : ''}`}
                onClick={() => handleChange(fieldName, enumValue)}
              >
                <span className="form-column-option-label">
                  {enumLabel(enumValue)}
                </span>
                <span className="form-column-option-description">
                  {text(POSITION_OPTION_DESCRIPTIONS[enumValue] || fieldSchema.description || '')}
                </span>
              </button>
            ))}
          </div>
        </div>
      );
    }

    const sliderEnumValues = getEnumSliderValues(
      enumValues,
      fieldUi.visualType
    );
    if (sliderEnumValues) {
      const currentIndex = Math.max(
        enumValues.indexOf(
          formData[fieldName] ?? fieldSchema.default ?? enumValues[0]
        ),
        0
      );
      const isFontSizeSlider =
        fieldUi.fontSize === true ||
        label.trim().toLowerCase() === 'font size' ||
        fieldName === 'title_size';
      const fontSizeValue = isFontSizeSlider
        ? getFontSizePixels(
            formData[fieldName] ?? fieldSchema.default ?? enumValues[0]
          )
        : null;

      return (
        <div key={fieldName} className="form-field">
          <SliderControl
            label={label}
            min={isFontSizeSlider ? 8 : 0}
            max={isFontSizeSlider ? 96 : enumValues.length - 1}
            step={1}
            value={isFontSizeSlider ? (fontSizeValue ?? 16) : currentIndex}
            displayValue={isFontSizeSlider
              ? `${fontSizeValue ?? 16}px`
              : enumLabel(enumValues[currentIndex])}
            onChange={(value) => handleChange(
              fieldName,
              isFontSizeSlider ? `${value}px` : enumValues[value]
            )}
          />
        </div>
      );
    }

    // Handle visual select (alignment, button styles, sizes, etc.)
    const visualOptions = getVisualSelectOptions(enumValues);
    const isBadgePosition = isBadgePositionField(fieldName, enumValues);
    if (uiFieldType === 'visual-select' || visualOptions) {
      const options =
        fieldUi.options ||
        visualOptions ||
        enumValues?.map((v: string) => ({ value: v, label: enumLabel(v) })) ||
        [];
      return (
        <div key={fieldName} className="form-field">
          <VisualSelect
            label={label}
            value={String(formData[fieldName] ?? '')}
            onChange={(value) => {
              handleChange(fieldName, resolveEnumValue(enumValues, value));
              const scrollTarget = fieldUi.scrollTo?.[value];
              if (typeof scrollTarget === 'string') {
                requestAnimationFrame(() => {
                  requestAnimationFrame(() => {
                    formRef.current
                      ?.querySelector<HTMLElement>(
                        `[data-form-field="${scrollTarget}"]`
                      )
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  });
                });
              }
            }}
            options={options}
            columns={fieldUi.columns || (isBadgePosition ? 4 : undefined)}
            visualType={
              fieldUi.visualType ||
              (isBadgePosition ? 'badge-position' : undefined)
            }
          />
        </div>
      );
    }

    // Handle enum fields (dropdown/select) - fallback for enums without visual options
    if (enumValues && Array.isArray(enumValues)) {
      return (
        <div key={fieldName} className="form-field">
          <label>{label}</label>
          <NativeSelect
            value={formData[fieldName] ?? enumValues[0] ?? ''}
            onChange={(e) =>
              handleChange(
                fieldName,
                resolveEnumValue(enumValues, e.target.value)
              )
            }
            className="ui-field-input"
          >
            {enumValues.map((enumValue: any) => (
              <option key={enumValue} value={enumValue}>
                {enumLabel(enumValue)}
              </option>
            ))}
          </NativeSelect>
          {fieldSchema.description && (
            <p className="form-field-description">{text(fieldSchema.description)}</p>
          )}
        </div>
      );
    }

    // Handle array fields (list of inputs)
    if (fieldType === 'array') {
      const arrayValue = Array.isArray(formData[fieldName])
        ? formData[fieldName]
        : [];
      if (itemEnumValues && Array.isArray(itemEnumValues)) {
        const selectedValues =
          arrayValue.length > 0 ? arrayValue : fieldSchema.default || [];
        const toggleValue = (option: string) => {
          const currentValues = Array.isArray(selectedValues)
            ? selectedValues
            : [];
          const isSelected = currentValues.includes(option);
          let nextValues = isSelected
            ? currentValues.filter((value: string) => value !== option)
            : [...currentValues, option];

          if (option === 'none' && !isSelected) {
            nextValues = ['none'];
          } else {
            nextValues = nextValues.filter((value: string) => value !== 'none');
          }

          handleChange(
            fieldName,
            nextValues.length > 0 ? nextValues : ['none']
          );
        };

        return (
          <div key={fieldName} className="form-field">
            <label>{label}</label>
            {isTextDecorationEnum(itemEnumValues) ? (
              <TextDecorationTiles
                selectedValues={selectedValues}
                onToggle={toggleValue}
              />
            ) : (
              <div className="form-checkbox-group">
                {itemEnumValues.map((option: string) => (
                  <label key={option} className="form-checkbox-label">
                    <Input
                      type="checkbox"
                      checked={selectedValues.includes(option)}
                      onChange={() => toggleValue(option)}
                      className="form-checkbox"
                    />
                    <span className="form-checkbox-text">
                      {enumLabel(option)}
                    </span>
                  </label>
                ))}
              </div>
            )}
            {fieldSchema.description && (
              <p className="form-field-description">
                {text(fieldSchema.description)}
              </p>
            )}
          </div>
        );
      }
      const itemSchema = fieldSchema.items;
      const isObjectArray =
        itemSchema?.type === 'object' && itemSchema?.properties;
      const itemUiConfig = fieldUi.fields || {}; // UI config for item fields
      const itemLabel = fieldUi.itemLabel || 'Item';
      const showItemNumber = itemLabel.trim().toLowerCase() !== 'text';

      // Array of objects (e.g., menu_items with label, url, etc.)
      if (isObjectArray) {
        const itemProperties = itemSchema.properties || {};
        const arrayFieldClassName = fieldName
          .replace(/[^a-z0-9_-]/gi, '-')
          .toLowerCase();

        return (
          <div key={fieldName} className="form-field">
            <label>{label}</label>
            <div className="array-field array-field--objects">
              {arrayValue.length === 0 ? (
                <div className="array-empty">
                  {text("No items. Use the add button to create one.")}</div>
              ) : (
                arrayValue.map((item: any, index: number) => {
                  const isDragging =
                    draggedArrayItem?.fieldName === fieldName &&
                    draggedArrayItem.index === index;
                  const isDropTarget =
                    dragOverArrayItem?.fieldName === fieldName &&
                    dragOverArrayItem.index === index &&
                    !isDragging;

                  return (
                    <div
                      key={index}
                      className={[
                        'array-object-item',
                        isDragging ? 'array-object-item--dragging' : '',
                        isDropTarget ? 'array-object-item--drop-target' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      onDragOver={(event) => {
                        if (draggedArrayItem?.fieldName !== fieldName) return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                      }}
                      onDragEnter={() => {
                        if (draggedArrayItem?.fieldName === fieldName) {
                          setDragOverArrayItem({ fieldName, index });
                        }
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        if (draggedArrayItem?.fieldName === fieldName) {
                          moveArrayItem(
                            fieldName,
                            arrayValue,
                            draggedArrayItem.index,
                            index
                          );
                        }
                        setDraggedArrayItem(null);
                        setDragOverArrayItem(null);
                      }}
                    >
                      <div className="array-object-header">
                        <div className="array-object-heading">
                          {arrayValue.length > 1 && (
                            <button
                              type="button"
                              className="array-object-drag-handle"
                              draggable
                              onDragStart={(event) => {
                                event.dataTransfer.effectAllowed = 'move';
                                event.dataTransfer.setData(
                                  'text/plain',
                                  `${fieldName}:${index}`
                                );
                                setDraggedArrayItem({ fieldName, index });
                                setDragOverArrayItem({ fieldName, index });
                              }}
                              onDragEnd={() => {
                                setDraggedArrayItem(null);
                                setDragOverArrayItem(null);
                              }}
                              aria-label={text("Move {value0}{value1}", { value0: text(itemLabel), value1: showItemNumber ? ` ${index + 1}` : '' })}
                              title={text("Drag to reorder")}
                            />
                          )}
                          <span className="array-object-title">
                            {text(itemLabel)}
                            {showItemNumber ? ` ${index + 1}` : ''}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const newArray = arrayValue.filter(
                              (_: any, i: number) => i !== index
                            );
                            handleChange(fieldName, newArray);
                          }}
                          className="ui-button ui-button--danger ui-button--sm"
                        >
                          {text("Remove")}</button>
                      </div>
                      <div
                        className={`array-object-fields array-object-fields--${arrayFieldClassName}`}
                      >
                        {Object.entries(itemProperties).map(
                          ([propName, propSchema]: [string, any]) => {
                            const propUi = itemUiConfig[propName] || {};
                            const propLabel =
                              text(propUi.label || formatFieldLabel(propName));
                            const propPlaceholder = text(propUi.placeholder || '');
                            const propType = propSchema.type || 'string';
                            const propEnum = propSchema.enum;
                            const currentValue =
                              item?.[propName] ?? propSchema.default ?? '';
                            const isBadgePosition = isBadgePositionField(
                              propName,
                              propEnum
                            );

                            if (propUi.type === 'hidden') {
                              return null;
                            }

                            if (propUi.showWhen) {
                              const shouldShow = Object.entries(
                                propUi.showWhen
                              ).every(([conditionField, expectedValue]) => {
                                const actualValue = item?.[conditionField];
                                return Array.isArray(expectedValue)
                                  ? expectedValue.includes(actualValue)
                                  : actualValue === expectedValue;
                              });
                              if (!shouldShow) return null;
                            }

                            if (
                              isImageSourceField(propName, propSchema, propUi)
                            ) {
                              return (
                                <div
                                  key={propName}
                                  className="form-field form-field--full-width"
                                >
                                  <MediaPicker
                                    compact
                                    label={propLabel}
                                    value={currentValue}
                                    onChange={(value: string) => {
                                      const newArray = [...arrayValue];
                                      newArray[index] = {
                                        ...item,
                                        [propName]: value,
                                      };
                                      handleChange(fieldName, newArray);
                                    }}
                                    placeholder={propPlaceholder}
                                    description={propSchema.description ? text(propSchema.description) : undefined}
                                  />
                                </div>
                              );
                            }

                            if (
                              propUi.type === 'color' ||
                              (propName.includes('color') &&
                                !propName.includes('gradient'))
                            ) {
                              return (
                                <div key={propName} className="form-field">
                                  <AppearanceColorPicker
                                    showAlpha={propUi.showAlpha === true}
                                    label={propLabel}
                                    data={item}
                                    field={propName}
                                    onChange={(updates) => {
                                      const newArray = [...arrayValue];
                                      newArray[index] = {
                                        ...item,
                                        ...updates,
                                      };
                                      handleChange(fieldName, newArray);
                                    }}
                                    defaultColor={
                                      propSchema.default ||
                                      getThemeTextColor(
                                        propName,
                                        propUi.themeColor ||
                                          (itemLabel.trim().toLowerCase() ===
                                            'text' && propName === 'text_color'
                                            ? 'text_muted'
                                            : undefined),
                                        themeColors
                                      )
                                    }
                                  />
                                </div>
                              );
                            }

                            if (propUi.type === 'font-select') {
                              const fontOptions = getFontOptions();
                              return (
                                <div key={propName} className="form-field">
                                  <label>{propLabel}</label>
                                  <NativeSelect
                                    value={
                                      currentValue ??
                                      propSchema.default ??
                                      'inherit'
                                    }
                                    onChange={(event) => {
                                      const newArray = [...arrayValue];
                                      newArray[index] = {
                                        ...item,
                                        [propName]: event.target.value,
                                      };
                                      handleChange(fieldName, newArray);
                                    }}
                                    className="ui-field-input"
                                  >
                                    {fontOptions.map((font) => (
                                      <option
                                        key={font.value}
                                        value={font.value}
                                        style={{ fontFamily: font.stack }}
                                      >
                                        {font.label}
                                      </option>
                                    ))}
                                  </NativeSelect>
                                </div>
                              );
                            }

                            // Render field based on type
                            if (propType === 'boolean') {
                              return (
                                <div
                                  key={propName}
                                  className="form-field form-field--inline"
                                >
                                  <label className="form-checkbox-label">
                                    <Input
                                      type="checkbox"
                                      checked={item?.[propName] || false}
                                      onChange={(e) => {
                                        const newArray = [...arrayValue];
                                        newArray[index] = {
                                          ...item,
                                          [propName]: e.target.checked,
                                        };
                                        handleChange(fieldName, newArray);
                                      }}
                                      className="form-checkbox"
                                    />
                                    <span className="form-checkbox-text">
                                      {propLabel}
                                    </span>
                                  </label>
                                </div>
                              );
                            }

                            if (propUi.type === 'visual-select') {
                              return (
                                <div key={propName} className="form-field">
                                  <VisualSelect
                                    label={propLabel}
                                    value={currentValue}
                                    onChange={(value) => {
                                      const newArray = [...arrayValue];
                                      newArray[index] = {
                                        ...item,
                                        [propName]: value,
                                      };
                                      handleChange(fieldName, newArray);
                                    }}
                                    options={
                                      propUi.options ||
                                      getVisualSelectOptions(propEnum) ||
                                      []
                                    }
                                    columns={
                                      propUi.columns ||
                                      (isBadgePosition ? 4 : undefined)
                                    }
                                    visualType={
                                      propUi.visualType ||
                                      (isBadgePosition
                                        ? 'badge-position'
                                        : undefined)
                                    }
                                  />
                                </div>
                              );
                            }

                            if (propEnum && Array.isArray(propEnum)) {
                              return (
                                <div key={propName} className="form-field">
                                  <label>{propLabel}</label>
                                  <NativeSelect
                                    value={currentValue}
                                    onChange={(e) => {
                                      const newArray = [...arrayValue];
                                      newArray[index] = {
                                        ...item,
                                        [propName]: e.target.value,
                                      };
                                      handleChange(fieldName, newArray);
                                    }}
                                    className="ui-field-input"
                                  >
                                    <option value="">{text("Select...")}</option>
                                    {propEnum.map((enumValue: string) => (
                                      <option key={enumValue} value={enumValue}>
                                        {enumLabel(enumValue)}
                                      </option>
                                    ))}
                                  </NativeSelect>
                                </div>
                              );
                            }

                            // Nested array of objects (e.g., submenu with label, url, description, icon)
                            if (propType === 'array') {
                              const nestedEnumValues = propSchema.items?.enum;
                              if (
                                nestedEnumValues &&
                                Array.isArray(nestedEnumValues)
                              ) {
                                const selectedValues = Array.isArray(
                                  currentValue
                                )
                                  ? currentValue
                                  : propSchema.default || [];
                                const toggleValue = (option: string) => {
                                  const currentValues = Array.isArray(
                                    selectedValues
                                  )
                                    ? selectedValues
                                    : [];
                                  const isSelected =
                                    currentValues.includes(option);
                                  let nextValues = isSelected
                                    ? currentValues.filter(
                                        (value: string) => value !== option
                                      )
                                    : [...currentValues, option];

                                  if (option === 'none' && !isSelected) {
                                    nextValues = ['none'];
                                  } else {
                                    nextValues = nextValues.filter(
                                      (value: string) => value !== 'none'
                                    );
                                  }

                                  const newArray = [...arrayValue];
                                  newArray[index] = {
                                    ...item,
                                    [propName]:
                                      nextValues.length > 0
                                        ? nextValues
                                        : ['none'],
                                  };
                                  handleChange(fieldName, newArray);
                                };

                                return (
                                  <div key={propName} className="form-field">
                                    <label>{propLabel}</label>
                                    {isTextDecorationEnum(nestedEnumValues) ? (
                                      <TextDecorationTiles
                                        selectedValues={selectedValues}
                                        onToggle={toggleValue}
                                      />
                                    ) : (
                                      <div className="form-checkbox-group">
                                        {nestedEnumValues.map(
                                          (option: string) => (
                                            <label
                                              key={option}
                                              className="form-checkbox-label"
                                            >
                                              <Input
                                                type="checkbox"
                                                checked={selectedValues.includes(
                                                  option
                                                )}
                                                onChange={() =>
                                                  toggleValue(option)
                                                }
                                                className="form-checkbox"
                                              />
                                              <span className="form-checkbox-text">
                                                {enumLabel(option)}
                                              </span>
                                            </label>
                                          )
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              }

                              const nestedValue = Array.isArray(
                                item?.[propName]
                              )
                                ? item[propName]
                                : [];
                              const nestedItemSchema = propSchema.items;
                              const isNestedObjectArray =
                                nestedItemSchema?.type === 'object' &&
                                nestedItemSchema?.properties;

                              if (isNestedObjectArray) {
                                // Full object editing for nested items
                                const nestedProperties =
                                  nestedItemSchema.properties || {};
                                return (
                                  <div
                                    key={propName}
                                    className="form-field form-field--full-width"
                                  >
                                    <label>{propLabel}</label>
                                    <div className="array-field array-field--nested-objects">
                                      {nestedValue.map(
                                        (
                                          nestedItem: any,
                                          nestedIndex: number
                                        ) => (
                                          <div
                                            key={nestedIndex}
                                            className="nested-object-item"
                                          >
                                            <div className="nested-object-header">
                                              <span>
                                                {text("Item {value0}", { value0: nestedIndex + 1 })}
                                              </span>
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  const newNestedArray =
                                                    nestedValue.filter(
                                                      (_: any, i: number) =>
                                                        i !== nestedIndex
                                                    );
                                                  const newArray = [
                                                    ...arrayValue,
                                                  ];
                                                  newArray[index] = {
                                                    ...item,
                                                    [propName]: newNestedArray,
                                                  };
                                                  handleChange(
                                                    fieldName,
                                                    newArray
                                                  );
                                                }}
                                                className="ui-button ui-button--danger ui-button--xs"
                                              >
                                                ×
                                              </button>
                                            </div>
                                            <div className="nested-object-fields">
                                              {Object.entries(
                                                nestedProperties
                                              ).map(
                                                ([
                                                  nestedPropName,
                                                  nestedPropSchema,
                                                ]: [string, any]) => {
                                                  const nestedPropType =
                                                    nestedPropSchema.type ||
                                                    'string';
                                                  const nestedPropLabel = text(formatFieldLabel(nestedPropName));
                                                  const nestedCurrentValue =
                                                    nestedItem?.[
                                                      nestedPropName
                                                    ] ?? '';

                                                  if (
                                                    isImageSourceField(
                                                      nestedPropName,
                                                      nestedPropSchema,
                                                      {}
                                                    )
                                                  ) {
                                                    return (
                                                      <div
                                                        key={nestedPropName}
                                                        className="form-field form-field--full-width"
                                                      >
                                                        <MediaPicker
                                                          compact
                                                          label={
                                                            nestedPropLabel
                                                          }
                                                          value={
                                                            nestedCurrentValue
                                                          }
                                                          onChange={(
                                                            value: string
                                                          ) => {
                                                            const newNestedArray =
                                                              [...nestedValue];
                                                            newNestedArray[
                                                              nestedIndex
                                                            ] = {
                                                              ...nestedItem,
                                                              [nestedPropName]:
                                                                value,
                                                            };
                                                            const newArray = [
                                                              ...arrayValue,
                                                            ];
                                                            newArray[index] = {
                                                              ...item,
                                                              [propName]:
                                                                newNestedArray,
                                                            };
                                                            handleChange(
                                                              fieldName,
                                                              newArray
                                                            );
                                                          }}
                                                        />
                                                      </div>
                                                    );
                                                  }

                                                  // Icon field as dropdown
                                                  if (
                                                    nestedPropName === 'icon'
                                                  ) {
                                                    return (
                                                      <div
                                                        key={nestedPropName}
                                                        className="form-field"
                                                      >
                                                        <IconPicker
                                                          label={
                                                            nestedPropLabel
                                                          }
                                                          value={
                                                            nestedCurrentValue
                                                          }
                                                          onChange={(value) => {
                                                            const newNestedArray =
                                                              [...nestedValue];
                                                            newNestedArray[
                                                              nestedIndex
                                                            ] = {
                                                              ...nestedItem,
                                                              [nestedPropName]:
                                                                value,
                                                            };
                                                            const newArray = [
                                                              ...arrayValue,
                                                            ];
                                                            newArray[index] = {
                                                              ...item,
                                                              [propName]:
                                                                newNestedArray,
                                                            };
                                                            handleChange(
                                                              fieldName,
                                                              newArray
                                                            );
                                                          }}
                                                        />
                                                      </div>
                                                    );
                                                  }

                                                  return (
                                                    <div
                                                      key={nestedPropName}
                                                      className="form-field"
                                                    >
                                                      <label>
                                                        {nestedPropLabel}
                                                      </label>
                                                      <Input
                                                        type={
                                                          nestedPropType ===
                                                          'number'
                                                            ? 'number'
                                                            : 'text'
                                                        }
                                                        value={
                                                          nestedCurrentValue
                                                        }
                                                        onChange={(e) => {
                                                          const newNestedArray =
                                                            [...nestedValue];
                                                          const newValue =
                                                            nestedPropType ===
                                                            'number'
                                                              ? Number(
                                                                  e.target.value
                                                                )
                                                              : e.target.value;
                                                          newNestedArray[
                                                            nestedIndex
                                                          ] = {
                                                            ...nestedItem,
                                                            [nestedPropName]:
                                                              newValue,
                                                          };
                                                          const newArray = [
                                                            ...arrayValue,
                                                          ];
                                                          newArray[index] = {
                                                            ...item,
                                                            [propName]:
                                                              newNestedArray,
                                                          };
                                                          handleChange(
                                                            fieldName,
                                                            newArray
                                                          );
                                                        }}
                                                        placeholder={
                                                          nestedPropLabel
                                                        }
                                                        className="ui-field-input"
                                                      />
                                                    </div>
                                                  );
                                                }
                                              )}
                                            </div>
                                          </div>
                                        )
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          // Create new nested item with defaults
                                          const newNestedItem: Record<
                                            string,
                                            any
                                          > = {};
                                          Object.entries(
                                            nestedProperties
                                          ).forEach(
                                            ([np, ns]: [string, any]) => {
                                              newNestedItem[np] =
                                                ns.default ?? '';
                                            }
                                          );
                                          const newNestedArray = [
                                            ...nestedValue,
                                            newNestedItem,
                                          ];
                                          const newArray = [...arrayValue];
                                          newArray[index] = {
                                            ...item,
                                            [propName]: newNestedArray,
                                          };
                                          handleChange(fieldName, newArray);
                                        }}
                                        className="ui-button ui-button--secondary ui-button--xs"
                                      >
                                        {text("+ Add Submenu Item")}</button>
                                    </div>
                                  </div>
                                );
                              }

                              // Simple array of strings fallback
                              return (
                                <div key={propName} className="form-field">
                                  <label>{propLabel}</label>
                                  <div className="array-field array-field--nested">
                                    {nestedValue.map(
                                      (
                                        nestedItem: any,
                                        nestedIndex: number
                                      ) => (
                                        <div
                                          key={nestedIndex}
                                          className="array-item"
                                        >
                                          <Input
                                            type="text"
                                            value={
                                              typeof nestedItem === 'string'
                                                ? nestedItem
                                                : nestedItem?.label || ''
                                            }
                                            onChange={(e) => {
                                              const newNestedArray = [
                                                ...nestedValue,
                                              ];
                                              newNestedArray[nestedIndex] =
                                                e.target.value;
                                              const newArray = [...arrayValue];
                                              newArray[index] = {
                                                ...item,
                                                [propName]: newNestedArray,
                                              };
                                              handleChange(fieldName, newArray);
                                            }}
                                            placeholder={text("Item {value0}", { value0: nestedIndex + 1 })}
                                            className="ui-field-input"
                                          />
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const newNestedArray =
                                                nestedValue.filter(
                                                  (_: any, i: number) =>
                                                    i !== nestedIndex
                                                );
                                              const newArray = [...arrayValue];
                                              newArray[index] = {
                                                ...item,
                                                [propName]: newNestedArray,
                                              };
                                              handleChange(fieldName, newArray);
                                            }}
                                            className="ui-button ui-button--danger ui-button--sm"
                                          >
                                            ×
                                          </button>
                                        </div>
                                      )
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const newNestedArray = [
                                          ...nestedValue,
                                          '',
                                        ];
                                        const newArray = [...arrayValue];
                                        newArray[index] = {
                                          ...item,
                                          [propName]: newNestedArray,
                                        };
                                        handleChange(fieldName, newArray);
                                      }}
                                      className="ui-button ui-button--secondary ui-button--xs"
                                    >
                                      {text("+ Add")}</button>
                                  </div>
                                </div>
                              );
                            }

                            // Icon field as dropdown
                            if (
                              propName === 'icon' ||
                              propUi.type === 'phosphor-icon' ||
                              propUi.type === 'phosphor-icon-rich'
                            ) {
                              return (
                                <div key={propName} className="form-field">
                                  <IconPicker
                                    label={propLabel}
                                    value={currentValue}
                                    mode={
                                      propUi.type === 'phosphor-icon-rich'
                                        ? 'rich'
                                        : 'name'
                                    }
                                    allowUpload={propUi.type !== 'phosphor-icon-rich'}
                                    onChange={(value) => {
                                      const newArray = [...arrayValue];
                                      newArray[index] = {
                                        ...item,
                                        [propName]: value,
                                      };
                                      handleChange(fieldName, newArray);
                                    }}
                                  />
                                </div>
                              );
                            }

                            if (propUi.type === 'textarea') {
                              return (
                                <div
                                  key={propName}
                                  className="form-field form-field--full-width"
                                >
                                  <label>{propLabel}</label>
                                  <Textarea
                                    value={currentValue}
                                    onChange={(e) => {
                                      const newArray = [...arrayValue];
                                      newArray[index] = {
                                        ...item,
                                        [propName]: e.target.value,
                                      };
                                      handleChange(fieldName, newArray);
                                    }}
                                    placeholder={propPlaceholder}
                                    className="ui-field-textarea"
                                    rows={propUi.rows || 4}
                                  />
                                </div>
                              );
                            }

                            // Default: text input
                            return (
                              <div key={propName} className="form-field">
                                <label>{propLabel}</label>
                                <Input
                                  type={
                                    propType === 'number' ? 'number' : 'text'
                                  }
                                  value={currentValue}
                                  onChange={(e) => {
                                    const newArray = [...arrayValue];
                                    const newValue =
                                      propType === 'number'
                                        ? Number(e.target.value)
                                        : e.target.value;
                                    newArray[index] = {
                                      ...item,
                                      [propName]: newValue,
                                    };
                                    handleChange(fieldName, newArray);
                                  }}
                                  placeholder={propPlaceholder}
                                  className="ui-field-input"
                                />
                              </div>
                            );
                          }
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <button
                type="button"
                onClick={() => {
                  // Create new item with default values from schema
                  const newItem: Record<string, any> = {};
                  Object.entries(itemProperties).forEach(
                    ([propName, propSchema]: [string, any]) => {
                      if (propSchema.default !== undefined) {
                        newItem[propName] = propSchema.default;
                      } else if (propSchema.type === 'array') {
                        newItem[propName] = [];
                      } else if (propSchema.type === 'boolean') {
                        newItem[propName] = false;
                      } else {
                        newItem[propName] = '';
                      }
                    }
                  );
                  const newArray = [...arrayValue, newItem];
                  handleChange(fieldName, newArray);
                }}
                className="ui-button ui-button--secondary ui-button--sm"
              >
                {text("+ Add")} {text(itemLabel)}
              </button>
            </div>
            {fieldSchema.description && (
              <p className="form-field-description">
                {text(fieldSchema.description)}
              </p>
            )}
          </div>
        );
      }

      // Simple array of strings/numbers
      return (
        <div key={fieldName} className="form-field">
          <label>{label}</label>
          <div className="array-field">
            {arrayValue.length === 0 ? (
              <div className="array-empty">
                {text("No items. Click \"Add Item\" to add one.")}</div>
            ) : (
              arrayValue.map((item: any, index: number) => (
                <div key={index} className="array-item">
                  <Input
                    type="text"
                    value={item || ''}
                    onChange={(e) => {
                      const newArray = [...arrayValue];
                      newArray[index] = e.target.value;
                      handleChange(fieldName, newArray);
                    }}
                    placeholder={placeholder || text("Item {value0}", { value0: index + 1 })}
                    className="ui-field-input"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const newArray = arrayValue.filter(
                        (_: any, i: number) => i !== index
                      );
                      handleChange(fieldName, newArray);
                    }}
                    className="ui-button ui-button--danger ui-button--sm"
                  >
                    {text("Remove")}</button>
                </div>
              ))
            )}
            <button
              type="button"
              onClick={() => {
                const newArray = [...arrayValue, ''];
                handleChange(fieldName, newArray);
              }}
              className="ui-button ui-button--secondary ui-button--sm"
            >
              {text("Add Item")}</button>
          </div>
          {fieldSchema.description && (
            <p className="form-field-description">{text(fieldSchema.description)}</p>
          )}
        </div>
      );
    }

    if (uiFieldType === 'font-select') {
      const fontOptions = getFontOptions();

      return (
        <div key={fieldName} className="form-field">
          <label>{label}</label>
          <NativeSelect
            value={formData[fieldName] ?? fieldSchema.default ?? 'inherit'}
            onChange={(e) => handleChange(fieldName, e.target.value)}
            className="ui-field-input"
          >
            {fontOptions.map((font) => (
              <option
                key={font.value}
                value={font.value}
                style={{ fontFamily: font.stack }}
              >
                {font.label}
              </option>
            ))}
          </NativeSelect>
          {fieldSchema.description && (
            <p className="form-field-description">{text(fieldSchema.description)}</p>
          )}
        </div>
      );
    }

    if (
      uiFieldType === 'phosphor-icon' ||
      uiFieldType === 'phosphor-icon-rich'
    ) {
      return (
        <div key={fieldName} className="form-field">
          <IconPicker
            label={label}
            value={formData[fieldName] ?? ''}
            mode={uiFieldType === 'phosphor-icon-rich' ? 'rich' : 'name'}
            allowUpload={uiFieldType !== 'phosphor-icon-rich'}
            onChange={(value) => handleChange(fieldName, value)}
            description={fieldSchema.description ? text(fieldSchema.description) : undefined}
          />
        </div>
      );
    }

    if (uiFieldType === 'icon-picker') {
      return (
        <div key={fieldName} className="form-field">
          <IconPicker
            label={label}
            value={formData[fieldName] ?? ''}
            onChange={(value) => handleChange(fieldName, value)}
            onChangeWithType={(value, type) =>
              handleChanges({ [fieldName]: value, icon_type: type })
            }
            mode="rich"
            description={fieldSchema.description ? text(fieldSchema.description) : undefined}
          />
        </div>
      );
    }

    if (uiFieldType === 'icon-picker-no-upload') {
      return (
        <div key={fieldName} className="form-field">
          <IconPicker
            label={label}
            value={formData[fieldName] ?? ''}
            onChange={(value) => handleChange(fieldName, value)}
            onChangeWithType={(value, type) =>
              handleChanges({ [fieldName]: value, icon_type: type })
            }
            mode="rich"
            allowUpload={false}
            description={fieldSchema.description ? text(fieldSchema.description) : undefined}
          />
        </div>
      );
    }

    // Handle rich text editor
    if (uiFieldType === 'richtext') {
      return (
        <div key={fieldName} className="form-field">
          <label>{label}</label>
          <RichTextEditor
            value={(formData[fieldName] ?? '') as string}
            onChange={(value) => handleChange(fieldName, value)}
            placeholder={placeholder}
          />
          {fieldSchema.description && (
            <p className="form-field-description">{text(fieldSchema.description)}</p>
          )}
        </div>
      );
    }

    // Handle textarea
    if (uiFieldType === 'textarea') {
      return (
        <div key={fieldName} className="form-field">
          <label>{label}</label>
          <Textarea
            value={(formData[fieldName] ?? '') as string}
            onChange={(e) => handleChange(fieldName, e.target.value)}
            placeholder={placeholder}
            className="ui-field-textarea"
            rows={fieldUi.rows || 4}
          />
          {fieldSchema.description && (
            <p className="form-field-description">{text(fieldSchema.description)}</p>
          )}
        </div>
      );
    }

    // Handle range/slider
    if (
      uiFieldType === 'range' ||
      (fieldType === 'number' &&
        fieldSchema.minimum !== undefined &&
        fieldSchema.maximum !== undefined)
    ) {
      const min = fieldSchema.minimum ?? fieldUi.min ?? 0;
      const max = fieldSchema.maximum ?? fieldUi.max ?? 100;
      const step = fieldSchema.multipleOf ?? fieldUi.step ?? (max <= 1 ? 0.01 : 1);
      const currentValue = formData[fieldName] ?? fieldSchema.default ?? min;
      const suffix = fieldUi.suffix || '';

      return (
        <div key={fieldName} className="form-field">
          <SliderControl
            label={label}
            min={min}
            max={max}
            step={step}
            value={Number(currentValue)}
            displayValue={`${currentValue}${suffix}`}
            onChange={(value) => handleChange(fieldName, value)}
          />
          {fieldSchema.description && (
            <p className="form-field-description">{text(fieldSchema.description)}</p>
          )}
        </div>
      );
    }

    // Check if field has validation error
    const hasError = !!validationErrors[fieldName];
    const isRequired = schema?.required?.includes(fieldName);

    // Default field rendering
    return (
      <div
        key={fieldName}
        className={`form-field ${hasError ? 'form-field--error' : ''}`}
      >
        <label>
          {label}
          {isRequired && <span className="form-field-required">*</span>}
        </label>
        {fieldType === 'string' && (
          <Input
            type="text"
            value={(formData[fieldName] ?? fieldSchema.default ?? '') as string}
            onChange={(e) => handleChange(fieldName, e.target.value)}
            placeholder={placeholder}
            className={`ui-field-input ${hasError ? 'ui-field-input--error' : ''}`}
          />
        )}
        {(fieldType === 'number' || fieldType === 'integer') && (
          <Input
            type="number"
            value={formData[fieldName] ?? ''}
            onChange={(e) =>
              handleChange(
                fieldName,
                e.target.value ? Number(e.target.value) : undefined
              )
            }
            placeholder={placeholder}
            className={`ui-field-input ${hasError ? 'ui-field-input--error' : ''}`}
            step={
              fieldSchema.multipleOf || (fieldType === 'integer' ? 1 : 'any')
            }
            min={fieldSchema.minimum}
            max={fieldSchema.maximum}
          />
        )}
        {fieldType === 'boolean' && (
          <label className="form-checkbox-label">
            <Input
              type="checkbox"
              checked={formData[fieldName] || false}
              onChange={(e) => handleChange(fieldName, e.target.checked)}
              className="form-checkbox"
            />
            <span className="form-checkbox-text">
              {text(fieldSchema.description || 'Enable')}
            </span>
          </label>
        )}
        {fieldType === 'object' && (
          <Textarea
            value={JSON.stringify(formData[fieldName] || {}, null, 2)}
            onChange={(e) => {
              try {
                const parsed = JSON.parse(e.target.value);
                handleChange(fieldName, parsed);
              } catch {
                // Invalid JSON, ignore
              }
            }}
            placeholder={placeholder}
            className={`ui-field-textarea ${hasError ? 'ui-field-input--error' : ''}`}
            rows={4}
          />
        )}
        {hasError && (
          <p className="form-field-error">{validationErrors[fieldName]}</p>
        )}
        {!hasError && fieldType !== 'boolean' && fieldSchema.description && (
          <p className="form-field-description">{text(fieldSchema.description)}</p>
        )}
      </div>
    );
  };

  // Group fields if groups are defined. Groups are inserted where their first
  // field appears in the configured order so disclosures stay near related fields.
  const groupByField = new Map<
    string,
    { key: string; config: any; fields: string[] }
  >();

  if (Object.keys(groups).length > 0) {
    Object.entries(groups).forEach(([groupKey, groupConfig]: [string, any]) => {
      const groupFields = groupConfig.fields || [];
      const visibleFields = groupFields.filter(
        (f: string) => order.includes(f) && properties[f]
      );

      if (visibleFields.length === 0) return;

      const group = {
        key: groupKey,
        config: groupConfig,
        fields: visibleFields,
      };
      visibleFields.forEach((fieldName: string) => {
        groupByField.set(fieldName, group);
      });
    });
  }

  const renderedGroups = new Set<string>();
  const content = order.map((fieldName: string) => {
    if (!properties[fieldName]) return null;

    const group = groupByField.get(fieldName);
    if (!group) return renderField(fieldName);
    if (renderedGroups.has(group.key)) return null;

    renderedGroups.add(group.key);
    const fields = (
      <div className="form-group-fields">
        {group.fields.map((name: string) => renderField(name))}
      </div>
    );

    if (group.config.collapsible) {
      return (
        <CollapsibleFormGroup
          key={group.key}
          label={text(group.config.label || group.key)}
          defaultOpen={group.config.defaultOpen === true}
        >
          {fields}
        </CollapsibleFormGroup>
      );
    }

    return (
      <div key={group.key} className="form-group">
        <h3 className="form-group-title">{text(group.config.label || group.key)}</h3>
        {fields}
      </div>
    );
  });

  return (
    <div ref={formRef} className="dynamic-form">
      {content}
    </div>
  );
}

function getEnumSliderValues(
  enumValues?: any[],
  visualType?: string
): string[] | null {
  if (
    !enumValues ||
    enumValues.length < 2 ||
    !enumValues.every((value) => typeof value === 'string')
  ) {
    return null;
  }

  const values = enumValues as string[];
  if (visualType === 'columns') return null;

  // Explicit size controls are always ordered scales. Keeping this decision in
  // the shared renderer means plugin schemas no longer need button-by-button fixes.
  if (visualType === 'size') {
    return values;
  }

  const comparableValues = values.filter(
    (value) => !ENUM_SLIDER_NEUTRAL_VALUES.has(value)
  );
  const matchingOrder = ENUM_SLIDER_ORDERS.find((order) => {
    const indices = comparableValues.map((value) => order.indexOf(value));
    return (
      indices.every((index) => index >= 0) &&
      indices.every(
        (index, position) => position === 0 || index > indices[position - 1]
      )
    );
  });

  return matchingOrder ? values : null;
}

function getFontSizePixels(value: unknown): number {
  if (typeof value !== 'string') return 16;

  const pixelMatch = value.trim().match(/^(\d+(?:\.\d+)?)px$/i);
  if (pixelMatch) {
    return Math.min(96, Math.max(8, Math.round(Number(pixelMatch[1]))));
  }

  const tokenPixels: Record<string, number> = {
    xs: 12,
    sm: 14,
    md: 16,
    lg: 20,
    xl: 24,
    '2xl': 32,
    '3xl': 40,
    '4xl': 48,
    '5xl': 64,
    '6xl': 80,
  };

  return tokenPixels[value] ?? 16;
}

function getThemeTextColor(
  fieldName: string,
  themeColor: unknown,
  themeColors: ReturnType<typeof useTheme>['themeColors']
): string | undefined {
  const normalizedName = fieldName.toLowerCase();
  if (themeColor === 'primary') return themeColors.primary;
  if (themeColor === 'text') return themeColors.text;
  if (themeColor === 'text_muted') {
    return themeColors.text_muted || themeColors.text;
  }

  const isContextSpecificText =
    /(button|cta|badge|logo|icon|announcement).*text.*color/.test(
      normalizedName
    );
  if (isContextSpecificText) return undefined;
  if (normalizedName === 'text_color') return undefined;

  if (/(title|heading|number).*color/.test(normalizedName)) {
    return themeColors.text;
  }

  if (
    /(text|description|subtitle|eyebrow|caption).*color/.test(normalizedName)
  ) {
    return themeColors.text_muted || themeColors.text;
  }

  return undefined;
}

// Helper to format field names into labels
function formatFieldLabel(fieldName: string): string {
  return fieldName
    .replace(/_/g, ' ')
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (str) => str.toUpperCase())
    .trim();
}

// Helper to format enum values into labels
