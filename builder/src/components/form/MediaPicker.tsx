import { useI18n } from "../../i18n";
import { useEffect, useRef, useState } from 'react';
import { MediaItem, mediaApi } from '../../api/client';
import { ModalDialog } from '../ui';
import './MediaPicker.css';

type MediaTab = 'upload' | 'library' | 'url';

interface MediaPickerBaseProps {
  label: string;
  placeholder?: string;
  description?: string;
  compact?: boolean;
}

type MediaPickerProps = MediaPickerBaseProps &
  (
    | { multiple?: false; value: string; onChange: (value: string) => void }
    | { multiple: true; value: string[]; onChange: (value: string[]) => void }
  );

export default function MediaPicker(props: MediaPickerProps) {
  const { text } = useI18n();
  const {
    label,
    placeholder = 'Paste an image link',
    description,
    compact = false,
    multiple = false,
  } = props;
  const values = Array.isArray(props.value)
    ? props.value
    : props.value
      ? [props.value]
      : [];
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<MediaTab>('library');
  const [draft, setDraft] = useState<string[]>(values);
  const [urlDraft, setUrlDraft] = useState('');
  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const loadItems = async () => {
    try {
      setLoading(true);
      setItems(await mediaApi.list());
    } catch {
      setError('Could not load the media library.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setDraft(values);
    setUrlDraft('');
    setActiveTab('library');
    setError('');
    void loadItems();
  }, [open, props.value]);

  const uploadImages = async (files: FileList) => {
    setUploading(true);
    setError('');
    try {
      const uploads = await Promise.all(
        Array.from(files).map((file) => mediaApi.upload(file))
      );
      const uploadedUrls = uploads.map((upload) => upload.url);
      setDraft((current) =>
        multiple ? [...new Set([...current, ...uploadedUrls])] : uploadedUrls.slice(-1)
      );
      await loadItems();
      setActiveTab('library');
    } catch (uploadError: any) {
      const status = uploadError?.response?.status;
      setError(
        status === 405
          ? 'Upload route is not active. Restart the builder and core servers.'
          : uploadError?.response?.data?.error || 'Could not upload this image.'
      );
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const useImage = () => {
    if (props.multiple) {
      props.onChange(draft);
    } else {
      props.onChange(draft[0] || '');
    }
    setOpen(false);
  };

  return (
    <div className={`media-picker ${compact ? 'media-picker--compact' : ''}`}>
      <label className="media-picker__label">{text(label)}</label>
      {values.length ? (
        <div className={`media-picker__preview ${multiple ? 'media-picker__preview--multiple' : ''}`}>
          {values.map((url) => <img key={url} src={url} alt="" />)}
        </div>
      ) : (
        <div className="media-picker__empty">{text("No image selected")}</div>
      )}

      <div className="media-picker__field-actions">
        <button
          type="button"
          className="media-picker__choose"
          onClick={() => setOpen(true)}
        >
          {values.length
            ? multiple ? text("Add or remove images") : text("Change image")
            : multiple ? text("Choose images") : text("Choose from media library")}
        </button>
        {values.length > 0 && (
          <button
            type="button"
            className="media-picker__remove"
            onClick={() => props.multiple ? props.onChange([]) : props.onChange('')}
          >
            {text("Remove")}</button>
        )}
      </div>

      {description && <p className="media-picker__hint">{text(description)}</p>}

      <ModalDialog
        isOpen={open}
        onOpenChange={setOpen}
        title={text("Insert Media")}
        size="wide"
        footer={
          <>
            <button
              type="button"
              className="media-picker__cancel"
              onClick={() => setOpen(false)}
            >
              {text("Cancel")}</button>
            <button
              type="button"
              className="media-picker__confirm"
              disabled={draft.length === 0}
              onClick={useImage}
            >
              {multiple ? text("Use selected images ({count})", { count: draft.length }) : text("Use selected image")}
            </button>
          </>
        }
      >
        <div className="media-picker-dialog">
          <div
            className="media-picker-tabs"
            role="tablist"
            aria-label={text("Media source")}
          >
            {(
              [
                ['upload', 'Upload files'],
                ['library', 'Media Library'],
                ['url', 'Insert from URL'],
              ] as const
            ).map(([tab, tabLabel]) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={activeTab === tab}
                className={activeTab === tab ? 'media-picker-tab--active' : ''}
                onClick={() => setActiveTab(tab)}
              >
                {tabLabel}
              </button>
            ))}
          </div>

          <input
            ref={inputRef}
            type="file"
            multiple={multiple}
            accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/x-icon,image/vnd.microsoft.icon,.ico"
            hidden
            onChange={(event) => {
              const files = event.target.files;
              if (files?.length) void uploadImages(files);
            }}
          />

          {activeTab === 'upload' && (
            <section className="media-picker-dialog__upload" role="tabpanel">
              <strong>{multiple ? text("Upload images") : text("Upload a new image")}</strong>
              <span>{text("Uploaded files will be saved to the media library for future use.")}</span>
              <button
                type="button"
                disabled={uploading}
                onClick={() => inputRef.current?.click()}
              >
                {uploading ? text("Uploading…") : text("Select files")}
              </button>
              <small>{text("PNG, JPEG, WebP, GIF, SVG, or ICO. Maximum size 20 MB.")}</small>
            </section>
          )}

          {activeTab === 'url' && (
            <section className="media-picker-dialog__link" role="tabpanel">
              <label htmlFor="media-picker-link">{text("Image URL")}</label>
              <input
                id="media-picker-link"
                type="url"
                value={urlDraft}
                onChange={(event) => {
                  setUrlDraft(event.target.value);
                  if (!multiple) setDraft(event.target.value ? [event.target.value] : []);
                }}
                placeholder={text(placeholder)}
                autoFocus
              />
              <span>{text("Enter the full URL of an image hosted elsewhere.")}</span>
              {multiple && urlDraft.trim() && (
                <button type="button" className="media-picker__add-url" onClick={() => {
                  setDraft((current) => [...new Set([...current, urlDraft.trim()])]);
                  setUrlDraft('');
                }}>{text("Add URL to selection")}</button>
              )}
            </section>
          )}

          {activeTab === 'library' && (
            <section
              className="media-picker-dialog__library"
              role="tabpanel"
              aria-label={text("Media Library")}
            >
              {loading ? (
                <p className="media-picker__hint">{text("Loading media library…")}</p>
              ) : items.length === 0 ? (
                <div className="media-picker-dialog__empty">
                  {text("No uploaded images yet. Upload one above or provide a link.")}</div>
              ) : (
                <div
                  className="media-picker__library"
                  aria-label={text("Media library")}
                >
                  {items.map((item) => {
                    const selected = draft.includes(item.url);
                    return (
                    <button
                      key={item.url}
                      type="button"
                      className={`media-picker__item ${selected ? 'media-picker__item--selected' : ''}`}
                      onClick={() => setDraft((current) =>
                        multiple
                          ? selected ? current.filter((url) => url !== item.url) : [...current, item.url]
                          : [item.url]
                      )}
                      title={item.filename}
                      aria-pressed={selected}
                    >
                      <img src={item.url} alt={item.filename} loading="lazy" />
                      <span>{item.filename}</span>
                    </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {error && (
            <div className="media-picker__error" role="alert">
              {text(error)}
            </div>
          )}
        </div>
      </ModalDialog>
    </div>
  );
}
