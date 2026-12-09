import { useI18n } from "../../../../i18n";
import { useState } from 'react';
import type { LayoutNode, Plugin } from '../../../../api/client';
import DynamicForm from '../../../form/DynamicForm';
import type { CardEditorTarget } from '../../LayoutCanvas';
import NestedLayoutElements from '../NestedLayoutElements';
import PluginSettingsErrorBoundary from '../PluginSettingsErrorBoundary';
import AdvancedToggle from '../AdvancedToggle';
import { getDefaultsFromSchema, pickSchemaFields, pickUiFields } from '../schemaUtils';

interface SliderSettingsEditorProps {
  plugin: Plugin;
  data: Record<string, any>;
  target: CardEditorTarget;
  onTargetChange: (target: CardEditorTarget) => void;
  parentLabel?: string;
  onParentSelect?: () => void;
  onChange: (data: Record<string, any>) => void;
  onDelete: () => void;
  children?: LayoutNode[];
  plugins?: Plugin[];
  onElementSelect?: (nodeId: string) => void;
  onElementMove?: (nodeId: string, targetIndex: number) => void;
  onElementDelete?: (nodeId: string) => void;
}

const SLIDE_FIELDS = [
  'preset',
  'height',
  'slides_visible',
  'gap',
  'border_radius',
  'seamless',
];

const CUSTOM_SLIDE_FIELDS = ['height', 'slides_visible', 'gap', 'border_radius'];
const ADVANCED_FIELDS = ['custom_animation_css', 'animation_css'];

const GENERAL_FIELDS = [
  'padding_horizontal',
  'padding_top',
  'padding_bottom',
  'show_arrows',
  'arrow_style',
  'arrow_icon',
  'arrow_icon_size',
  'arrow_thickness',
  'arrow_position',
  'show_dots',
  'autoplay',
  'autoplay_interval',
  'loop',
  'pause_on_hover',
  'animate',
  'animation_style',
];

