import { useI18n } from "../../../../i18n";
import { useState } from 'react';
import type { LayoutNode, Plugin } from '../../../../api/client';
import DynamicForm from '../../../form/DynamicForm';
import AdvancedToggle from '../AdvancedToggle';
import NestedLayoutElements from '../NestedLayoutElements';
import {
  CONTENT_GRID_ADVANCED_FIELDS,
  CONTENT_GRID_LAYOUT_FIELDS,
} from '../fieldSets';
import {
  getDefaultsFromSchema,
  pickSchemaFields,
  pickUiFields,
} from '../schemaUtils';
export default function ContentGridSettingsEditor({
  block,
  gridPlugin,
  plugins,
  onElementSelect,
  onElementMove,
  onElementDelete,
  onChange,
  onDelete,
}: {
  block: LayoutNode & { type: 'block' };
  gridPlugin: Plugin;
  plugins: Plugin[];
  onElementSelect: (nodeId: string) => void;
  onElementMove: (nodeId: string, targetIndex: number) => void;
  onElementDelete: (nodeId: string) => void;
  onChange: (data: Record<string, any>) => void;
  onDelete: () => void;
}) {
  const { text, language } = useI18n();
  const [section, setSection] = useState<'general' | 'elements'>('general');
  const [showAdvancedGridSettings, setShowAdvancedGridSettings] =
    useState(false);
  const mergedGridData = {
    ...getDefaultsFromSchema(gridPlugin.schema, language),
    ...(block.data || {}),
  };

  return (
    <div className="block-editor block-editor--sectioned">
      <div className="block-editor-header">
        <span className="block-editor-title">{text("Content Grid")}</span>
      </div>
      <div
        className="editor-tabs"
        role="tablist"
        aria-label={text("Content Grid settings")}
      >
        <button
          type="button"
          className={
            section === 'general'
              ? 'editor-tab editor-tab--active'
              : 'editor-tab'
          }
          onClick={() => setSection('general')}
        >
          {text("General")}</button>
        <button
          type="button"
          className={
            section === 'elements'
              ? 'editor-tab editor-tab--active'
              : 'editor-tab'
          }
          onClick={() => setSection('elements')}
        >
          {text("Elements")}</button>
      </div>
      {section === 'general' ? (
        <div className="editor-panel">
          <AdvancedToggle
            isSelected={showAdvancedGridSettings}
            onChange={setShowAdvancedGridSettings}
            controls="content-grid-settings-panel"
          />
          <div id="content-grid-settings-panel">
            <div className="editor-section-label">
              {showAdvancedGridSettings ? text("Advanced") : text("Basics")}
            </div>
            <DynamicForm
              schema={pickSchemaFields(
                gridPlugin.schema,
                showAdvancedGridSettings
                  ? CONTENT_GRID_ADVANCED_FIELDS
                  : CONTENT_GRID_LAYOUT_FIELDS
              )}
              uiConfig={pickUiFields(
                gridPlugin.ui_config,
                showAdvancedGridSettings
                  ? CONTENT_GRID_ADVANCED_FIELDS
                  : CONTENT_GRID_LAYOUT_FIELDS
              )}
              data={mergedGridData}
              onChange={(data) => onChange({ ...mergedGridData, ...data })}
            />
          </div>
        </div>
      ) : (
        <div className="editor-elements-panel">
          <div className="editor-elements">
            <NestedLayoutElements
              children={block.children ?? []}
              plugins={plugins}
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
            {text("Remove whole grid")}</button>
        </div>
      )}
    </div>
  );
}
