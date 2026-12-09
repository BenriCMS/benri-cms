import { getPluginLabel, useI18n } from '../../i18n';
import { useState, useEffect } from 'react';
import { Plugin } from '../../api/client';
import DynamicForm from '../form/DynamicForm';
import './BlockModal.css';

interface BlockModalProps {
  block: {
    id: string;
    plugin: string;
    data: Record<string, any>;
  };
  plugin?: Plugin;
  onUpdate: (data: Record<string, any>) => void;
  onClose: () => void;
  onDelete: () => void;
}

export default function BlockModal({
  block,
  plugin,
  onUpdate,
  onClose,
  onDelete,
}: BlockModalProps) {
  const { text, language } = useI18n();
  const [formData, setFormData] = useState<Record<string, any>>(
    block.data || {}
  );

  // Reset form data when block changes
  useEffect(() => {
    setFormData(block.data || {});
  }, [block.id]);

  const handleSave = () => {
    onUpdate(formData);
    onClose();
  };

  const handleDelete = () => {
    if (confirm(text("Are you sure you want to delete this block?"))) {
      onDelete();
      onClose();
    }
  };

  if (!plugin) {
    return (
      <div className="block-modal-overlay" onClick={onClose}>
        <div className="block-modal" onClick={(e) => e.stopPropagation()}>
          <div className="block-modal-header">
            <h2>{text("Unknown plugin:")} {block.plugin}</h2>
            <button onClick={onClose} className="block-modal-close">
              ×
            </button>
          </div>
          <div className="block-modal-content">
            <p>{text("Plugin not found")}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="block-modal-overlay" onClick={onClose}>
      <div className="block-modal" onClick={(e) => e.stopPropagation()}>
        <div className="block-modal-header">
          <h2>{getPluginLabel(plugin.id, plugin.name, language)}</h2>
          <button onClick={onClose} className="block-modal-close">
            ×
          </button>
        </div>
        <div className="block-modal-content">
          {plugin.schema && plugin.ui_config ? (
            <DynamicForm
              key={block.id}
              schema={plugin.schema}
              uiConfig={plugin.ui_config}
              data={formData}
              onChange={setFormData}
            />
          ) : (
            <div>{text("Plugin missing schema or ui_config")}</div>
          )}
        </div>
        <div className="block-modal-footer">
          <button onClick={handleDelete} className="ui-button ui-button--danger">
             {text("Delete")} </button>
          <div>
            <button onClick={onClose} className="ui-button ui-button--secondary">
               {text("Cancel")} </button>
            <button onClick={handleSave} className="ui-button ui-button--primary">
               {text("Save")} </button>
          </div>
        </div>
      </div>
    </div>
  );
}
