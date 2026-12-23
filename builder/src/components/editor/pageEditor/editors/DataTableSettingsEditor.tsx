import { localizeSampleData, translateSampleText } from '../../../../utils/sampleContent';
import { useColorAppearance } from '../../../../contexts/ColorAppearanceContext';
import { useI18n } from "../../../../i18n";
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Plugin } from '../../../../api/client';
import DynamicForm from '../../../form/DynamicForm';
import SliderControl from '../../../ui/SliderControl';
import AppearanceColorPicker from '../../../ui/AppearanceColorPicker';
import { ActionButton, Input, NativeSelect, Textarea } from '../../../ui/primitives';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../../../ui/tabs';
import PluginElementTree from '../PluginElementTree';
import EditorElementRow from '../EditorElementRow';
import ComparisonOptionElements, { COMPARISON_HEADING_ELEMENTS as HEADING_ELEMENTS, comparisonHeadingOrder as headingOrder } from './ComparisonOptionElements';
import {
  addFeature,
  addPlan,
  migrateLegacyTable,
  moveComparisonHeadingElement,
  moveFeature,
  movePlan,
  normalizeComparison,
  removeFeature,
  removePlan,
  validateComparisonData,
  type ComparisonFeature,
  type ComparisonOptionTextField,
  type ComparisonPlan,
  type ComparisonValue,
} from '../dataTableUtils';
import { getDefaultsFromSchema, pickSchemaFields, pickUiFields } from '../schemaUtils';
import './DataTableSettingsEditor.css';

interface DataTableSettingsEditorProps {
  plugin: Plugin;
  data: Record<string, any>;
  selectedOptionIndex: number | null;
  selectedOptionTextField: ComparisonOptionTextField | null;
  selectedOptionRevision: number;
  onOptionSelect: (index: number | null) => void;
  onChange: (data: Record<string, any>) => void;
  onDelete: () => void;
}

const SETTINGS_FIELDS = [
  'show_differences_only', 'footnotes', 'desktop_layout', 'tablet_layout',
  'mobile_layout', 'sticky_header', 'striped', 'bordered', 'border_radius',
  'highlight_color', 'header_background', 'border_color', 'custom_class',
];

const VALUE_TYPES: Array<[ComparisonValue['type'], string]> = [
  ['boolean', 'Included / not included'], ['text', 'Text'], ['number', 'Number'],
  ['price', 'Formatted value'], ['link', 'Link'], ['icon', 'Icon'], ['tooltip', 'Tooltip detail'], ['empty', 'Not applicable'],
];
const HEADING_STYLE_ELEMENTS: Array<[string, string]> = [
  ['option_name', 'Option name'], ['option_value_label', 'Value label'],
  ['option_value', 'Main value'], ['option_value_note', 'Value context'],
  ['option_description', 'Description'], ['option_badge', 'Highlight badge'],
  ['option_list', 'Bullet list'], ['option_note', 'Option note'], ['option_cta', 'Button label'],
];
const TABLE_TEXT_STYLE_ELEMENTS: Array<[string, string]> = [
  ['table_column_heading', 'Left column heading'],
  ['table_group', 'Group headings'],
  ['table_row_label', 'Comparison point labels'],
  ['table_value', 'Comparison values'],
];
const OPTION_BORDER_WIDTHS = ['theme', 'none', 'thin', 'normal', 'thick'];
const OPTION_BORDER_WIDTH_LABELS = ['Theme default', 'None', '1 px', '2 px', '4 px'];
const OPTION_BORDER_RADII = ['theme', 'none', 'sm', 'md', 'lg', 'xl'];
const OPTION_BORDER_RADIUS_LABELS = ['Theme default', 'None', 'Small (6 px)', 'Medium (8 px)', 'Large (12 px)', 'Extra large (16 px)'];
const BADGE_SCHEMA = {
  type: 'object',
  properties: {
    highlight_variant: { type: 'string', enum: ['default', 'pill', 'ghost', 'outline', 'success', 'warning', 'info', 'danger'], default: 'default' },
    highlight_icon: { type: 'string', default: '' },
    highlight_icon_position: { type: 'string', enum: ['left', 'right', 'both'], default: 'left' },
    highlight_icon_left: { type: 'string', default: '' },
    highlight_icon_right: { type: 'string', default: '' },
  },
};
const BADGE_UI = {
  order: ['highlight_variant', 'highlight_icon', 'highlight_icon_position', 'highlight_icon_left', 'highlight_icon_right'],
  groups: {},
  fields: {
    highlight_variant: { label: 'Badge style', type: 'select' },
    highlight_icon: { label: 'Icon', type: 'phosphor-icon-rich', showWhen: { highlight_icon_position: ['left', 'right'] } },
    highlight_icon_position: { label: 'Icon position', type: 'visual-select', options: [{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }, { value: 'both', label: 'Both' }] },
    highlight_icon_left: { label: 'Left icon', type: 'phosphor-icon-rich', showWhen: { highlight_icon_position: 'both' } },
    highlight_icon_right: { label: 'Right icon', type: 'phosphor-icon-rich', showWhen: { highlight_icon_position: 'both' } },
  },
};

