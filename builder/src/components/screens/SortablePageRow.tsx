import { useI18n } from '../../i18n';
import type { ReactNode } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

export default function SortablePageRow({
  id,
  name,
  disabled,
  children,
}: {
  id: string;
  name: string;
  disabled: boolean;
  children: (handle: ReactNode) => ReactNode;
}) {
  const { text } = useI18n();
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled });

  const handle = (
    <button
      ref={setActivatorNodeRef}
      type="button"
      className="page-drag-handle"
      {...attributes}
      {...listeners}
      aria-label={text('Drag to reorder {name}', { name })}
      title={text('Drag to reorder')}
      disabled={disabled}
    >
      <svg
        width="16"
        height="20"
        viewBox="0 0 16 20"
        fill="currentColor"
        aria-hidden="true"
      >
        {[5, 10, 15].map((y) => (
          <g key={y}>
            <circle cx="5" cy={y} r="1.5" />
            <circle cx="11" cy={y} r="1.5" />
          </g>
        ))}
      </svg>
    </button>
  );

  return (
    <div
      ref={setNodeRef}
      className={`page-list-item${isDragging ? ' page-list-item--dragging' : ''}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      {children(handle)}
    </div>
  );
}
