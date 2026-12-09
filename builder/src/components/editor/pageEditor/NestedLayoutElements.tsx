import { getPluginLabel, useI18n } from '../../../i18n';
import { useState } from 'react';
import type { DragEvent } from 'react';
import type { LayoutNode, Plugin } from '../../../api/client';
import EditorElementRow from './EditorElementRow';
import { getVisualBlockText } from './elementPreview';

export default function NestedLayoutElements({
  children,
  plugins,
  onSelect,
  onMove,
  onDelete,
}: {
  children: LayoutNode[];
  plugins: Plugin[];
  onSelect: (nodeId: string) => void;
  onMove: (nodeId: string, targetIndex: number) => void;
  onDelete?: (nodeId: string) => void;
}) {
  const { text, language } = useI18n();
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);

  const finishDrag = () => {
    setDraggedId(null);
    setDropTargetId(null);
  };

  const labelFor = (node: LayoutNode) =>
    node.type === 'block'
      ? getPluginLabel(node.plugin, plugins.find((plugin) => plugin.id === node.plugin)?.name || node.plugin, language)
      : node.flex.flexDirection.startsWith('row')
        ? text("Row")
        : text("Column");

  if (!children.length) {
    return (
      <div className="editor-elements__empty">
         {text("Drag an element from the element list and drop it into this layout.")} </div>
    );
  }

  return (
    <div className="editor-elements__list">
      {children.map((child, index) => (
        <EditorElementRow
          key={child.id}
          label={labelFor(child)}
          textContent={
            child.type === 'block'
              ? getVisualBlockText(child.plugin, child.data)
              : undefined
          }
          onEdit={() => onSelect(child.id)}
          onDelete={onDelete ? () => onDelete(child.id) : undefined}
          draggable
          isDragging={draggedId === child.id}
          isDropTarget={dropTargetId === child.id && draggedId !== child.id}
          onDragStart={(event: DragEvent<HTMLButtonElement>) => {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', child.id);
            setDraggedId(child.id);
            setDropTargetId(child.id);
          }}
          onDragOver={(event: DragEvent<HTMLDivElement>) => {
            if (!draggedId) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
          }}
          onDragEnter={() => {
            if (draggedId) setDropTargetId(child.id);
          }}
          onDrop={(event: DragEvent<HTMLDivElement>) => {
            event.preventDefault();
            const nodeId =
              event.dataTransfer.getData('text/plain') || draggedId;
            if (nodeId && nodeId !== child.id) onMove(nodeId, index);
            finishDrag();
          }}
          onDragEnd={finishDrag}
        />
      ))}
    </div>
  );
}
