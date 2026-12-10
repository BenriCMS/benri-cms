import { useState } from 'react';
import { ActionButton, Input } from '../../../ui/primitives';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../../../ui/tabs';
import AccordionSection from '../../../ui/AccordionSection';
import EditorElementRow from '../EditorElementRow';
import { moveFaqItem, updateFaqItem, updateFaqCategory } from '../faqUtils';
import { translateSampleText } from '../../../../utils/sampleContent';
import { useI18n } from "../../../../i18n";
import type { Plugin } from '../../../../api/client';
import DynamicForm from '../../../form/DynamicForm';
import { getDefaultsFromSchema, pickSchemaFields, pickUiFields } from '../schemaUtils';
import './FaqSettingsEditor.css';

interface FaqSettingsEditorProps {
  plugin: Plugin;
  data: Record<string, any>;
  onChange: (data: Record<string, any>) => void;
}

const TEXT_STYLE_FIELDS = [
  'question_font_size',
  'question_font_family',
  'question_font_weight',
  'question_line_height',
  'question_color',
  'question_text_decoration',
  'question_alignment',
  'answer_font_size',
  'answer_font_family',
  'answer_font_weight',
  'answer_line_height',
  'answer_color',
  'answer_text_decoration',
  'answer_alignment',
];

const CONTENT_STYLE_FIELDS = [
  'heading_color', 'heading_font_size', 'heading_font_family', 'heading_line_height', 'heading_font_weight', 'heading_alignment',
  'description_color', 'description_alignment', 'label_color', 'label_background', 'label_style',
];
const LAYOUT_FIELDS = [
  'layout', 'container_width', 'item_background', 'item_background_color', 'item_border',
  'border_color', 'border_radius', 'spacing', 'section_padding', 'item_padding',
  'section_background_type', 'section_background_color', 'section_background_gradient', 'shadow',
  'section_background_image', 'section_background_position', 'section_background_fit',
  'section_background_focus_x', 'section_background_focus_y',
  'icon_color', 'icon_size', 'icon_stroke_width', 'icon_custom', 'divider_enabled', 'divider_color', 'divider_thickness',
];
const BEHAVIOR_FIELDS = [
  'show_label', 'show_description', 'show_categories', 'allow_multiple', 'initial_state',
  'icon_style', 'icon_position', 'animation_enabled', 'animation_speed', 'click_area',
];
const HEADER_FIELDS = [
  'header_image_enabled', 'header_image', 'header_image_position', 'header_image_fit', 'header_focus_x', 'header_focus_y',
  'header_height', 'header_overlay_enabled', 'header_overlay_color', 'header_overlay_opacity',
  'header_text_over_image', 'header_text_alignment', 'header_text_color',
];

