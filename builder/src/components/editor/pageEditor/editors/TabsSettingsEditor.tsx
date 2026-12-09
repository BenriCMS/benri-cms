import type { AdminLanguage } from '../../../../contexts/AdminPreferencesContext';
import { translateSampleText } from '../../../../utils/sampleContent';
import { useI18n } from "../../../../i18n";
import { useState } from 'react';
import type { Plugin } from '../../../../api/client';
import DynamicForm from '../../../form/DynamicForm';
import MediaPicker from '../../../form/MediaPicker';
import RichTextEditor from '../../../form/RichTextEditor';
import { getDefaultsFromSchema, pickSchemaFields, pickUiFields } from '../schemaUtils';
import {
  clampDefaultTab,
  moveTabItem,
  removeTabItem,
  type TabItemData,
} from '../tabsUtils';
import './TabsSettingsEditor.css';

interface TabsSettingsEditorProps {
  plugin: Plugin;
  data: Record<string, any>;
  onChange: (data: Record<string, any>) => void;
  onDelete: () => void;
}

const SETTINGS_FIELDS = [
  'orientation',
  'style',
  'tab_width',
  'tab_alignment',
  'tab_padding_x',
  'tab_padding_y',
  'gap',
  'content_padding',
  'content_border',
  'content_background',
  'border_radius',
  'custom_class',
];

const newTab = (number: number, language: AdminLanguage): TabItemData => ({
  label: `${translateSampleText('Tab', language)} ${number}`,
  content: translateSampleText('<p>Add tab content here.</p>', language),
  media_type: 'none',
  image_url: '',
  image_alt: '',
  video_url: '',
  video_title: '',
  media_position: 'above',
});

