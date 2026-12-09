import { useI18n } from '../../../i18n';
import type { DragEvent } from 'react';
import EditorElementRow from './EditorElementRow';
import {
  getPluginLayoutElement,
  getPluginLayoutElementLabel,
} from './layoutElements';

export interface PluginElementTreeItem {
  key: string;
  label: string;
  textContent?: unknown;
  onEdit: () => void;
  onDelete?: () => void;
  editable?: boolean;
}

interface PluginElementTreeProps {
  data: Record<string, any>;
  order: string[];
  items: Map<string, PluginElementTreeItem>;
  draggedKey: string | null;
  dropTargetKey: string | null;
  onDraggedKeyChange: (key: string | null) => void;
  onDropTargetKeyChange: (key: string | null) => void;
  onMove: (fromKey: string, toKey: string) => void;
  onDeleteLayout: (key: string) => void;
}

export default function PluginElementTree({
  data,
  order,
  items,
  draggedKey,
  dropTargetKey,
  onDraggedKeyChange,
  onDropTargetKeyChange,
  onMove,
  onDeleteLayout,
}: PluginElementTreeProps) {
  const { text } = useI18n();
  const finishDrag = () => {
    onDraggedKeyChange(null);
    onDropTargetKeyChange(null);
  };
  const dragProps = (key: string) => ({
    draggable: true,
    isDragging: draggedKey === key,
    isDropTarget: dropTargetKey === key && draggedKey !== key,
    onDragStart: (event: DragEvent<HTMLButtonElement>) => {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', key);
      onDraggedKeyChange(key);
      onDropTargetKeyChange(key);
    },
    onDragOver: (event: DragEvent<HTMLDivElement>) => {
      if (!draggedKey) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
    },
    onDragEnter: () => {
      if (draggedKey) onDropTargetKeyChange(key);
    },
    onDrop: (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      const fromKey = event.dataTransfer.getData('text/plain') || draggedKey;
      if (fromKey) onMove(fromKey, key);
      finishDrag();
    },
    onDragEnd: finishDrag,
  });

  const renderNativeRow = (key: string) => {
    const item = items.get(key);
    if (!item) return null;
    return (
      <EditorElementRow
        key={key}
        label={item.label}
        textContent={item.textContent}
        onEdit={item.onEdit}
        onDelete={item.onDelete}
        editable={item.editable !== false}
        {...dragProps(key)}
      />
    );
  };

  return (
    <>
      {order.map((key) => {
        const layout = getPluginLayoutElement(data, key);
        if (!layout) return renderNativeRow(key);
        return (
          <div className="editor-element-group" key={key}>
            <EditorElementRow
              label={getPluginLayoutElementLabel(layout)}
              onEdit={() => undefined}
              onDelete={() => onDeleteLayout(key)}
              editable={false}
              {...dragProps(key)}
            />
            {layout.type !== 'separator' && (
              <div
                className={`editor-element-group__children plugin-layout-slots${
                  dropTargetKey === key ? ' plugin-layout-slots--drop-target' : ''
                }`}
                onDragOver={(event) => {
                  if (!draggedKey) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                }}
                onDragEnter={() => {
                  if (draggedKey) onDropTargetKeyChange(key);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const fromKey =
                    event.dataTransfer.getData('text/plain') || draggedKey;
                  if (fromKey) onMove(fromKey, key);
                  finishDrag();
                }}
              >
                {layout.children.length > 0 ? (
                  layout.children.map(renderNativeRow)
                ) : (
                  <div className="plugin-layout-slots__empty">
                    {text("Drag an element here")}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