export default function FaqSettingsEditor({
  plugin,
  data,
  onChange,
}: FaqSettingsEditorProps) {
  const { text, language } = useI18n();
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const mergedData = { ...getDefaultsFromSchema(plugin.schema, language), ...data };
  const items: Record<string, any>[] = Array.isArray(mergedData.items) ? mergedData.items : [];
  const updateData = (changes: Record<string, any>) => onChange({ ...mergedData, ...changes });
  const item = editingIndex === null ? null : items[editingIndex];
  const itemSchema = plugin.schema?.properties?.items?.items || { type:'object', properties:{} };
  const removeItem = (index: number) => {
    updateData({items:items.filter((_item, itemIndex) => itemIndex !== index)});
    setEditingIndex(null);
  };
  const renderFields = (fields: string[]) => (
    <DynamicForm
      schema={pickSchemaFields(plugin.schema, fields)}
      uiConfig={pickUiFields(plugin.ui_config, fields)}
      data={mergedData}
      onChange={(_next, changes) => updateData(changes)}
    />
  );

  return (
    <div className="block-editor block-editor--sectioned faq-settings-editor">
      <div className="block-editor-header">
        <span className="block-editor-title">{text("FAQ / Accordion")}</span>
      </div>
      <p className="faq-settings-editor__hint">
        {text("Edit content in the page preview or Elements tab. Use General for layout and styling.")}</p>
      <Tabs defaultSelectedKey="general">
        <TabsList aria-label={text("FAQ / Accordion")} className="mx-4 mt-3 grid w-auto grid-cols-2">
          <TabsTrigger id="general">{text("General")}</TabsTrigger>
          <TabsTrigger id="elements">{text("Elements")}</TabsTrigger>
        </TabsList>
        <TabsContent id="general" className="faq-settings-editor__settings">
          <AccordionSection title={text("Typography")} defaultExpanded>{renderFields([...TEXT_STYLE_FIELDS, ...CONTENT_STYLE_FIELDS])}</AccordionSection>
          <AccordionSection title={text("Layout and styling")}>{renderFields(LAYOUT_FIELDS)}</AccordionSection>
          <AccordionSection title={text("Accordion behavior")}>{renderFields(BEHAVIOR_FIELDS)}</AccordionSection>
          <AccordionSection title={text("Header image")}>{renderFields(HEADER_FIELDS)}</AccordionSection>
        </TabsContent>
        <TabsContent id="elements" className="faq-settings-editor__settings">
          {item && editingIndex !== null ? <>
            <div className="faq-settings-editor__actions">
              <ActionButton variant="ghost" size="sm" onClick={() => setEditingIndex(null)}>{text("Elements")}</ActionButton>
              <span aria-hidden="true">/</span>
              <span>{text("Question {number}", {number:editingIndex + 1})}</span>
            </div>
            <DynamicForm schema={itemSchema} uiConfig={{fields:{
              ...plugin.ui_config?.fields?.items?.fields,
              category:{label:'Category', type:'select', options:[{value:'', label:'No category'},
                ...(Array.isArray(mergedData.categories) ? mergedData.categories : []).map((category: Record<string, any>) => ({value:category.name, label:category.name}))]},
              initially_open:{label:'Open by default'},
            }}} data={item} onChange={(_next, changes) => onChange(updateFaqItem(mergedData, editingIndex, changes))} />
          </> : <>
            <AccordionSection title={text("Section content")} defaultExpanded>{renderFields(['section_label', 'heading', 'description'])}</AccordionSection>
            <div className="faq-settings-editor__items">
              {items.map((entry, index) => <div key={index}>
                <EditorElementRow label={text("Question {number}", {number:index + 1})}
                  textContent={entry.question} onEdit={() => setEditingIndex(index)} onDelete={() => removeItem(index)} />
                <div className="faq-settings-editor__actions">
                  <ActionButton size="xs" disabled={index === 0} onClick={() => updateData({items:moveFaqItem(items,index,index-1)})}>{text("Move up")}</ActionButton>
                  <ActionButton size="xs" disabled={index === items.length - 1} onClick={() => updateData({items:moveFaqItem(items,index,index+1)})}>{text("Move down")}</ActionButton>
                </div>
              </div>)}
              <ActionButton size="sm" onClick={() => {
                updateData({items:[...items, {question:translateSampleText('New question',language),
                  answer:translateSampleText('<p>Add your answer here.</p>',language), category:'', initially_open:false}]});
                setEditingIndex(items.length);
              }}>{text("+ Add question")}</ActionButton>
            </div>
            <AccordionSection title={text("Categories")}>
              {(Array.isArray(mergedData.categories) ? mergedData.categories : []).map((category: Record<string, any>, index: number) =>
                <div key={index} className="faq-settings-editor__items">
                  <label><span>{text("Category")} {index + 1}</span>
                    <Input value={category.name || ''} onChange={event => onChange(updateFaqCategory(mergedData,index,{name:event.target.value}))} />
                  </label>
                  <div className="faq-settings-editor__actions">
                    <ActionButton size="xs" onClick={() => onChange(updateFaqCategory(mergedData,index,{visible:category.visible === false}))}>{category.visible === false ? text("Show") : text("Hide")}</ActionButton>
                    <ActionButton size="xs" disabled={index === 0} onClick={() => updateData({categories:moveFaqItem(mergedData.categories,index,index-1)})}>{text("Move up")}</ActionButton>
                    <ActionButton size="xs" disabled={index === mergedData.categories.length - 1} onClick={() => updateData({categories:moveFaqItem(mergedData.categories,index,index+1)})}>{text("Move down")}</ActionButton>
                    <ActionButton size="xs" variant="destructive" onClick={() => onChange(updateFaqCategory(mergedData,index,null))}>{text("Remove category")}</ActionButton>
                  </div>
                </div>)}
              <ActionButton size="sm" onClick={() => updateData({show_categories:true, categories:[
                ...(Array.isArray(mergedData.categories) ? mergedData.categories : []),
                {name:translateSampleText('Category',language),visible:true},
              ]})}>{text("+ Add category")}</ActionButton>
            </AccordionSection>
          </>}
        </TabsContent>
      </Tabs>
    </div>
  );
}
