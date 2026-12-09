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
  const mergedData = { ...getDefaultsFromSchema(plugin.schema, language), ...data };
  const updateData = (nextData: Record<string, any>) => onChange({ ...mergedData, ...nextData });
  const renderFields = (fields: string[]) => (
    <DynamicForm
      schema={pickSchemaFields(plugin.schema, fields)}
      uiConfig={pickUiFields(plugin.ui_config, fields)}
      data={mergedData}
      onChange={updateData}
    />
  );

  return (
    <div className="block-editor block-editor--sectioned faq-settings-editor">
      <div className="block-editor-header">
        <span className="block-editor-title">{text("FAQ / Accordion")}</span>
      </div>
      <p className="faq-settings-editor__hint">
        {text("Edit the label, heading, description, questions, and answers directly in the page preview. Use the controls on the selected section to manage items and categories.")}</p>
      <div className="editor-panel-flat faq-settings-editor__settings">
        <details open className="faq-settings-editor__group"><summary>{text("Typography")}</summary>{renderFields([...TEXT_STYLE_FIELDS, ...CONTENT_STYLE_FIELDS])}</details>
        <details className="faq-settings-editor__group"><summary>{text("Layout and styling")}</summary>{renderFields(LAYOUT_FIELDS)}</details>
        <details className="faq-settings-editor__group"><summary>{text("Accordion behavior")}</summary>{renderFields(BEHAVIOR_FIELDS)}</details>
        <details className="faq-settings-editor__group"><summary>{text("Header image")}</summary>{renderFields(HEADER_FIELDS)}</details>
      </div>
    </div>
  );
}