export default function TabsSettingsEditor({
  plugin,
  data,
  onChange,
  onDelete,
}: TabsSettingsEditorProps) {
  const { text, language } = useI18n();
  const [activeSection, setActiveSection] = useState<'content' | 'settings'>('content');
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const mergedData = { ...getDefaultsFromSchema(plugin.schema, language), ...data };
  const items: TabItemData[] = Array.isArray(mergedData.items) ? mergedData.items : [];
  const defaultTab = clampDefaultTab(mergedData.default_tab, items.length);
  const updateData = (nextData: Record<string, any>) =>
    onChange({ ...mergedData, ...nextData });
  const updateItem = (index: number, nextItem: TabItemData) => {
    const nextItems = [...items];
    nextItems[index] = nextItem;
    updateData({ items: nextItems });
  };
  const removeItem = (index: number) => {
    const result = removeTabItem(items, defaultTab, index);
    updateData({ items: result.items, default_tab: result.defaultTab });
  };
  const moveItem = (fromIndex: number, toIndex: number) => {
    const result = moveTabItem(items, defaultTab, fromIndex, toIndex);
    updateData({ items: result.items, default_tab: result.defaultTab });
  };

  return (
    <div className="block-editor block-editor--sectioned tabs-settings-editor">
      <div className="block-editor-header">
        <span className="block-editor-title">{text("Tabs")}</span>
      </div>
      <div className="editor-tabs" aria-label={text("Tabs editor sections")}>
        <button
          type="button"
          className={activeSection === 'content' ? 'editor-tab editor-tab--active' : 'editor-tab'}
          aria-pressed={activeSection === 'content'}
          onClick={() => setActiveSection('content')}
        >
          {text("Tabs")}</button>
        <button
          type="button"
          className={activeSection === 'settings' ? 'editor-tab editor-tab--active' : 'editor-tab'}
          aria-pressed={activeSection === 'settings'}
          onClick={() => setActiveSection('settings')}
        >
          {text("Settings")}</button>
      </div>

      {activeSection === 'content' ? (
        <div className="tabs-settings-editor__content">
          <p className="tabs-settings-editor__hint">
            {text("On small screens these tabs automatically become a single-open accordion.")}</p>
          <div className="tabs-settings-editor__list">
            {items.map((item, index) => (
              <details
                key={index}
                className={[
                  'tabs-settings-editor__item',
                  draggedIndex === index ? 'tabs-settings-editor__item--dragging' : '',
                  dropIndex === index && draggedIndex !== index
                    ? 'tabs-settings-editor__item--drop-target'
                    : '',
                ].filter(Boolean).join(' ')}
                open={items.length === 1 ? true : undefined}
                onDragOver={(event) => {
                  if (draggedIndex === null) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                }}
                onDragEnter={() => {
                  if (draggedIndex !== null) setDropIndex(index);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const fromIndex = Number(event.dataTransfer.getData('text/plain'));
                  if (Number.isInteger(fromIndex)) {
                    const result = moveTabItem(items, defaultTab, fromIndex, index);
                    updateData({ items: result.items, default_tab: result.defaultTab });
                  }
                  setDraggedIndex(null);
                  setDropIndex(null);
                }}
              >
                <summary>
                  <span
                    className="tabs-settings-editor__drag"
                    draggable={items.length > 1}
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', String(index));
                      setDraggedIndex(index);
                      setDropIndex(index);
                    }}
                    onDragEnd={() => {
                      setDraggedIndex(null);
                      setDropIndex(null);
                    }}
                    aria-hidden="true"
                    title={text("Drag to reorder")}
                  >
                    <span aria-hidden="true" />
                  </span>
                  <strong>{item.label?.trim() || text("Tab {value0}", { value0: index + 1 })}</strong>
                  {index === defaultTab && <span className="tabs-settings-editor__default-badge">{text("Default")}</span>}
                </summary>
                <div className="tabs-settings-editor__fields">
                  <label>
                    <span>{text("Tab label")}</span>
                    <input
                      className="ui-field-input"
                      value={item.label || ''}
                      onChange={(event) =>
                        updateItem(index, { ...item, label: event.target.value })
                      }
                      placeholder={text("Tab {value0}", { value0: index + 1 })}
                    />
                  </label>
                  <div className="tabs-settings-editor__rich-field">
                    <span>{text("Content")}</span>
                    <RichTextEditor
                      value={item.content || ''}
                      onChange={(content) => updateItem(index, { ...item, content })}
                      placeholder={text("Write the content for this tab")}
                    />
                  </div>
                  <fieldset className="tabs-settings-editor__media">
                    <legend>{text("Media")}</legend>
                    <label>
                      <span>{text("Media type")}</span>
                      <select
                        className="ui-field-input"
                        value={item.media_type || 'none'}
                        onChange={(event) =>
                          updateItem(index, {
                            ...item,
                            media_type: event.target
                              .value as TabItemData['media_type'],
                          })
                        }
                      >
                        <option value="none">{text("No media")}</option>
                        <option value="image">{text("Image")}</option>
                        <option value="video">{text("Video")}</option>
                      </select>
                    </label>
                    {item.media_type === 'image' && (
                      <>
                        <MediaPicker
                          label={text("Image")}
                          value={item.image_url || ''}
                          onChange={(image_url) =>
                            updateItem(index, { ...item, image_url })
                          }
                          description={text("Choose an image from the media library or add one by URL.")}
                          compact
                        />
                        <label>
                          <span>{text("Alternative text")}</span>
                          <input
                            className="ui-field-input"
                            value={item.image_alt || ''}
                            onChange={(event) =>
                              updateItem(index, {
                                ...item,
                                image_alt: event.target.value,
                              })
                            }
                            placeholder={text("Describe the image, or leave empty if decorative")}
                          />
                        </label>
                      </>
                    )}
                    {item.media_type === 'video' && (
                      <>
                        <label>
                          <span>{text("Video URL")}</span>
                          <input
                            className="ui-field-input"
                            type="url"
                            value={item.video_url || ''}
                            onChange={(event) =>
                              updateItem(index, {
                                ...item,
                                video_url: event.target.value,
                              })
                            }
                            placeholder={text("YouTube, Vimeo, or direct video URL")}
                          />
                        </label>
                        <label>
                          <span>{text("Video title")}</span>
                          <input
                            className="ui-field-input"
                            value={item.video_title || ''}
                            onChange={(event) =>
                              updateItem(index, {
                                ...item,
                                video_title: event.target.value,
                              })
                            }
                            placeholder={text("{value0} video", { value0: item.label?.trim() || `Tab ${index + 1}` })}
                          />
                        </label>
                      </>
                    )}
                    {item.media_type && item.media_type !== 'none' && (
                      <label>
                        <span>{text("Position")}</span>
                        <select
                          className="ui-field-input"
                          value={item.media_position || 'above'}
                          onChange={(event) =>
                            updateItem(index, {
                              ...item,
                              media_position: event.target
                                .value as TabItemData['media_position'],
                            })
                          }
                        >
                          <option value="above">{text("Above text")}</option>
                          <option value="below">{text("Below text")}</option>
                        </select>
                      </label>
                    )}
                  </fieldset>
                  <div className="tabs-settings-editor__actions">
                    <label className="tabs-settings-editor__default-choice">
                      <input
                        type="radio"
                        name="tabs-default-item"
                        checked={index === defaultTab}
                        onChange={() => updateData({ default_tab: index })}
                      />
                      {text("Open this tab by default")}</label>
                    <div
                      className="tabs-settings-editor__move-actions"
                      role="group"
                      aria-label={text("Reorder {value0}", { value0: item.label || `tab ${index + 1}` })}
                    >
                      <button
                        type="button"
                        className="tabs-settings-editor__move"
                        disabled={index === 0}
                        onClick={() => moveItem(index, index - 1)}
                      >
                        {text("Move up")}</button>
                      <button
                        type="button"
                        className="tabs-settings-editor__move"
                        disabled={index === items.length - 1}
                        onClick={() => moveItem(index, index + 1)}
                      >
                        {text("Move down")}</button>
                    </div>
                    <button
                      type="button"
                      className="tabs-settings-editor__remove"
                      disabled={items.length <= 1}
                      onClick={() => removeItem(index)}
                      title={items.length <= 1 ? text("A tabs section needs at least one tab") : undefined}
                    >
                      {text("Remove tab")}</button>
                  </div>
                </div>
              </details>
            ))}
          </div>
          <button
            type="button"
            className="ui-button ui-button--secondary ui-button--sm"
            onClick={() => updateData({ items: [...items, newTab(items.length + 1, language)] })}
          >
            {text("+ Add tab")}</button>
        </div>
      ) : (
        <>
          <div className="editor-panel-flat tabs-settings-editor__settings">
            <DynamicForm
              schema={pickSchemaFields(plugin.schema, SETTINGS_FIELDS)}
              uiConfig={pickUiFields(plugin.ui_config, SETTINGS_FIELDS)}
              data={mergedData}
              onChange={updateData}
            />
          </div>
          <div className="block-editor-danger-zone">
            <button
              type="button"
              onClick={onDelete}
              className="ui-button ui-button--danger ui-button--sm"
            >
              {text("Remove whole tabs section")}</button>
          </div>
        </>
      )}
    </div>
  );
}
