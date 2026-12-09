import { useI18n } from '../../../i18n';
import type { DragEvent } from 'react';
import { formatElementTextPreview } from './elementPreview';

interface EditorElementRowProps {
  label: string;
  textContent?: unknown;
  onEdit?: () => void;
  onDelete?: () => void;
  editable?: boolean;
  draggable?: boolean;
  isDragging?: boolean;
  isDropTarget?: boolean;
  onDragStart?: (event: DragEvent<HTMLButtonElement>) => void;
  onDragOver?: (event: DragEvent<HTMLDivElement>) => void;
  onDragEnter?: (event: DragEvent<HTMLDivElement>) => void;
  onDrop?: (event: DragEvent<HTMLDivElement>) => void;
  onDragEnd?: (event: DragEvent<HTMLButtonElement>) => void;
}

function EditElementIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function DeleteElementIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="m19 6-1 14H6L5 6" />
      <path d="M10 11v5M14 11v5" />
    </svg>
  );
}

export default function EditorElementRow({
  label,
  textContent,
  onEdit,
  onDelete,
  editable = true,
  draggable = false,
  isDragging = false,
  isDropTarget = false,
  onDragStart,
  onDragOver,
  onDragEnter,
  onDrop,
  onDragEnd,
}: EditorElementRowProps) {
  const { text } = useI18n();
  const localizedLabel = text(label);
  const textPreview = formatElementTextPreview(textContent);
  const accessibleLabel = textPreview ? `${localizedLabel} (${textPreview})` : localizedLabel;
  const rowLabel = (
    <span className="editor-element-row-label">
      <span>{localizedLabel}</span>
      {textPreview && (
        <span className="editor-element-row-preview">
          {' ('}
          <em>{textPreview}</em>
          {')'}
        </span>
      )}
    </span>
  );

  return (
    <div
      className={[
        'editor-element-row',
        isDragging ? 'editor-element-row--dragging' : '',
        isDropTarget ? 'editor-element-row--drop-target' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onDragOver={onDragOver}
      onDragEnter={onDragEnter}
      onDrop={onDrop}
    >
      {draggable ? (
        <button
          type="button"
          className="editor-element-row-drag"
          draggable
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          aria-label={text("Move {name}", { name: accessibleLabel })}
          title={text("Drag to reorder")}
        >
          <span className="editor-element-row-handle" aria-hidden="true" />
        </button>
      ) : (
        <span
          className="editor-element-row-drag editor-element-row-drag--static"
          aria-hidden="true"
        >
          <span className="editor-element-row-handle" aria-hidden="true" />
        </span>
      )}
      {onEdit ? (
        <button
          type="button"
          className="editor-element-row-main"
          onClick={onEdit}
        >
          {rowLabel}
        </button>
      ) : (
        <div className="editor-element-row-main editor-element-row-main--static">
          {rowLabel}
        </div>
      )}
      <div className="editor-element-row-actions">
        {editable && onEdit && (
          <button
            type="button"
            className="navbar-element-icon-button"
            onClick={onEdit}
            aria-label={text("Edit {name}", { name: accessibleLabel })}
            title={text("Edit {name}", { name: accessibleLabel })}
          >
            <EditElementIcon />
          </button>
        )}
        {onDelete && (
          <button
            type="button"
            className="navbar-element-icon-button navbar-element-icon-button--danger"
            onClick={onDelete}
            aria-label={text("Delete {name}", { name: accessibleLabel })}
            title={text("Delete {name}", { name: accessibleLabel })}
          >
            <DeleteElementIcon />
          </button>
        )}
      </div>
    </div>
  );
}