function SliderSettingsEditorContent({
  plugin,
  data,
  target,
  onTargetChange,
  parentLabel,
  onParentSelect,
  onChange,
  onDelete,
  children = [],
  plugins = [],
  onElementSelect,
  onElementMove,
  onElementDelete,
}: SliderSettingsEditorProps) {
  const { text, language } = useI18n();
  const [showAdvanced, setShowAdvanced] = useState(false);
  const mergedData = { ...getDefaultsFromSchema(plugin.schema, language), ...data };
  if (mergedData.preset === 'showcase') mergedData.preset = 'classic';
  if (target.type === 'slide') {
    const slideFields = mergedData.preset === 'custom'
      ? SLIDE_FIELDS
      : SLIDE_FIELDS.filter((field) => !CUSTOM_SLIDE_FIELDS.includes(field));
    return (
      <div className="block-editor block-editor--sectioned">
        <div className="block-editor-header">
          <div className="block-editor-breadcrumb">
            {parentLabel && onParentSelect && (
              <>
                <button
                  type="button"
                  className="page-part-editor-breadcrumb-link"
                  onClick={onParentSelect}
                >
                  {parentLabel}
                </button>
                <span
                  className="page-part-editor-breadcrumb-separator"
                  aria-hidden="true"
                >
                  /
                </span>
              </>
            )}
            <button
              type="button"
              className="page-part-editor-breadcrumb-link"
              onClick={() => onTargetChange({ type: 'general' })}
            >
              {text("Slider")}</button>
            <span className="page-part-editor-breadcrumb-separator" aria-hidden="true">/</span>
            <span className="block-editor-title" aria-current="page">{text("Slide")}</span>
          </div>
        </div>
        <div className="editor-tabs" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }} role="tablist" aria-label={text("Slider editor sections")}>
          <button type="button" role="tab" aria-selected="false" className="editor-tab" onClick={() => onTargetChange({ type: 'general' })}>{text("General")}</button>
          <button type="button" role="tab" aria-selected="true" className="editor-tab editor-tab--active">{text("Slides")}</button>
          <button type="button" role="tab" aria-selected="false" className="editor-tab" onClick={() => onTargetChange({ type: 'elements' })}>{text("Elements")}</button>
        </div>
        <div className="editor-section-title">{text("Settings · all slides")}</div>
        <div className="editor-panel-flat editor-panel--card">
          <DynamicForm
            schema={pickSchemaFields(plugin.schema, slideFields)}
            uiConfig={pickUiFields(plugin.ui_config, slideFields)}
            data={mergedData}
            onChange={(values) => onChange({ ...mergedData, ...values })}
          />
        </div>
      </div>
    );
  }

  if (target.type === 'elements') {
    return (
      <div className="block-editor block-editor--sectioned">
        <div className="block-editor-header">
          <div className="block-editor-breadcrumb">
            {parentLabel && onParentSelect && (
              <>
                <button
                  type="button"
                  className="page-part-editor-breadcrumb-link"
                  onClick={onParentSelect}
                >
                  {parentLabel}
                </button>
                <span
                  className="page-part-editor-breadcrumb-separator"
                  aria-hidden="true"
                >
                  /
                </span>
              </>
            )}
            <span className="block-editor-title" aria-current="page">
              {text("Slider")}</span>
          </div>
        </div>
        <div className="editor-tabs" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }} role="tablist" aria-label={text("Slider editor sections")}>
          <button
            type="button"
            role="tab"
            aria-selected="false"
            className="editor-tab"
            onClick={() => onTargetChange({ type: 'general' })}
          >
            {text("General")}</button>
          <button type="button" role="tab" aria-selected="false" className="editor-tab" onClick={() => onTargetChange({ type: 'slide' })}>
            {text("Slides")}</button>
          <button type="button" role="tab" aria-selected="true" className="editor-tab editor-tab--active">
            {text("Elements")}</button>
        </div>
        <div className="editor-elements-panel">
          <div className="editor-elements">
            <div className="editor-elements__header">
              <span>{text("Slides")}</span>
            </div>
            {children.length ? (
              <NestedLayoutElements
                children={children}
                plugins={plugins}
                onSelect={(nodeId) => onElementSelect?.(nodeId)}
                onMove={(nodeId, targetIndex) =>
                  onElementMove?.(nodeId, targetIndex)
                }
                onDelete={onElementDelete}
              />
            ) : (
              <div className="editor-elements__empty">
                {text("Drop an element into the slider to add a slide.")}</div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="block-editor block-editor--sectioned">
      <div className="block-editor-header">
        <div className="block-editor-breadcrumb">
          {parentLabel && onParentSelect && (
            <>
              <button
                type="button"
                className="page-part-editor-breadcrumb-link"
                onClick={onParentSelect}
              >
                {parentLabel}
              </button>
              <span
                className="page-part-editor-breadcrumb-separator"
                aria-hidden="true"
              >
                /
              </span>
            </>
          )}
          <span className="block-editor-title" aria-current="page">
            {text("Slider")}</span>
        </div>
      </div>
      <div className="editor-tabs" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }} role="tablist" aria-label={text("Slider editor sections")}>
        <button type="button" role="tab" aria-selected="true" className="editor-tab editor-tab--active">
          {text("General")}</button>
        <button
          type="button"
          role="tab"
          aria-selected="false"
          className="editor-tab"
          onClick={() => onTargetChange({ type: 'slide' })}
        >
          {text("Slides")}</button>
        <button
          type="button"
          role="tab"
          aria-selected="false"
          className="editor-tab"
          onClick={() => onTargetChange({ type: 'elements' })}
        >
          {text("Elements")}</button>
      </div>
      <AdvancedToggle
        isSelected={showAdvanced}
        onChange={setShowAdvanced}
        controls="slider-settings-panel"
      />
      <div className="editor-section-title">
        {showAdvanced ? text("Advanced") : text("Controls and behavior")}
      </div>
      <div id="slider-settings-panel" className="editor-panel-flat editor-panel--card">
        {showAdvanced ? (
          <DynamicForm
            schema={pickSchemaFields(plugin.schema, ADVANCED_FIELDS)}
            uiConfig={pickUiFields(plugin.ui_config, ADVANCED_FIELDS)}
            data={mergedData}
            onChange={(values) => onChange({ ...mergedData, ...values })}
          />
        ) : (
          <DynamicForm
            schema={pickSchemaFields(plugin.schema, GENERAL_FIELDS)}
            uiConfig={pickUiFields(plugin.ui_config, GENERAL_FIELDS)}
            data={mergedData}
            onChange={(values) => onChange({ ...mergedData, ...values })}
          />
        )}
      </div>
      <div className="block-editor-danger-zone">
        <button
          type="button"
          className="ui-button ui-button--danger ui-button--sm"
          onClick={onDelete}
        >
          {text("Delete Slider")}</button>
      </div>
    </div>
  );
}

export default function SliderSettingsEditor(props: SliderSettingsEditorProps) {
  return (
    <PluginSettingsErrorBoundary
      resetKey={props.data}
      onDelete={props.onDelete}
    >
      <SliderSettingsEditorContent {...props} />
    </PluginSettingsErrorBoundary>
  );
}
