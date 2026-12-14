import { getPluginLabel, useI18n } from '../../i18n';
import { Plugin, BlockNode } from '../../api/client';
import DynamicForm from '../form/DynamicForm';
import './BlockEditor.css';

interface BlockEditorProps {
  block: BlockNode;
  plugin?: Plugin;
  onUpdate: (data: Record<string, any>) => void;
  onDelete: () => void;
}

export default function BlockEditor({
  block,
  plugin,
  onUpdate,
  onDelete,
}: BlockEditorProps) {
  const { text, language } = useI18n();
  if (!plugin) {
    return (
      <div className="block-editor">
        <div className="block-editor-header">
          <span>{text("Unknown plugin:")} {block.plugin}</span>
        </div>
        <div className="block-editor-danger-zone">
          <button
            onClick={onDelete}
            className="ui-button ui-button--danger ui-button--sm"
          >
             {text("Remove whole block")} </button>
        </div>
      </div>
    );
  }

  return (
    <div className="block-editor">
      <div className="block-editor-header">
        <span className="block-editor-title">{getPluginLabel(plugin.id, plugin.name, language)}</span>
      </div>
      <div className="block-editor-content">
        {plugin.schema && plugin.ui_config ? (
          <DynamicForm
            key={block.id}
            schema={plugin.schema}
            uiConfig={plugin.ui_config}
            data={block.data || {}}
            onChange={(data, changedFields) => {
              // Canvas edits can update this block while the sidebar form keeps
              // its draft. Apply only the edited fields to the latest block data.
              onUpdate(changedFields ? { ...block.data, ...changedFields } : data);
            }}
          />
        ) : (
          <div>{text("Plugin missing schema or ui_config")}</div>
        )}
      </div>
      <div className="block-editor-danger-zone">
        <button
          onClick={onDelete}
          className="ui-button ui-button--danger ui-button--sm"
        >
           {text("Remove whole block")} </button>
      </div>
    </div>
  );
}
