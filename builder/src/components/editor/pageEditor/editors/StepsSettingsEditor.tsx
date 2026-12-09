import { useI18n } from "../../../../i18n";
import { useState } from 'react';
import type { LayoutNode, Plugin } from '../../../../api/client';
import DynamicForm from '../../../form/DynamicForm';
import NestedLayoutElements from '../NestedLayoutElements';
import { getDefaultsFromSchema } from '../schemaUtils';

export default function StepsSettingsEditor({
  block,
  plugin,
  cardPlugin,
  onElementSelect,
  onElementMove,
  onElementDelete,
  onChange,
  onDelete,
}: {
  block: LayoutNode & { type: 'block' };
  plugin: Plugin;
  cardPlugin?: Plugin;
  onElementSelect: (nodeId: string) => void;
  onElementMove: (nodeId: string, targetIndex: number) => void;
  onElementDelete: (nodeId: string) => void;
  onChange: (data: Record<string, any>) => void;
  onDelete: () => void;
}) {
  const { text, language } = useI18n();
  const [section, setSection] = useState<'general' | 'cards'>('general');
  const data = { ...getDefaultsFromSchema(plugin.schema, language), ...(block.data || {}) };

  return (
    <div className="block-editor block-editor--sectioned">
      <div className="block-editor-header">
        <span className="block-editor-title">{text("Steps")}</span>
      </div>
      <div className="editor-tabs" role="tablist" aria-label={text("Steps settings")}>
        <button
          type="button"
          className={section === 'general' ? 'editor-tab editor-tab--active' : 'editor-tab'}
          onClick={() => setSection('general')}
        >
          {text("General")}</button>
        <button
          type="button"
          className={section === 'cards' ? 'editor-tab editor-tab--active' : 'editor-tab'}
          onClick={() => setSection('cards')}
        >
          {text("Cards")}</button>
      </div>
      {section === 'general' ? (
        <div className="editor-panel">
          <DynamicForm
            schema={plugin.schema}
            uiConfig={plugin.ui_config}
            data={data}
            onChange={(next) => onChange({ ...data, ...next })}
          />
        </div>
      ) : (
        <div className="editor-elements-panel">
          <div className="editor-elements">
            <div className="editor-elements__header">
              <span>{text("Cards")}</span>
              <small>{text("Drag Card into an empty step on the canvas to add one.")}</small>
            </div>
            <NestedLayoutElements
              children={block.children ?? []}
              plugins={cardPlugin ? [cardPlugin] : []}
              onSelect={onElementSelect}
              onMove={onElementMove}
              onDelete={onElementDelete}
            />
          </div>
        </div>
      )}
      {section === 'general' && (
        <div className="block-editor-danger-zone">
          <button onClick={onDelete} className="ui-button ui-button--danger ui-button--sm">
            {text("Remove steps")}</button>
        </div>
      )}
    </div>
  );
}
