import { useI18n } from '../../i18n';
import { useState } from 'react';
import { ContainerNode, FlexProperties, LayoutNode, Plugin } from '../../api/client';
import ColorPicker from '../ui/ColorPicker';
import { Input } from '../ui/primitives';
import { sectionFragment } from './pageEditor/sectionNavigation';
import NestedLayoutElements from './pageEditor/NestedLayoutElements';
import './ContainerEditor.css';

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

const widthToPercent = (value?: string) => {
  if (!value?.endsWith('%')) return 100;
  return clamp(Number.parseFloat(value) || 100, 10, 100);
};

const spacingToPixels = (value?: string) => {
  if (!value) return 16;
  const amount = Number.parseFloat(value);
  if (Number.isNaN(amount)) return 16;
  if (value.endsWith('rem') || value.endsWith('em')) {
    return Math.round(clamp(amount * 16, 0, 128));
  }
  return Math.round(clamp(amount, 0, 128));
};

const radiusToPixels = (value?: string) => {
  if (!value) return 0;
  const amount = Number.parseFloat(value);
  if (Number.isNaN(amount)) return 0;
  const pixels =
    value.endsWith('rem') || value.endsWith('em') ? amount * 16 : amount;
  return Math.round(clamp(pixels, 0, 64));
};

const ORIENTATION_OPTIONS = [
  { value: 'flex-start', label: 'Left' },
  { value: 'center', label: 'Center' },
  { value: 'flex-end', label: 'Right' },
] as const;

const BORDER_OPTIONS = [
  { value: 'solid', label: 'Line' },
  { value: 'double', label: 'Double line' },
  { value: 'dashed', label: 'Dashed' },
] as const;