export default function DataTableSettingsEditor({ plugin, data, selectedOptionIndex, selectedOptionTextField, selectedOptionRevision, onOptionSelect, onChange, onDelete }: DataTableSettingsEditorProps) {
  const { text, language } = useI18n();
  const colorAppearance = useColorAppearance();
  const inheritedColorPatch = (owner: Record<string, any>, field: string) => colorAppearance.enabled && colorAppearance.mode === 'dark'
    ? { _dark_colors: { ...owner._dark_colors, [field]: 'theme' } }
    : { [field]: '' };
  const [activeSection, setActiveSection] = useState<'options' | 'details' | null>(selectedOptionIndex === null ? null : 'options');
  const [activeOptionSection, setActiveOptionSection] = useState<'general' | 'elements'>(selectedOptionTextField ? 'elements' : 'general');
  const [activeHeadingStyle, setActiveHeadingStyle] = useState<{ planIndex: number; element: string } | null>(selectedOptionIndex !== null && selectedOptionTextField ? { planIndex: selectedOptionIndex, element: selectedOptionTextField } : null);
  const [activeTableTextStyle, setActiveTableTextStyle] = useState<string | null>(null);
  const [draggedHeadingElement, setDraggedHeadingElement] = useState<string | null>(null);
  const [dropTargetHeadingElement, setDropTargetHeadingElement] = useState<string | null>(null);
  const [newFeatureIndex, setNewFeatureIndex] = useState<number | null>(null);
  const [draggedFeatureIndex, setDraggedFeatureIndex] = useState<number | null>(null);
  const [dropTargetFeatureIndex, setDropTargetFeatureIndex] = useState<number | null>(null);
  const [featureOpenStates, setFeatureOpenStates] = useState<boolean[]>([]);
  const newFeatureLabelRef = useRef<HTMLInputElement | null>(null);
  const defaults = getDefaultsFromSchema(plugin.schema, language);
  const migrated = useMemo(() => migrateLegacyTable(data), [data]);
  const legacyPlan = Array.isArray(data.plans) ? data.plans.find((plan: any) => plan && (plan.heading_font_family || plan.heading_font_size || plan.heading_color)) : null;
  const legacyHeadingStyle = legacyPlan ? {
    font_family: legacyPlan.heading_font_family || 'inherit', font_size: Number(legacyPlan.heading_font_size) || 0,
    font_weight: legacyPlan.heading_font_weight || '400', color: legacyPlan.heading_color || '',
    alignment: legacyPlan.heading_alignment || '', text_decoration: [],
  } : null;
  const migratedHeadingStyles = data.heading_styles || (legacyHeadingStyle
    ? Object.fromEntries(HEADING_STYLE_ELEMENTS.map(([key]) => [key, legacyHeadingStyle]))
    : defaults.heading_styles || {});
  const mergedData: Record<string, any> = { ...defaults, ...(migrated || {}), ...data, ...(migrated || {}), heading_styles: migratedHeadingStyles };
  const model = normalizeComparison(mergedData.plans, mergedData.features);
  // The comparison normalizer creates starter rows only when the arrays are empty.
  // Localize those new rows without changing any supplied option or feature text.
  if (!Array.isArray(mergedData.plans) || mergedData.plans.length === 0) {
    model.plans = model.plans.map((plan, index) => ({
      ...localizeSampleData(plan, language),
      name: `${translateSampleText('Option', language)} ${index + 1}`,
    }));
  }
  if (!Array.isArray(mergedData.features) || mergedData.features.length === 0) {
    model.features = localizeSampleData(model.features, language);
  }
  const selectedOption = selectedOptionIndex === null ? null : model.plans[selectedOptionIndex] || null;
  useEffect(() => {
    if (selectedOptionIndex !== null) {
      setActiveSection('options');
      setActiveTableTextStyle(null);
      if (selectedOptionTextField) {
        setActiveOptionSection('elements');
        setActiveHeadingStyle({ planIndex: selectedOptionIndex, element: selectedOptionTextField });
      } else {
        setActiveOptionSection('general');
        setActiveHeadingStyle(null);
      }
    } else {
      setActiveHeadingStyle(null);
      setActiveOptionSection('general');
    }
  }, [selectedOptionIndex, selectedOptionTextField, selectedOptionRevision]);
  const isElementsSection = selectedOption ? activeOptionSection === 'elements' : activeSection !== null;
  const openTab = (tab: 'general' | 'elements') => {
    setActiveHeadingStyle(null);
    setActiveTableTextStyle(null);
    setDraggedHeadingElement(null);
    setDropTargetHeadingElement(null);
    if (selectedOption) setActiveOptionSection(tab);
    else setActiveSection(tab === 'general' ? null : 'options');
  };
  const errors = validateComparisonData({ ...mergedData, ...model });
  const updateData = (nextData: Record<string, any>) => onChange({ ...mergedData, ...nextData });
  const updateModel = (nextModel: typeof model) => updateData({ plans: nextModel.plans, features: nextModel.features });

  const updatePlanAt = (index: number, next: ComparisonPlan) => {
    const plans = [...model.plans]; plans[index] = next; updateData({ plans, features: model.features });
  };
  const updateSelectedOption = (patch: Partial<ComparisonPlan>) => {
    if (selectedOption && selectedOptionIndex !== null) {
      updatePlanAt(selectedOptionIndex, { ...selectedOption, ...patch });
    }
  };
  const updateHeadingStyle = (element: string, patch: Record<string, any>) => {
    const current = mergedData.heading_styles?.[element] || {};
    updateData({ heading_styles: { ...mergedData.heading_styles, [element]: { ...current, ...patch } } });
  };
  const activeStyleElement = activeTableTextStyle || activeHeadingStyle?.element || null;
  const headingStyle = activeStyleElement ? mergedData.heading_styles?.[activeStyleElement] || {} : {};
  const setHeadingOrder = (index: number, order: string[]) => updatePlanAt(index, { ...model.plans[index], heading_elements: order });
  const updateFeatureAt = (index: number, next: ComparisonFeature) => {
    const features = [...model.features]; features[index] = next; updateData({ plans: model.plans, features });
  };
  const updateValueAt = (featureIndex: number, planIndex: number, patch: Partial<ComparisonValue>) => {
    const feature = model.features[featureIndex];
    const values = [...feature.values]; values[planIndex] = { ...values[planIndex], ...patch };
    updateFeatureAt(featureIndex, { ...feature, values });
  };
  const addComparisonPoint = () => {
    setNewFeatureIndex(model.features.length);
    setFeatureOpenStates((current) => [
      ...Array.from({ length: model.features.length }, (_value, index) => current[index] ?? (model.features.length === 1 && index === 0)),
      true,
    ]);
    const next = addFeature(model);
    next.features[next.features.length - 1] = localizeSampleData(next.features[next.features.length - 1], language);
    updateModel(next);
  };
  const moveComparisonPoint = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= model.features.length || toIndex >= model.features.length) return;
    setFeatureOpenStates((current) => {
      const next = Array.from({ length: model.features.length }, (_value, index) => current[index] ?? (model.features.length === 1 && index === 0));
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
    updateModel(moveFeature(model, fromIndex, toIndex));
  };
  const removeComparisonPoint = (index: number) => {
    setFeatureOpenStates((current) => current.filter((_open, currentIndex) => currentIndex !== index));
    updateModel(removeFeature(model, index));
  };
  useEffect(() => {
    setFeatureOpenStates((current) => {
      const next = Array.from({ length: model.features.length }, (_value, index) => current[index] ?? (model.features.length === 1 && index === 0));
      return next.length === current.length && next.every((open, index) => open === current[index]) ? current : next;
    });
  }, [model.features.length]);
  useEffect(() => {
    if (newFeatureIndex === null || !model.features[newFeatureIndex]) return;
    newFeatureLabelRef.current?.focus();
    newFeatureLabelRef.current?.select();
    setNewFeatureIndex(null);
  }, [model.features.length, newFeatureIndex]);

  const editorContent = (<>
      {activeStyleElement ? <div className="data-table-settings-editor__content">
        <p className="data-table-settings-editor__hint">{activeTableTextStyle ? text("Choose the font for this kind of text everywhere it appears in the comparison.") : text("Edit this content and style it across every option heading.")}</p>
        {activeHeadingStyle && (() => {
          const plan = model.plans[activeHeadingStyle.planIndex];
          const key = activeHeadingStyle.element.replace(/^option_/, '');
          if (!plan) return null;
          if (key === 'name') return <label className="data-table-settings-editor__field"><span>{text("Option name")}</span><Input className="ui-field-input" value={plan.name} onChange={(event) => updatePlanAt(activeHeadingStyle.planIndex, { ...plan, name: event.target.value })} /></label>;
          if (key === 'value_label') return <label className="data-table-settings-editor__field"><span>{text("Label")}</span><Input className="ui-field-input" value={plan.primary_value_label} onChange={(event) => updatePlanAt(activeHeadingStyle.planIndex, { ...plan, primary_value_label: event.target.value })} /></label>;
          if (key === 'value') return <label className="data-table-settings-editor__field"><span>{text("Main value")}</span><Input className="ui-field-input" value={plan.primary_value} onChange={(event) => updatePlanAt(activeHeadingStyle.planIndex, { ...plan, primary_value: event.target.value })} /></label>;
          if (key === 'value_note') return <label className="data-table-settings-editor__field"><span>{text("Visible context")}</span><Input className="ui-field-input" value={plan.primary_value_note} onChange={(event) => updatePlanAt(activeHeadingStyle.planIndex, { ...plan, primary_value_note: event.target.value })} /></label>;
          if (key === 'description') return <label className="data-table-settings-editor__field"><span>{text("Description")}</span><Textarea className="ui-field-input" rows={2} value={plan.description} onChange={(event) => updatePlanAt(activeHeadingStyle.planIndex, { ...plan, description: event.target.value })} /></label>;
          if (key === 'list') return <label className="data-table-settings-editor__field"><span>{text("Bullet list")}</span><small>{text("Write one item per line. Each option has its own list.")}</small><Textarea className="ui-field-input" rows={6} value={plan.bullet_list} onChange={(event) => updatePlanAt(activeHeadingStyle.planIndex, { ...plan, bullet_list: event.target.value })} /></label>;
          if (key === 'note') return <label className="data-table-settings-editor__field"><span>{text("Option note")}</span><Textarea className="ui-field-input" rows={3} value={plan.note} onChange={(event) => updatePlanAt(activeHeadingStyle.planIndex, { ...plan, note: event.target.value })} /></label>;
          if (key === 'badge') return <><label className="data-table-settings-editor__field"><span>{text("Badge text")}</span><Input className="ui-field-input" value={plan.highlight_label} onChange={(event) => updatePlanAt(activeHeadingStyle.planIndex, { ...plan, highlight_label: event.target.value })} /></label><DynamicForm schema={BADGE_SCHEMA} uiConfig={BADGE_UI} data={plan} onChange={(_next, changes) => updatePlanAt(activeHeadingStyle.planIndex, { ...plan, ...changes })} /></>;
          if (key === 'cta') return <><label className="data-table-settings-editor__field"><span>{text("Button label")}</span><Input className="ui-field-input" value={plan.cta_label} onChange={(event) => updatePlanAt(activeHeadingStyle.planIndex, { ...plan, cta_label: event.target.value })} /></label><label className="data-table-settings-editor__field"><span>{text("Button link")}</span><Input className="ui-field-input" type="url" value={plan.cta_url} onChange={(event) => updatePlanAt(activeHeadingStyle.planIndex, { ...plan, cta_url: event.target.value })} /></label></>;
          return null;
        })()}
        <DynamicForm
          schema={{ type: 'object', properties: { font_family: { type: 'string', default: 'inherit' } } }}
          uiConfig={{ order: ['font_family'], groups: {}, fields: { font_family: { label: 'Font', type: 'font-select' } } }}
          data={headingStyle}
          onChange={(next) => updateHeadingStyle(activeStyleElement, next)}
        />
        {!activeTableTextStyle && <>
        <div className="data-table-settings-editor__field-grid"><label className="data-table-settings-editor__field"><span>{text("Text size (px)")}</span><Input className="ui-field-input" type="number" min="0" max="64" value={headingStyle.font_size || ''} onChange={(event) => updateHeadingStyle(activeStyleElement, { font_size: Number(event.target.value) || 0 })} /></label><label className="data-table-settings-editor__field"><span>{text("Weight")}</span><NativeSelect className="ui-field-input" value={headingStyle.font_weight || '400'} onChange={(event) => updateHeadingStyle(activeStyleElement, { font_weight: event.target.value })}><option value="400">{text("Regular")}</option><option value="500">{text("Medium")}</option><option value="600">{text("Semibold")}</option><option value="700">{text("Bold")}</option></NativeSelect></label></div>
        <AppearanceColorPicker label={text("Text color")} data={headingStyle} field="color" onChange={(patch) => updateHeadingStyle(activeStyleElement, patch)} />
        <ActionButton type="button" variant="outline" size="sm" onClick={() => updateHeadingStyle(activeStyleElement, inheritedColorPatch(headingStyle, 'color'))}>{text("Use inherited color")}</ActionButton>
        <fieldset className="data-table-settings-editor__value"><legend>{text("Text decoration")}</legend>{[['bold', 'Bold'], ['italic', 'Italic'], ['underline', 'Underline'], ['line-through', 'Strikethrough']].map(([key, label]) => <label className="data-table-settings-editor__check" key={key}><Input type="checkbox" checked={(headingStyle.text_decoration || []).includes(key)} onChange={(event) => { const current = headingStyle.text_decoration || []; updateHeadingStyle(activeStyleElement, { text_decoration: event.target.checked ? [...current, key] : current.filter((item: string) => item !== key) }); }} /><span>{text(label)}</span></label>)}</fieldset>
        <label className="data-table-settings-editor__field"><span>{text("Alignment")}</span><NativeSelect className="ui-field-input" value={headingStyle.alignment || ''} onChange={(event) => updateHeadingStyle(activeStyleElement, { alignment: event.target.value })}><option value="">{text("Theme default")}</option><option value="left">{text("Left")}</option><option value="center">{text("Center")}</option><option value="right">{text("Right")}</option></NativeSelect></label>
        </>}
        {activeHeadingStyle && (() => {
          if (!model.plans[activeHeadingStyle.planIndex]) return null;
          const order = headingOrder(model.plans[activeHeadingStyle.planIndex]).filter((key) => key === 'name' || HEADING_ELEMENTS.some(([known]) => known === key));
          const key = activeHeadingStyle.element.replace(/^option_/, '');
          const index = order.indexOf(key);
          return <div className="data-table-settings-editor__actions" aria-label={text("Keyboard ordering controls")}>
            <ActionButton size="sm" type="button" disabled={index <= 0} onClick={() => setHeadingOrder(activeHeadingStyle.planIndex, moveComparisonHeadingElement(order, key, order[index - 1]))}>{text("Move earlier")}</ActionButton>
            <ActionButton size="sm" type="button" disabled={index < 0 || index === order.length - 1} onClick={() => setHeadingOrder(activeHeadingStyle.planIndex, moveComparisonHeadingElement(order, order[index + 1], key))}>{text("Move later")}</ActionButton>
          </div>;
        })()}
      </div> : <>

      {errors.length > 0 && <div className="data-table-settings-editor__validation" role="alert" aria-live="polite">
        <strong>{text("Needs attention before saving")}</strong>
        <ul>{errors.map((error, index) => <li key={`${error.path}-${index}`}>{error.message}</li>)}</ul>
      </div>}

      {!activeSection && !selectedOption && <>
        <div className="editor-panel-flat data-table-settings-editor__content">
        <label className="data-table-settings-editor__field"><span>{text("Eyebrow")}</span><Input className="ui-field-input" value={mergedData.eyebrow || ''} onChange={(event) => updateData({ eyebrow: event.target.value })} /></label>
        <label className="data-table-settings-editor__field"><span>{text("Section title")}</span>
          <Input className="ui-field-input" value={mergedData.title || ''} onChange={(event) => updateData({ title: event.target.value })} />
        </label>
        <label className="data-table-settings-editor__field"><span>{text("Subtitle")}</span>
          <Textarea className="ui-field-input" rows={2} value={mergedData.subtitle || ''} onChange={(event) => updateData({ subtitle: event.target.value })} />
        </label>
        <label className="data-table-settings-editor__field"><span>{text("Left column heading")}</span><Input className="ui-field-input" value={mergedData.row_heading || ''} placeholder={text("Details, specifications, criteria…")} onChange={(event) => updateData({ row_heading: event.target.value })} /></label>
          <DynamicForm schema={pickSchemaFields(plugin.schema, SETTINGS_FIELDS)} uiConfig={pickUiFields(plugin.ui_config, SETTINGS_FIELDS)} data={mergedData} onChange={(_next, changes) => updateData(changes)} />
        </div>
        <div className="block-editor-danger-zone"><ActionButton type="button" onClick={onDelete} variant="destructive" size="sm">{text("Remove whole comparison")}</ActionButton></div>
      </>}

      {activeSection === 'options' && <div className={selectedOption && activeOptionSection === 'general' ? 'editor-panel-flat' : 'editor-elements-panel'}>
        {!selectedOption && <>
        <p className="data-table-settings-editor__hint">{text("Add any number of options. Three to five are usually easiest to compare. Rename each option to fit your subject.")}</p>
        {model.plans.length > 5 && <p className="data-table-settings-editor__notice" role="status">{text("You have more than five options. Consider whether visitors can compare them comfortably.")}</p>}
        <div className="editor-elements__list">
          <PluginElementTree
            data={{}}
            order={model.plans.map((_plan, index) => `option:${index}`)}
            items={new Map(model.plans.map((plan, index) => [`option:${index}`, {
              key: `option:${index}`, label: 'Option name', textContent: plan.name,
              onEdit: () => onOptionSelect(index),
              onDelete: model.plans.length > 1 ? () => updateModel(removePlan(model, index)) : undefined,
            }]))}
            draggedKey={draggedHeadingElement} dropTargetKey={dropTargetHeadingElement}
            onDraggedKeyChange={setDraggedHeadingElement} onDropTargetKeyChange={setDropTargetHeadingElement}
            onMove={(from, to) => updateModel(movePlan(model, Number(from.slice(7)), Number(to.slice(7))))}
            onDeleteLayout={() => undefined}
          />
          <EditorElementRow label="Comparison details" textContent={model.features.length} onEdit={() => setActiveSection('details')} />
        </div>
        <ActionButton type="button" variant="outline" size="sm" onClick={() => { const nextIndex = model.plans.length; const next = addPlan(model); const last = next.plans.length - 1; next.plans[last] = { ...localizeSampleData(next.plans[last], language), name: `${translateSampleText('Option', language)} ${last + 1}` }; next.features = next.features.map((feature) => ({ ...feature, values: [...feature.values.slice(0, -1), localizeSampleData(feature.values[feature.values.length - 1], language)] })); updateModel(next); onOptionSelect(nextIndex); }}>{text("+ Add option")}</ActionButton>
        </>}
        {selectedOption && activeOptionSection === 'general' && <div className="data-table-settings-editor__option-general">
          <label className="data-table-settings-editor__field"><span>{text("Option name")}</span><Input className="ui-field-input" value={selectedOption.name} onChange={(event) => updateSelectedOption({ name: event.target.value })} /></label>
          <label className="data-table-settings-editor__check"><Input type="checkbox" checked={selectedOption.highlighted} onChange={(event) => {
            const elements = headingOrder(selectedOption);
            updateSelectedOption({ highlighted: event.target.checked, heading_elements: event.target.checked ? [...elements, ...(!elements.includes('badge') ? ['badge'] : [])] : elements.filter((element) => element !== 'badge') });
          }} /><span>{text("Highlight this option")}</span></label>
          <AppearanceColorPicker label={text("Background color")} data={selectedOption} field="background_color" onChange={updateSelectedOption} />
          <ActionButton type="button" variant="outline" size="sm" onClick={() => updateSelectedOption(inheritedColorPatch(selectedOption, 'background_color'))}>{text("Use inherited background")}</ActionButton>
          <AppearanceColorPicker label={text("Text color")} data={selectedOption} field="text_color" onChange={updateSelectedOption} />
          <ActionButton type="button" variant="outline" size="sm" onClick={() => updateSelectedOption(inheritedColorPatch(selectedOption, 'text_color'))}>{text("Use inherited text color")}</ActionButton>
          <SliderControl label={text("Padding")} value={Math.max(0, Math.min(64, selectedOption.padding || 0))} min={0} max={64} step={1} displayValue={selectedOption.padding ? `${selectedOption.padding} px` : 'Theme default'} onChange={(value) => updateSelectedOption({ padding: value })} />
          <AppearanceColorPicker label={text("Border color")} data={selectedOption} field="border_color" onChange={updateSelectedOption} />
          <ActionButton type="button" variant="outline" size="sm" onClick={() => updateSelectedOption(inheritedColorPatch(selectedOption, 'border_color'))}>{text("Use inherited border color")}</ActionButton>
          <SliderControl label={text("Border width")} value={Math.max(0, OPTION_BORDER_WIDTHS.indexOf(selectedOption.border_width))} min={0} max={OPTION_BORDER_WIDTHS.length - 1} step={1} displayValue={OPTION_BORDER_WIDTH_LABELS[OPTION_BORDER_WIDTHS.indexOf(selectedOption.border_width)] || OPTION_BORDER_WIDTH_LABELS[0]} onChange={(value) => updateSelectedOption({ border_width: OPTION_BORDER_WIDTHS[value] || 'theme' })} />
          <SliderControl label={text("Corner radius")} value={Math.max(0, OPTION_BORDER_RADII.indexOf(selectedOption.border_radius))} min={0} max={OPTION_BORDER_RADII.length - 1} step={1} displayValue={OPTION_BORDER_RADIUS_LABELS[OPTION_BORDER_RADII.indexOf(selectedOption.border_radius)] || OPTION_BORDER_RADIUS_LABELS[0]} onChange={(value) => updateSelectedOption({ border_radius: OPTION_BORDER_RADII[value] || 'theme' })} />
          <div className="data-table-settings-editor__actions">
            <ActionButton size="sm" type="button" disabled={selectedOptionIndex === 0} onClick={() => { updateModel(movePlan(model, selectedOptionIndex!, selectedOptionIndex! - 1)); onOptionSelect(selectedOptionIndex! - 1); }}>{text("Move up")}</ActionButton>
            <ActionButton size="sm" type="button" disabled={selectedOptionIndex === model.plans.length - 1} onClick={() => { updateModel(movePlan(model, selectedOptionIndex!, selectedOptionIndex! + 1)); onOptionSelect(selectedOptionIndex! + 1); }}>{text("Move down")}</ActionButton>
            <ActionButton type="button" variant="destructive" size="sm" className="ml-auto" disabled={model.plans.length <= 1} onClick={() => { updateModel(removePlan(model, selectedOptionIndex!)); onOptionSelect(null); setActiveOptionSection('general'); }}>{text("Remove option")}</ActionButton>
          </div>
        </div>}
        {selectedOption && activeOptionSection === 'elements' && <ComparisonOptionElements
          plan={selectedOption}
          onChange={(plan) => updatePlanAt(selectedOptionIndex!, plan)}
          onEdit={(field) => { setActiveTableTextStyle(null); setActiveHeadingStyle({ planIndex: selectedOptionIndex!, element: field }); }}
        />}
      </div>}

      {activeSection === 'details' && <div className="data-table-settings-editor__content">
        <p className="data-table-settings-editor__hint">{text("Add any comparison points you like: dimensions, ingredients, amenities, delivery, location, compatibility, or anything else. Groups are optional.")}</p>
        <div className="data-table-settings-editor__add-point">
          <div><strong>{text("Comparison points")}</strong><span>{text("Each point adds one row with a value for every option.")}</span></div>
          <ActionButton type="button" variant="primary" size="sm" onClick={addComparisonPoint}>{text("+ Add comparison point")}</ActionButton>
        </div>
        <div className="data-table-settings-editor__text-styles">
          <strong>{text("Table text styles")}</strong>
          <p className="data-table-settings-editor__hint">{text("Choose the font and appearance for each kind of text inside the table.")}</p>
          {TABLE_TEXT_STYLE_ELEMENTS.map(([key, label]) => <ActionButton key={key} type="button" variant="ghost" size="sm" className="justify-self-start !justify-start" onClick={() => { setActiveHeadingStyle(null); setActiveTableTextStyle(key); }}>{text(label)}</ActionButton>)}
        </div>
        <p className="data-table-settings-editor__hint">{text("Drag a comparison point by its handle to reorder rows. Keyboard users can use Move up and Move down inside each point.")}</p>
        <div className="data-table-settings-editor__items">
          {model.features.map((feature, featureIndex) => <details
            key={featureIndex}
            open={featureOpenStates[featureIndex] ?? model.features.length === 1}
            onToggle={(event) => {
              const open = event.currentTarget.open;
              setFeatureOpenStates((current) => {
                const previous = current[featureIndex] ?? model.features.length === 1;
                if (previous === open) return current;
                const next = Array.from({ length: model.features.length }, (_value, index) => current[index] ?? (model.features.length === 1 && index === 0));
                next[featureIndex] = open;
                return next;
              });
            }}
            className={[
              'data-table-settings-editor__item',
              draggedFeatureIndex === featureIndex ? 'data-table-settings-editor__item--dragging' : '',
              dropTargetFeatureIndex === featureIndex && draggedFeatureIndex !== featureIndex ? 'data-table-settings-editor__item--drop-target' : '',
            ].filter(Boolean).join(' ')}
            onDragOver={(event) => {
              if (draggedFeatureIndex === null) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
            }}
            onDragEnter={() => {
              if (draggedFeatureIndex !== null) setDropTargetFeatureIndex(featureIndex);
            }}
            onDrop={(event) => {
              if (draggedFeatureIndex === null) return;
              event.preventDefault();
              event.stopPropagation();
              moveComparisonPoint(draggedFeatureIndex, featureIndex);
              setDraggedFeatureIndex(null);
              setDropTargetFeatureIndex(null);
            }}
          >
            <summary><span
              className="data-table-settings-editor__drag"
              draggable={model.features.length > 1}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', String(featureIndex));
                setDraggedFeatureIndex(featureIndex);
                setDropTargetFeatureIndex(featureIndex);
              }}
              onDragEnd={() => {
                setDraggedFeatureIndex(null);
                setDropTargetFeatureIndex(null);
              }}
              aria-hidden="true"
              title={text("Drag to reorder comparison point")}
            ><span aria-hidden="true" /></span><strong>{feature.label.trim() || text("Comparison point {value0}", { value0: featureIndex + 1 })}</strong>{feature.group && <span className="data-table-settings-editor__group-badge">{feature.group}</span>}</summary>
            <div className="data-table-settings-editor__fields">
              <label className="data-table-settings-editor__field"><span>{text("Comparison point label")}</span><Input ref={newFeatureIndex === featureIndex ? newFeatureLabelRef : undefined} className="ui-field-input" value={feature.label} onChange={(event) => updateFeatureAt(featureIndex, { ...feature, label: event.target.value })} /></label>
              <label className="data-table-settings-editor__field"><span>{text("Group (optional)")}</span><Input className="ui-field-input" value={feature.group} placeholder={text("Appearance, Location, Ingredients…")} onChange={(event) => updateFeatureAt(featureIndex, { ...feature, group: event.target.value })} /></label>
              {model.plans.map((plan, planIndex) => {
                const value = feature.values[planIndex];
                return <fieldset key={planIndex} className="data-table-settings-editor__value">
                  <legend>{plan.name.trim() || text("Option {value0}", { value0: planIndex + 1 })}</legend>
                  <label className="data-table-settings-editor__field"><span>{text("Value type")}</span>
                    <NativeSelect className="ui-field-input" value={value.type} onChange={(event) => updateValueAt(featureIndex, planIndex, { type: event.target.value as ComparisonValue['type'] })}>
                      {VALUE_TYPES.map(([type, label]) => <option key={type} value={type}>{text(label)}</option>)}
                    </NativeSelect>
                  </label>
                  {value.type === 'boolean' && <label className="data-table-settings-editor__check"><Input type="checkbox" checked={value.included} onChange={(event) => updateValueAt(featureIndex, planIndex, { included: event.target.checked })} /><span>{text("Included")}</span></label>}
                  {value.type === 'boolean' && <>
                    <label className="data-table-settings-editor__field"><span>{text("Included text (optional)")}</span><Input className="ui-field-input" value={value.included_label} placeholder={text("Included")} onChange={(event) => updateValueAt(featureIndex, planIndex, { included_label: event.target.value })} /></label>
                    <label className="data-table-settings-editor__field"><span>{text("Not-included text (optional)")}</span><Input className="ui-field-input" value={value.excluded_label} placeholder={text("Not included")} onChange={(event) => updateValueAt(featureIndex, planIndex, { excluded_label: event.target.value })} /></label>
                  </>}
                  {(['text', 'number', 'price', 'tooltip'] as const).includes(value.type as 'text' | 'number' | 'price' | 'tooltip') && <label className="data-table-settings-editor__field"><span>{value.type === 'number' ? text("Number") : value.type === 'price' ? text("Price or value") : value.type === 'tooltip' ? text("Visible label") : text("Text")}</span><Input className="ui-field-input" type={value.type === 'number' ? 'number' : 'text'} step={value.type === 'number' ? 'any' : undefined} value={value.value} onChange={(event) => updateValueAt(featureIndex, planIndex, { value: event.target.value })} /></label>}
                  {value.type === 'price' && <label className="data-table-settings-editor__field"><span>{text("Value context (shown beside the value)")}</span><Input className="ui-field-input" value={value.condition} placeholder={text("per item, one time, available daily…")} onChange={(event) => updateValueAt(featureIndex, planIndex, { condition: event.target.value })} /></label>}
                  {value.type === 'link' && <>
                    <label className="data-table-settings-editor__field"><span>{text("Link text")}</span><Input className="ui-field-input" value={value.value} onChange={(event) => updateValueAt(featureIndex, planIndex, { value: event.target.value })} /></label>
                    <label className="data-table-settings-editor__field"><span>{text("Link URL")}</span><Input className="ui-field-input" type="url" value={value.url} onChange={(event) => updateValueAt(featureIndex, planIndex, { url: event.target.value })} /></label>
                  </>}
                  {value.type === 'icon' && <>
                    <label className="data-table-settings-editor__field"><span>{text("Icon")}</span><NativeSelect className="ui-field-input" value={value.icon} onChange={(event) => updateValueAt(featureIndex, planIndex, { icon: event.target.value as ComparisonValue['icon'] })}><option value="check">{text("Check")}</option><option value="cross">{text("Cross")}</option><option value="star">{text("Star")}</option><option value="info">{text("Information")}</option><option value="arrow">{text("Arrow")}</option></NativeSelect></label>
                    <label className="data-table-settings-editor__field"><span>{text("Accessible text shown with the icon")}</span><Input className="ui-field-input" value={value.accessible_label} placeholder={text("For example: Includes priority support")} onChange={(event) => updateValueAt(featureIndex, planIndex, { accessible_label: event.target.value })} /></label>
                  </>}
                  {value.type === 'empty' && <p className="data-table-settings-editor__hint">{text("Visitors will see a fallback label when no value is available.")}</p>}
                  <label className="data-table-settings-editor__field"><span>{text("Fallback text (optional)")}</span><Input className="ui-field-input" value={value.fallback_label} placeholder={text("Not available")} onChange={(event) => updateValueAt(featureIndex, planIndex, { fallback_label: event.target.value })} /></label>
                  <label className="data-table-settings-editor__field"><span>{text("Tooltip details (optional)")}</span><Textarea className="ui-field-input" rows={2} value={value.tooltip} placeholder={text("Clarify a detail without hiding essential information")} onChange={(event) => updateValueAt(featureIndex, planIndex, { tooltip: event.target.value })} /></label>
                  {value.tooltip.trim() && <label className="data-table-settings-editor__field"><span>{text("Tooltip trigger text")}</span><Input className="ui-field-input" value={value.tooltip_label} placeholder={text("Details")} onChange={(event) => updateValueAt(featureIndex, planIndex, { tooltip_label: event.target.value })} /></label>}
                </fieldset>;
              })}
              <div className="data-table-settings-editor__actions">
                <ActionButton size="sm" type="button" disabled={featureIndex === 0} onClick={() => moveComparisonPoint(featureIndex, featureIndex - 1)}>{text("Move up")}</ActionButton>
                <ActionButton size="sm" type="button" disabled={featureIndex === model.features.length - 1} onClick={() => moveComparisonPoint(featureIndex, featureIndex + 1)}>{text("Move down")}</ActionButton>
                <ActionButton type="button" variant="destructive" size="sm" className="ml-auto" onClick={() => removeComparisonPoint(featureIndex)}>{text("Remove comparison point")}</ActionButton>
              </div>
            </div>
          </details>)}
        </div>
        <ActionButton type="button" variant="outline" size="sm" onClick={addComparisonPoint}>{text("+ Add another comparison point")}</ActionButton>
      </div>}

      </>}
  </>);

  return (
    <div className="block-editor block-editor--sectioned data-table-settings-editor">
      <div className="block-editor-header">
        {activeStyleElement ? <nav className="block-editor-breadcrumb" aria-label={text("Comparison text settings path")}>
          <ActionButton type="button" variant="ghost" size="xs" className="!h-auto !min-h-0 !p-0" onClick={() => { setActiveHeadingStyle(null); setActiveTableTextStyle(null); setActiveSection(null); setActiveOptionSection('general'); onOptionSelect(null); }}>{text("Comparison Table")}</ActionButton>
          <span className="page-part-editor-breadcrumb-separator" aria-hidden="true">/</span>
          {activeHeadingStyle ? <><ActionButton type="button" variant="ghost" size="xs" className="!h-auto !min-h-0 !p-0" onClick={() => { setActiveHeadingStyle(null); setActiveSection('options'); setActiveOptionSection('elements'); }}>{selectedOption?.name.trim() || text("Options")}</ActionButton><span className="page-part-editor-breadcrumb-separator" aria-hidden="true">/</span><span className="block-editor-title" aria-current="page">{text(HEADING_STYLE_ELEMENTS.find(([key]) => key === activeHeadingStyle.element)?.[1] || '')}</span></> : <><ActionButton type="button" variant="ghost" size="xs" className="!h-auto !min-h-0 !p-0" onClick={() => { setActiveTableTextStyle(null); setActiveSection('details'); }}>{text("Comparison details")}</ActionButton><span className="page-part-editor-breadcrumb-separator" aria-hidden="true">/</span><span className="block-editor-title" aria-current="page">{text(TABLE_TEXT_STYLE_ELEMENTS.find(([key]) => key === activeTableTextStyle)?.[1] || '')}</span></>}
        </nav> : activeSection === 'options' && selectedOption ? <nav className="block-editor-breadcrumb" aria-label={text("Comparison option settings path")}>
          <ActionButton type="button" variant="ghost" size="xs" className="!h-auto !min-h-0 !p-0" onClick={() => { setActiveSection(null); setActiveOptionSection('general'); onOptionSelect(null); }}>{text("Comparison Table")}</ActionButton>
          <span className="page-part-editor-breadcrumb-separator" aria-hidden="true">/</span>
          <ActionButton type="button" variant="ghost" size="xs" className="!h-auto !min-h-0 !p-0" onClick={() => { setActiveOptionSection('general'); onOptionSelect(null); }}>{text("Options")}</ActionButton>
          <span className="page-part-editor-breadcrumb-separator" aria-hidden="true">/</span>
          <span className="block-editor-title" aria-current="page">{selectedOption.name.trim() || text("Option {value0}", { value0: selectedOptionIndex! + 1 })}</span>
        </nav> : activeSection ? <nav className="block-editor-breadcrumb" aria-label={text("Comparison settings path")}>
          <ActionButton type="button" variant="ghost" size="xs" className="!h-auto !min-h-0 !p-0" onClick={() => { setActiveSection(null); setActiveOptionSection('general'); onOptionSelect(null); }}>{text("Comparison Table")}</ActionButton>
          <span className="page-part-editor-breadcrumb-separator" aria-hidden="true">/</span>
          <span className="block-editor-title" aria-current="page">{activeSection === 'options' ? text("Elements") : text("Comparison details")}</span>
        </nav> : <span className="block-editor-title">{text("Comparison Table")}</span>}
      </div>
        <Tabs selectedKey={isElementsSection ? 'elements' : 'general'} onSelectionChange={key => openTab(key as 'general' | 'elements')} className="gap-0">
          <TabsList aria-label={text("Comparison Table settings")} className="mx-4 mt-3 grid w-auto grid-cols-2">
            <TabsTrigger id="general">{text("General")}</TabsTrigger>
            <TabsTrigger id="elements">{text("Elements")}</TabsTrigger>
          </TabsList>
          <TabsContent id="general">{!isElementsSection && editorContent}</TabsContent>
          <TabsContent id="elements">{isElementsSection && editorContent}</TabsContent>
        </Tabs>
    </div>
  );
}
