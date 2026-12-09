import { useI18n } from "../../../../i18n";
import type { Plugin } from '../../../../api/client';
import DynamicForm from '../../../form/DynamicForm';
import '../../BlockEditor.css';

interface BlogPostViewSettingsEditorProps {
  plugin: Plugin;
  data: Record<string, any>;
  onChange: (data: Record<string, any>) => void;
  onDelete: () => void;
}

const SIDEBAR_FIELDS = ['show_back_link', 'back_link_text', 'back_link_url', 'image_focus_x', 'image_focus_y', 'author_image_focus_x', 'author_image_focus_y'];

export default function BlogPostViewSettingsEditor({
  plugin,
  data,
  onChange,
  onDelete,
}: BlogPostViewSettingsEditorProps) {
  const { text } = useI18n();
  const properties = plugin.schema?.properties || {};
  const fields = plugin.ui_config?.fields || {};
  const sidebarSchema = {
    type: 'object',
    properties: Object.fromEntries(
      SIDEBAR_FIELDS.map((field) => [field, properties[field]])
    ),
  };
  const sidebarUiConfig = {
    order: SIDEBAR_FIELDS,
    fields: Object.fromEntries(
      SIDEBAR_FIELDS.map((field) => [field, fields[field] || {}])
    ),
  };

  return (
    <div className="block-editor">
      <div className="block-editor-header">
        <span className="block-editor-title">{text("Post View")}</span>
      </div>
      <div className="block-editor-content">
        <p className="inline-info-text">
          {text("The post title, image, content, author, date, tags, and reading time are managed in the Blog editor.")}</p>
        <DynamicForm
          schema={sidebarSchema}
          uiConfig={sidebarUiConfig}
          data={{ show_featured_image: true, show_author_avatar: true, show_back_link: true, image_focus_x: 50, image_focus_y: 50, author_image_focus_x: 50, author_image_focus_y: 50, ...data }}
          onChange={(nextSidebarData) =>
            onChange({ ...data, ...nextSidebarData })
          }
        />
      </div>
      <div className="block-editor-danger-zone">
        <button
          type="button"
          onClick={onDelete}
          className="ui-button ui-button--danger ui-button--sm"
        >
          {text("Remove whole block")}</button>
      </div>
    </div>
  );
}