const getBorderColor = (border?: string) =>
  border?.match(
    /(#[\da-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|var\([^)]*\))$/i
  )?.[0] || '#CBD5E1';

interface ContainerEditorProps {
  container: ContainerNode;
  onUpdate: (flex: FlexProperties, style?: Record<string, string>) => void;
  onDelete: () => void;
  isRoot?: boolean;
  embedded?: boolean;
  backgroundOnly?: boolean;
  plugins?: Plugin[];
  onElementSelect?: (nodeId: string) => void;
  onElementMove?: (nodeId: string, targetIndex: number) => void;
  onElementDelete?: (nodeId: string) => void;
}

export default function ContainerEditor({
  container,
  onUpdate,
  onDelete,
  isRoot = false,
  embedded = false,
  backgroundOnly = false,
  plugins = [],
  onElementSelect,
  onElementMove,
  onElementDelete,
}: ContainerEditorProps) {
  const { text } = useI18n();
  const [section, setSection] = useState<'general' | 'elements'>('general');
  const layoutName = container.flex.flexDirection.startsWith('row')
    ? text("Row")
    : text("Column");
  const isRow = container.flex.flexDirection.startsWith('row');
  const savedTextAlignment = container.style?.['text-align'];
  const contentOrientation =
    savedTextAlignment === 'center'
      ? 'center'
      : savedTextAlignment === 'right'
        ? 'flex-end'
        : savedTextAlignment === 'left'
          ? 'flex-start'
          : container.flex.alignItems;
  const elementPosition =
    container.style?.['margin-left'] === 'auto'
      ? container.style?.['margin-right'] === 'auto'
        ? 'center'
        : 'flex-end'
      : 'flex-start';
  const selectedBorderStyle = BORDER_OPTIONS.find(({ value }) =>
    container.flex.border?.split(/\s+/).includes(value)
  )?.value;
  const updateFlex = (updates: Partial<FlexProperties>) => {
    onUpdate({ ...container.flex, ...updates }, container.style);
  };
  const updateElementPosition = (
    value: (typeof ORIENTATION_OPTIONS)[number]['value']
  ) => {
    const nextStyle: Record<string, string> = {
      ...container.style,
      'margin-left': value === 'flex-start' ? '0' : 'auto',
      'margin-right': value === 'flex-end' ? '0' : 'auto',
    };

    if (isRow) delete nextStyle['text-align'];

    onUpdate(
      isRow
        ? {
            ...container.flex,
            justifyContent: 'flex-start',
            alignSelf: value,
          }
        : container.flex,
      nextStyle
    );
  };
  const updateContentOrientation = (
    value: (typeof ORIENTATION_OPTIONS)[number]['value']
  ) => {
    const textAlign =
      value === 'flex-start'
        ? 'left'
        : value === 'flex-end'
          ? 'right'
          : 'center';
    onUpdate(
      { ...container.flex, alignItems: value },
      { ...container.style, 'text-align': textAlign }
    );
  };
  const updateBorderStyle = (
    value: (typeof BORDER_OPTIONS)[number]['value']
  ) => {
    const width = value === 'double' ? '3px' : '1px';
    updateFlex({
      border: `${width} ${value} ${getBorderColor(container.flex.border)}`,
    });
  };

  return (
    <div
      className={`container-editor ${embedded ? 'container-editor--embedded' : ''}`}
    >
      {!embedded && (
        <div className="container-editor-header">
          <h3>{isRoot ? text("Page layout") : text("{layout} settings", { layout: layoutName })}</h3>
        </div>
      )}

      {!backgroundOnly && !isRoot && (
        <div className="editor-tabs" role="tablist" aria-label={text("{layout} editor sections", { layout: layoutName })}>
          <button
            type="button"
            className={section === 'general' ? 'editor-tab editor-tab--active' : 'editor-tab'}
            onClick={() => setSection('general')}
          >
             {text("General")} </button>
          <button
            type="button"
            className={section === 'elements' ? 'editor-tab editor-tab--active' : 'editor-tab'}
            onClick={() => setSection('elements')}
          >
             {text("Elements")} </button>
        </div>
      )}

      <div className="container-editor-content">
        {section === 'elements' && !isRoot ? (
          <div className="editor-elements">
            <NestedLayoutElements
              children={container.children as LayoutNode[]}
              plugins={plugins}
              onSelect={(nodeId) => onElementSelect?.(nodeId)}
              onMove={(nodeId, targetIndex) => onElementMove?.(nodeId, targetIndex)}
              onDelete={onElementDelete}
            />
          </div>
        ) : backgroundOnly ? (
          <div className="form-field">
            <ColorPicker
              label={text("Background color")}
              value={container.flex.backgroundColor || ''}
              defaultColor="#ffffff"
              showAlpha
              onChange={(backgroundColor) => updateFlex({ backgroundColor })}
            />
          </div>
        ) : (
          <>
            <div className="form-field">
              <label className="form-label" htmlFor={`section-link-${container.id}`}>
                {text('Section link')}
              </label>
              <Input
                id={`section-link-${container.id}`}
                value={sectionFragment(container.id)}
                readOnly
                onFocus={(event) => event.target.select()}
                aria-describedby={`section-link-hint-${container.id}`}
              />
              <p id={`section-link-hint-${container.id}`} className="form-help">
                {text('Choose this section when editing a navigation menu item, or copy this link into a button.')}
              </p>
            </div>
            <FormField label={text("Position on page")}>
              <div className="container-editor-orientation">
                {ORIENTATION_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={`container-editor-orientation-option${elementPosition === option.value ? ' container-editor-orientation-option--selected' : ''}`}
                    aria-label={text(option.label)}
                    aria-pressed={elementPosition === option.value}
                    onClick={() => updateElementPosition(option.value)}
                  >
                    <span
                      className={`container-editor-orientation-preview container-editor-orientation-preview--${option.value}`}
                      aria-hidden="true"
                    >
                      <span />
                    </span>
                    <span>{text(option.label)}</span>
                  </button>
                ))}
              </div>
            </FormField>

            {!isRow && (
              <FormField label={text("Content orientation")}>
                <div className="container-editor-orientation">
                  {ORIENTATION_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className={`container-editor-orientation-option${contentOrientation === option.value ? ' container-editor-orientation-option--selected' : ''}`}
                      aria-label={text(option.label)}
                      aria-pressed={contentOrientation === option.value}
                      onClick={() => updateContentOrientation(option.value)}
                    >
                      <span
                        className={`container-editor-orientation-preview container-editor-orientation-preview--${option.value}`}
                        aria-hidden="true"
                      >
                        <span />
                      </span>
                      <span>{text(option.label)}</span>
                    </button>
                  ))}
                </div>
              </FormField>
            )}

            <FormField label={text("Content width")}>
              <div className="container-editor-range">
                <input
                  type="range"
                  min="10"
                  max="100"
                  step="1"
                  value={widthToPercent(container.flex.width)}
                  aria-label={text("Content width")}
                  onChange={(e) => updateFlex({ width: `${e.target.value}%` })}
                  className="container-editor-range-input"
                />
              </div>
            </FormField>

            <FormField label={text("Spacing")}>
              <div className="container-editor-range">
                <input
                  type="range"
                  min="0"
                  max="128"
                  step="1"
                  value={spacingToPixels(container.flex.gap)}
                  aria-label={text("Spacing")}
                  onChange={(e) => updateFlex({ gap: `${e.target.value}px` })}
                  className="container-editor-range-input"
                />
              </div>
            </FormField>

            <div className="form-field">
              <ColorPicker
                label={text("Background color")}
                value={container.flex.backgroundColor || ''}
                defaultColor="#ffffff"
                showAlpha
                onChange={(backgroundColor) => updateFlex({ backgroundColor })}
              />
            </div>

            <FormField label={text("Border")}>
              <div className="container-editor-border-options">
                {BORDER_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={`container-editor-border-option${selectedBorderStyle === option.value ? ' container-editor-border-option--selected' : ''}`}
                    aria-label={text(option.label)}
                    aria-pressed={selectedBorderStyle === option.value}
                    onClick={() => updateBorderStyle(option.value)}
                  >
                    <span
                      className={`container-editor-border-preview container-editor-border-preview--${option.value}`}
                      aria-hidden="true"
                    />
                    <span>{text(option.label)}</span>
                  </button>
                ))}
              </div>
            </FormField>

            <FormField label={text("Border radius")}>
              <div className="container-editor-range">
                <input
                  type="range"
                  min="0"
                  max="64"
                  step="1"
                  value={radiusToPixels(container.flex.borderRadius)}
                  aria-label={text("Border radius")}
                  onChange={(e) =>
                    updateFlex({ borderRadius: `${e.target.value}px` })
                  }
                  className="container-editor-range-input"
                />
              </div>
            </FormField>
          </>
        )}

        {!isRoot && section === 'general' && (
          <div className="container-editor-delete">
            <button
              type="button"
              onClick={onDelete}
              className="ui-button ui-button--danger ui-button--sm"
            >
               {text("Delete {name}", { name: layoutName })}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// FormField component
interface FormFieldProps {
  label: string;
  children: React.ReactNode;
}

function FormField({ label, children }: FormFieldProps) {
  return (
    <div className="form-field">
      <label className="form-label">{label}</label>
      {children}
    </div>
  );
}
