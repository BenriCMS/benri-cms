import { useI18n } from "../../../../i18n";
import { useState } from 'react';
import type { Plugin } from '../../../../api/client';
import type { GalleryEditorTarget } from '../../LayoutCanvas';
import DynamicForm from '../../../form/DynamicForm';
import MediaPicker from '../../../form/MediaPicker';
import SliderControl from '../../../ui/SliderControl';
import { getDefaultsFromSchema, pickSchemaFields, pickUiFields } from '../schemaUtils';
import { moveGalleryImage, reconcileGalleryImages, type GalleryImageData } from '../galleryUtils';
import './GallerySettingsEditor.css';

interface GallerySettingsEditorProps {
  plugin: Plugin;
  data: Record<string, any>;
  target: GalleryEditorTarget;
  onTargetChange: (target: GalleryEditorTarget) => void;
  onChange: (data: Record<string, any>) => void;
  onDelete: () => void;
}

const GENERAL_FIELDS = [
  'layout', 'columns_desktop', 'columns_tablet', 'columns_mobile', 'gap',
  'aspect_ratio', 'object_fit', 'border_radius', 'show_captions', 'lightbox',
  'lightbox_captions', 'custom_class',
];

const numberValue = (value: unknown, fallback: number) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
};

export default function GallerySettingsEditor({
  plugin, data, target, onTargetChange, onChange, onDelete,
}: GallerySettingsEditorProps) {
  const { text, language } = useI18n();
  const [activeTab, setActiveTab] = useState<'general' | 'images'>('images');
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const mergedData = { ...getDefaultsFromSchema(plugin.schema, language), ...data };
  const images: GalleryImageData[] = Array.isArray(mergedData.images) ? mergedData.images : [];
  const updateData = (nextData: Record<string, any>) => onChange({ ...mergedData, ...nextData });
  const updateImage = (index: number, nextImage: GalleryImageData) => {
    const nextImages = [...images];
    nextImages[index] = nextImage;
    updateData({ images: nextImages });
  };
  const removeImage = (index: number) => {
    updateData({ images: images.filter((_item, itemIndex) => itemIndex !== index) });
    if (target.type === 'image') onTargetChange({ type: 'general' });
  };
  const renderImageFields = (image: GalleryImageData, index: number) => (
    <div className="gallery-settings-editor__fields">
      <label>
        <span>{text("Alternative text")}</span>
        <input
          className="ui-field-input"
          value={image.alt || ''}
          onChange={(event) => updateImage(index, { ...image, alt: event.target.value })}
          placeholder={text("Describe the image for visitors who cannot see it")}
        />
      </label>
      <label>
        <span>{text("Caption")}</span>
        <input
          className="ui-field-input"
          value={image.caption || ''}
          onChange={(event) => updateImage(index, { ...image, caption: event.target.value })}
          placeholder={text("Optional caption")}
        />
      </label>
      <details
        key={target.type === 'image' ? target.mode : 'gallery-list'}
        open={target.type === 'image' ? target.mode === 'crop' : undefined}
      >
        <summary>{text("Crop and position")}</summary>
        <div className="gallery-settings-editor__crop-controls">
          <SliderControl
            label={text("Image zoom")}
            value={numberValue(image.image_scale, 100)}
            min={100}
            max={400}
            step={1}
            displayValue={`${numberValue(image.image_scale, 100)}%`}
            onChange={(value) => updateImage(index, { ...image, image_scale: value })}
          />
          <SliderControl
            label={text("Visible area: Horizontal")}
            value={numberValue(image.image_focus_x, 50)}
            min={0}
            max={100}
            step={0.01}
            displayValue={`${numberValue(image.image_focus_x, 50)}%`}
            onChange={(value) => updateImage(index, { ...image, image_focus_x: value })}
          />
          <SliderControl
            label={text("Visible area: Vertical")}
            value={numberValue(image.image_focus_y, 50)}
            min={0}
            max={100}
            step={0.01}
            displayValue={`${numberValue(image.image_focus_y, 50)}%`}
            onChange={(value) => updateImage(index, { ...image, image_focus_y: value })}
          />
        </div>
      </details>
    </div>
  );

  if (target.type === 'image') {
    const image = images[target.index];
    return (
      <div className="block-editor block-editor--sectioned gallery-settings-editor">
        <div className="block-editor-header">
          <div className="block-editor-breadcrumb">
            <button type="button" className="page-part-editor-breadcrumb-link" onClick={() => onTargetChange({ type: 'general' })}>
              {text("Gallery")}</button>
            <span className="page-part-editor-breadcrumb-separator" aria-hidden="true">/</span>
            <span className="block-editor-title" aria-current="page">{text("Image {number}", { number: target.index + 1 })}</span>
          </div>
        </div>
        <div className="gallery-settings-editor__images">
          {image ? (
            <section className="gallery-settings-editor__item">
              <header className="gallery-settings-editor__item-header gallery-settings-editor__item-header--single">
                <img src={image.url} alt="" loading="lazy" />
                <strong>{text("Image {number}", { number: target.index + 1 })}</strong>
                <button type="button" className="gallery-settings-editor__remove" onClick={() => removeImage(target.index)} aria-label={text("Remove image {value0}", { value0: target.index + 1 })}>
                  {text("Remove")}</button>
              </header>
              {renderImageFields(image, target.index)}
            </section>
          ) : (
            <div className="editor-elements__empty">{text("This image is no longer in the gallery.")}</div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="block-editor block-editor--sectioned gallery-settings-editor">
      <div className="block-editor-header"><span className="block-editor-title">{text("Gallery")}</span></div>
      <div className="editor-tabs" role="tablist" aria-label={text("Gallery editor sections")}>
        <button type="button" className={activeTab === 'images' ? 'editor-tab editor-tab--active' : 'editor-tab'} aria-selected={activeTab === 'images'} role="tab" onClick={() => setActiveTab('images')}>{text("Images")}</button>
        <button type="button" className={activeTab === 'general' ? 'editor-tab editor-tab--active' : 'editor-tab'} aria-selected={activeTab === 'general'} role="tab" onClick={() => setActiveTab('general')}>{text("Settings")}</button>
      </div>
      {activeTab === 'general' ? (
        <div className="editor-panel-flat gallery-settings-editor__general">
          <DynamicForm schema={pickSchemaFields(plugin.schema, GENERAL_FIELDS)} uiConfig={pickUiFields(plugin.ui_config, GENERAL_FIELDS)} data={mergedData} onChange={updateData} />
        </div>
      ) : (
        <div className="gallery-settings-editor__images">
          <MediaPicker
            label={text("Gallery images")}
            value={images.map((image) => image.url)}
            onChange={(urls) => updateData({ images: reconcileGalleryImages(images, urls) })}
            description={text("Choose several images, then drag them below to set their order.")}
            multiple
            compact
          />
          {images.length === 0 ? (
            <div className="editor-elements__empty">{text("Choose images from the media library to start the gallery.")}</div>
          ) : (
            <div className="gallery-settings-editor__list">
              {images.map((image, index) => (
                <section
                  key={`${image.url}-${index}`}
                  className={[
                    'gallery-settings-editor__item',
                    draggedIndex === index ? 'gallery-settings-editor__item--dragging' : '',
                    dropIndex === index && draggedIndex !== index ? 'gallery-settings-editor__item--drop-target' : '',
                  ].filter(Boolean).join(' ')}
                  onDragOver={(event) => {
                    if (draggedIndex === null) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                  }}
                  onDragEnter={() => { if (draggedIndex !== null) setDropIndex(index); }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const fromIndex = Number(event.dataTransfer.getData('text/plain'));
                    if (Number.isInteger(fromIndex)) updateData({ images: moveGalleryImage(images, fromIndex, index) });
                    setDraggedIndex(null);
                    setDropIndex(null);
                  }}
                >
                  <header className="gallery-settings-editor__item-header">
                    <button
                      type="button"
                      className="gallery-settings-editor__drag"
                      draggable={images.length > 1}
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('text/plain', String(index));
                        setDraggedIndex(index);
                        setDropIndex(index);
                      }}
                      onDragEnd={() => { setDraggedIndex(null); setDropIndex(null); }}
                      aria-label={text("Move image {value0}", { value0: index + 1 })}
                      title={text("Drag to reorder")}
                    ><span aria-hidden="true" /></button>
                    <img src={image.url} alt="" loading="lazy" />
                    <strong>{text("Image {number}", { number: index + 1 })}</strong>
                    <button type="button" className="gallery-settings-editor__remove" onClick={() => removeImage(index)} aria-label={text("Remove image {value0}", { value0: index + 1 })}>{text("Remove")}</button>
                  </header>
                  {renderImageFields(image, index)}
                </section>
              ))}
            </div>
          )}
        </div>
      )}
      {activeTab === 'general' && (
        <div className="block-editor-danger-zone">
          <button onClick={onDelete} className="ui-button ui-button--danger ui-button--sm">{text("Remove whole gallery")}</button>
        </div>
      )}
    </div>
  );
}
