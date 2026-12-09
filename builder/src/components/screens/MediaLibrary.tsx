import { ActionButton } from '../ui/primitives';
import { useI18n } from '../../i18n';
import { useEffect, useRef, useState } from 'react';
import { MediaItem, mediaApi } from '../../api/client';
import ModalDialog from '../ui/ModalDialog';
import './MediaLibrary.css';

export default function MediaLibrary() {
  const { text } = useI18n();
  const fileInput = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [copiedUrl, setCopiedUrl] = useState('');
  const [selected, setSelected] = useState<MediaItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const openImage = (item: MediaItem) => {
    setSelected(item);
    setConfirmDelete(false);
    setDeleteError('');
  };

  const deleteImage = async () => {
    if (!selected || deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await mediaApi.delete(selected.filename);
      setItems((current) => current.filter((item) => item.url !== selected.url));
      setSelected(null);
      setConfirmDelete(false);
    } catch (deleteFailure: any) {
      if (deleteFailure?.response?.status === 409) {
        setDeleteError('This image is in use. Remove its references before deleting it.');
        setConfirmDelete(false);
        try {
          const refreshed = await mediaApi.list();
          setItems(refreshed);
          setSelected(refreshed.find((item) => item.url === selected.url) || selected);
        } catch { /* Keep the deletion error visible if refreshing fails. */ }
      } else {
        setDeleteError('Could not delete the image. Please try again.');
      }
    } finally {
      setDeleting(false);
    }
  };

  const loadItems = async () => {
    try {
      setLoading(true);
      setItems(await mediaApi.list());
      setError('');
    } catch {
      setError('Could not load the media library.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadItems();
  }, []);

  const upload = async (files: FileList) => {
    setUploading(true);
    setError('');
    try {
      for (const file of Array.from(files)) await mediaApi.upload(file);
      await loadItems();
    } catch (uploadError: any) {
      setError(
        uploadError?.response?.data?.error || 'Could not upload the image.'
      );
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      window.setTimeout(() => setCopiedUrl(''), 1600);
    } catch {
      setError('Could not copy the image URL.');
    }
  };

  return (
    <div className="media-library-screen">
      <header className="media-library-header">
        <div>
          <span className="media-library-eyebrow">
            {text('Website assets')}
          </span>
          <h1>{text('Media library')}</h1>
          <p>
            {text(
              'Upload images once, then reuse them in pages and blog posts.'
            )}
          </p>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
          multiple
          hidden
          onChange={(event) => {
            if (event.target.files?.length) void upload(event.target.files);
          }}
        />
        <ActionButton
          type="button"
          variant="primary"
          disabled={uploading}
          onClick={() => fileInput.current?.click()}
        >
          {uploading ? text('Uploading…') : text('Upload images')}
        </ActionButton>
      </header>

      {error && (
        <div className="media-library-error" role="alert">
          {text(error)}
        </div>
      )}
      {loading ? (
        <div className="media-library-empty">{text('Loading media…')}</div>
      ) : items.length === 0 ? (
        <div className="media-library-empty">
          <strong>{text('No images yet')}</strong>
          <span>
            {text('Upload your first image to make it available everywhere.')}
          </span>
        </div>
      ) : (
        <div className="media-library-grid">
          {items.map((item) => (
            <article className="media-library-card" key={item.url}>
              <div className="media-library-thumbnail">
                <img src={item.url} alt={item.filename} loading="lazy" />
              </div>
              <div className="media-library-card-body">
                <strong title={item.filename}>{item.filename}</strong>
                <span>{formatFileSize(item.size)}</span>
                {item.usage && item.usage.length > 0 && (
                  <span className="media-library-used">
                    {text('Usage locations: {count}', { count: item.usage.length })}
                  </span>
                )}
                <button
                  type="button"
                  className="media-library-card-open"
                  aria-label={text('Preview {name}', { name: item.filename })}
                  onClick={() => openImage(item)}
                >
                  {text('View details')}
                </button>
                <button
                  type="button"
                  className="media-library-card-copy"
                  onClick={() => void copyUrl(item.url)}
                >
                  {copiedUrl === item.url ? text('Copied') : text('Copy URL')}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      <ModalDialog
        isOpen={selected !== null}
        onOpenChange={(open) => { if (!open && !deleting) setSelected(null); }}
        title={selected?.filename || text('Image preview')}
        size="wide"
      >
        {selected && (
          <div className="media-library-details">
            <img className="media-library-preview" src={selected.url} alt={selected.filename} />
            <a href={selected.url} target="_blank" rel="noreferrer">{text('Open original image')}</a>
            <span>{formatFileSize(selected.size)}</span>
            {selected.usage && selected.usage.length > 0 && (
              <>
                <h3>{text('Website usage')}</h3>
                <p>{text('Includes saved drafts, published content and website settings.')}</p>
                <ul className="media-library-usage">
                  {selected.usage.map((usage, index) => (
                    <li key={`${usage.kind}-${usage.id}-${index}`}>
                      <strong>{usage.title}</strong>
                      <span>{text(usage.kind)}{usage.status ? ` · ${text(usage.status)}` : ''}</span>
                    </li>
                  ))}
                </ul>
                <p>{text('This image is in use. Remove its references before deleting it.')}</p>
              </>
            )}
            {deleteError && <p className="media-library-error" role="alert">{text(deleteError)}</p>}
            {confirmDelete ? (
              <div className="media-library-delete-confirm">
                <p>{text('Permanently delete this image? This cannot be undone.')}</p>
                <div className="media-library-actions">
                  <ActionButton type="button" variant="secondary" disabled={deleting} onClick={() => setConfirmDelete(false)}>{text('Cancel')}</ActionButton>
                  <ActionButton type="button" variant="danger" disabled={deleting} onClick={() => void deleteImage()}>{text(deleting ? 'Deleting…' : 'Delete permanently')}</ActionButton>
                </div>
              </div>
            ) : (
              <div className="media-library-actions">
                <ActionButton type="button" variant="secondary" onClick={() => void copyUrl(selected.url)}>{text(copiedUrl === selected.url ? 'Copied' : 'Copy URL')}</ActionButton>
                <ActionButton type="button" variant="danger" disabled={selected.usage == null || selected.usage.length > 0} onClick={() => setConfirmDelete(true)}>{text('Delete image')}</ActionButton>
              </div>
            )}
          </div>
        )}
      </ModalDialog>
    </div>
  );
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
