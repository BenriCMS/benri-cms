import { getPluginLabel, useI18n } from '../../i18n';
import { useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import {
  PiArticleLight,
  PiCardsLight,
  PiCursorLight,
  PiCubeLight,
  PiFileCodeLight,
  PiGearSixLight,
  PiGridFourLight,
  PiImageLight,
  PiListChecksLight,
  PiMegaphoneLight,
  PiMinusLight,
  PiNavigationArrowLight,
  PiNewspaperLight,
  PiQuestionLight,
  PiRectangleLight,
  PiRowsLight,
  PiStarLight,
  PiTextTLight,
  PiVideoLight,
} from 'react-icons/pi';
import {
  DndContext,
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
  closestCenter,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { useSortable } from '@dnd-kit/sortable';
import { LayoutNode, Plugin } from '../../api/client';
import './LayersPanel.css';

interface LayersPanelProps {
  root: LayoutNode;
  plugins: Plugin[];
  selectedNodeId: string | null;
  selectedPagePart: PageLayerPart | null;
  hoveredNodeId: string | null;
  onNodeSelect: (nodeId: string | null) => void;
  onPagePartSelect: (part: PageLayerPart) => void;
  onNodeHover: (nodeId: string | null) => void;
  onNodeMove: (
    nodeId: string,
    targetParentId: string,
    targetIndex: number
  ) => void;
}

export type PageLayerPart = 'page' | 'navigation' | 'footer';

export default function LayersPanel({
  root,
  plugins,
  selectedNodeId,
  selectedPagePart,
  hoveredNodeId,
  onNodeSelect,
  onPagePartSelect,
  onNodeHover,
  onNodeMove,
}: LayersPanelProps) {
  const { text, language } = useI18n();
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

  // Sensors for drag and drop
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    })
  );

  // Auto-expand to show selected node
  useEffect(() => {
    if (selectedNodeId) {
      const pathToNode = findPathToNode(root, selectedNodeId);
      if (pathToNode.length > 0) {
        setExpandedNodes((prev) => {
          const next = new Set(prev);
          pathToNode.forEach((id) => next.add(id));
          return next;
        });
      }
    }
  }, [selectedNodeId, root]);

  // Get all node IDs in the tree for sortable context
  const getAllNodeIds = (node: LayoutNode): string[] => {
    const ids = [node.id];
    if (node.type === 'container' && node.children) {
      node.children.forEach((child: LayoutNode) => {
        ids.push(...getAllNodeIds(child));
      });
    }
    if (node.type === 'block' && node.children) {
      node.children.forEach((child: LayoutNode) => {
        ids.push(...getAllNodeIds(child));
      });
    }
    return ids;
  };

  // Find parent and index of a node
  const findNodePosition = (
    node: LayoutNode,
    targetId: string,
    parentId: string | null = null,
    index: number = 0
  ): { parentId: string | null; index: number } | null => {
    if (node.id === targetId) {
      return { parentId, index };
    }
    const children = node.type === 'container' ? node.children : node.children;
    if (children) {
      for (let i = 0; i < children.length; i++) {
        const result = findNodePosition(children[i], targetId, node.id, i);
        if (result) return result;
      }
    }
    return null;
  };

  // Handle drag start
  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  // Handle drag over - determine drop target
  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;

    const activeId = active.id as string;
    const overId = over.id as string;

    if (activeId === overId) return;

    const activePosition = findNodePosition(root, activeId);
    const overPosition = findNodePosition(root, overId);

    if (!activePosition || !overPosition) return;

    // Containers and sliders can both own nested layout nodes.
    const overNode = findNodeById(root, overId);
    const canOwnChildren =
      overNode?.type === 'container' ||
      (overNode?.type === 'block' && overNode.plugin === 'slider');
    if (!overNode || !canOwnChildren) return;

    // If dropping on the same parent, handle reordering
    if (activePosition.parentId === overId) {
      // This will be handled in drag end
      return;
    }

    // If dropping on a different container, move the node
    if (activePosition.parentId !== overId) {
      const targetIndex = overNode.children?.length ?? 0;
      onNodeMove(activeId, overId, targetIndex);
    }
  };

  // Handle drag end
  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);

    if (!over) return;

    const activeId = active.id as string;
    const overId = over.id as string;

    if (activeId === overId) return;

    const activePosition = findNodePosition(root, activeId);
    const overPosition = findNodePosition(root, overId);

    if (!activePosition || !overPosition) return;

    // If dropping in the same container, reorder
    if (
      activePosition.parentId === overPosition.parentId &&
      activePosition.parentId
    ) {
      const parentNode = findNodeById(root, activePosition.parentId);
      if (
        parentNode &&
        (parentNode.type === 'container' ||
          (parentNode.type === 'block' && parentNode.plugin === 'slider'))
      ) {
        const currentIndex = activePosition.index;
        const targetIndex = overPosition.index;

        if (currentIndex !== targetIndex) {
          // Move within the same parent
          onNodeMove(activeId, activePosition.parentId, targetIndex);
        }
      }
    }
  };

  // Helper function to find node by ID
  const findNodeById = (
    node: LayoutNode,
    targetId: string
  ): LayoutNode | null => {
    if (node.id === targetId) return node;
    const children = node.type === 'container' ? node.children : node.children;
    if (children) {
      for (const child of children) {
        const found = findNodeById(child, targetId);
        if (found) return found;
      }
    }
    return null;
  };

  // Find path from root to a specific node
  const findPathToNode = (
    node: LayoutNode,
    targetId: string,
    path: string[] = []
  ): string[] => {
    if (node.id === targetId) {
      return path;
    }
    const children = node.type === 'container' ? node.children : node.children;
    if (children) {
      for (const child of children) {
        const result = findPathToNode(child, targetId, [...path, node.id]);
        if (result.length > 0) {
          return result;
        }
      }
    }
    return [];
  };

  const toggleExpanded = (nodeId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  };

  const getPluginInfo = (pluginId: string) => {
    return plugins.find((p) => p.id === pluginId);
  };

  const getNodeIcon = (node: LayoutNode) => {
    if (node.type === 'container') {
      return <PiRowsLight />;
    }
    if (node.type === 'block' && node.plugin) {
      switch (node.plugin) {
        case 'text-block':
          return <PiTextTLight />;
        case 'image-block':
          return <PiImageLight />;
        case 'video-embed':
          return <PiVideoLight />;
        case 'hero':
          return <PiStarLight />;
        case 'card':
          return <PiCardsLight />;
        case 'content-grid':
          return <PiGridFourLight />;
        case 'feature-grid':
          return <PiListChecksLight />;
        case 'cta-section':
          return <PiMegaphoneLight />;
        case 'button':
          return <PiCursorLight />;
        case 'blog-list':
          return <PiNewspaperLight />;
        case 'blog-post':
          return <PiArticleLight />;
        case 'raw-html':
          return <PiFileCodeLight />;
        case 'separator':
          return <PiMinusLight />;
        case 'nav-bar':
          return <PiNavigationArrowLight />;
        case 'footer':
          return <PiCubeLight />;
        default:
          return <PiRectangleLight />;
      }
    }
    return <PiQuestionLight />;
  };

  const getNodeLabel = (node: LayoutNode, isRoot: boolean = false) => {
    if (node.type === 'container') {
      if (isRoot) return text('Page layout');
      const direction = node.flex?.flexDirection || 'column';
      const baseLabel = direction.startsWith('row')
        ? text('Row')
        : text('Column');
      const position = findNodePosition(root, node.id);
      if (position?.parentId) {
        const parent = findNodeById(root, position.parentId);
        if (parent?.type === 'block' && parent.plugin === 'slider') {
          return baseLabel;
        }
      }
      return baseLabel;
    }
    if (node.type === 'block' && node.plugin) {
      const plugin = getPluginInfo(node.plugin);
      const baseLabel = getPluginLabel(
        node.plugin,
        plugin?.name || node.plugin,
        language
      );
      const position = findNodePosition(root, node.id);
      if (position?.parentId) {
        const parent = findNodeById(root, position.parentId);
        if (parent?.type === 'block' && parent.plugin === 'slider') {
          return baseLabel;
        }
      }
      return baseLabel;
    }
    return text('Unknown');
  };

  const countChildren = (node: LayoutNode): number => {
    return node.type === 'container'
      ? node.children.length
      : (node.children?.length ?? 0);
  };

  const pageLayers: {
    id: PageLayerPart;
    label: string;
    type: string;
    icon: ReactNode;
  }[] = [
    {
      id: 'page',
      label: text('Page settings'),
      type: text('settings'),
      icon: <PiGearSixLight />,
    },
    {
      id: 'navigation',
      label: text('Navigation'),
      type: text('site layer'),
      icon: <PiNavigationArrowLight />,
    },
    {
      id: 'footer',
      label: text('Footer'),
      type: text('site layer'),
      icon: <PiCubeLight />,
    },
  ];
  const visibleRootChildren =
    root.type === 'container' ? root.children : (root.children ?? []);

  // Sortable layer node component
  const SortableLayerNode = ({
    node,
    depth,
    isRoot = false,
    isExpanded,
    hasChildren,
    isSelected,
    isHovered,
    childCount,
  }: {
    node: LayoutNode;
    depth: number;
    isRoot?: boolean;
    isExpanded: boolean;
    hasChildren: boolean;
    isSelected: boolean;
    isHovered: boolean;
    childCount: number;
  }) => {
    const {
      attributes,
      listeners,
      setNodeRef,
      transform,
      transition,
      isDragging,
    } = useSortable({
      id: node.id,
      data: {
        type: 'layer-node',
        node,
      },
    });

    const style = {
      transform: transform
        ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
        : undefined,
      transition,
      opacity: isDragging ? 0.5 : 1,
    };

    return (
      <div ref={setNodeRef} style={style}>
        <div
          className={`layers-node-row ${isSelected ? 'layers-node-row--selected' : ''} ${isHovered ? 'layers-node-row--hovered' : ''} ${isDragging ? 'layers-node-row--dragging' : ''}`}
          style={{ paddingLeft: `${depth * 16 + 8}px` }}
          onClick={() => onNodeSelect(node.id)}
          onMouseEnter={() => onNodeHover(node.id)}
          onMouseLeave={() => onNodeHover(null)}
          {...attributes}
          {...listeners}
        >
          {hasChildren ? (
            <button
              className={`layers-node-expand ${isExpanded ? 'layers-node-expand--expanded' : ''}`}
              onClick={(e) => toggleExpanded(node.id, e)}
              aria-label={isExpanded ? text('Collapse') : text('Expand')}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M9 18l6-6-6-6" />
              </svg>
            </button>
          ) : (
            <span className="layers-node-expand-placeholder" />
          )}

          <span className="layers-node-icon">{getNodeIcon(node)}</span>
          <span className="layers-node-label">
            {getNodeLabel(node, isRoot)}
          </span>

          {hasChildren && (
            <span className="layers-node-count">{childCount}</span>
          )}

          <span className="layers-node-type">
            {node.type === 'container'
              ? text('container')
              : getPluginLabel(
                  node.plugin ?? '',
                  getPluginInfo(node.plugin ?? '')?.name ?? node.plugin ?? '',
                  language
                )}
          </span>
        </div>

        {hasChildren && isExpanded && (
          <div className="layers-node-children">
            <SortableContext
              items={(node.children ?? []).map((child: LayoutNode) => child.id)}
              strategy={verticalListSortingStrategy}
            >
              {(node.children ?? []).map((child: LayoutNode) =>
                renderNode(child, depth + 1)
              )}
            </SortableContext>
          </div>
        )}
      </div>
    );
  };

  const renderNode = (
    node: LayoutNode,
    depth: number = 0,
    isRoot: boolean = false
  ) => {
    const isExpanded = expandedNodes.has(node.id);
    const isSelected = selectedNodeId === node.id;
    const isHovered = hoveredNodeId === node.id;
    const hasChildren =
      (node.type === 'container'
        ? node.children.length
        : (node.children?.length ?? 0)) > 0;
    const childCount = countChildren(node);

    return (
      <SortableLayerNode
        key={node.id}
        node={node}
        depth={depth}
        isRoot={isRoot}
        isExpanded={isExpanded}
        hasChildren={hasChildren}
        isSelected={isSelected}
        isHovered={isHovered}
        childCount={childCount}
      />
    );
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      <div
        className={`layers-panel ${isCollapsed ? 'layers-panel--collapsed' : ''} ${activeId ? 'layers-panel--dragging' : ''}`}
      >
        <div className="layers-panel-header">
          <button
            className="layers-panel-toggle"
            onClick={() => setIsCollapsed(!isCollapsed)}
            aria-label={
              isCollapsed
                ? text('Expand layers panel')
                : text('Collapse layers panel')
            }
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d={isCollapsed ? 'M9 18l6-6-6-6' : 'M15 18l-6-6 6-6'} />
            </svg>
          </button>
          <h3 className="layers-panel-title">
            <svg
              className="layers-panel-title-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <polygon points="12 2 2 7 12 12 22 7 12 2" />
              <polyline points="2 17 12 22 22 17" />
              <polyline points="2 12 12 17 22 12" />
            </svg>
            {text('Page elements')}
          </h3>
          <div className="layers-panel-actions">
            <button
              className="layers-panel-action"
              onClick={() => setExpandedNodes(new Set())}
              title={text('Collapse all')}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M4 14h16M4 10h16" />
              </svg>
            </button>
            <button
              className="layers-panel-action"
              onClick={() => {
                const allIds = new Set<string>();
                const collectIds = (node: LayoutNode) => {
                  allIds.add(node.id);
                  const children =
                    node.type === 'container' ? node.children : node.children;
                  children?.forEach(collectIds);
                };
                collectIds(root);
                setExpandedNodes(allIds);
              }}
              title={text('Expand all')}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
          </div>
        </div>

        {!isCollapsed && (
          <div className="layers-panel-content">
            <div className="layers-page-parts" aria-label={text('Page layers')}>
              <div className="layers-panel-section-heading">
                {text('Global')}
              </div>
              {pageLayers.map((layer) => (
                <button
                  key={layer.id}
                  type="button"
                  className={`layers-node-row layers-page-part ${selectedPagePart === layer.id ? 'layers-node-row--selected' : ''}`}
                  onClick={() => onPagePartSelect(layer.id)}
                  onMouseEnter={() => onNodeHover(null)}
                >
                  <span className="layers-node-expand-placeholder" />
                  <span className="layers-node-icon">{layer.icon}</span>
                  <span className="layers-node-label">{layer.label}</span>
                  <span className="layers-node-type">{layer.type}</span>
                </button>
              ))}
            </div>
            <div className="layers-panel-section-heading">
              {text('This page')}
            </div>
            <button
              type="button"
              className={`layers-node-row layers-page-part ${selectedNodeId === root.id ? 'layers-node-row--selected' : ''}`}
              aria-pressed={selectedNodeId === root.id}
              onClick={() => onNodeSelect(root.id)}
              onMouseEnter={() => onNodeHover(null)}
            >
              <span className="layers-node-expand-placeholder" />
              <span className="layers-node-icon">
                <PiRowsLight />
              </span>
              <span className="layers-node-label">{text('Page layout')}</span>
              <span className="layers-node-type">{text('layout')}</span>
            </button>
            <SortableContext
              items={getAllNodeIds(root)}
              strategy={verticalListSortingStrategy}
            >
              {visibleRootChildren.length > 0 ? (
                visibleRootChildren.map((child: LayoutNode) =>
                  renderNode(child, 1)
                )
              ) : (
                <div className="layers-panel-empty">
                  {text('No page content yet')}
                </div>
              )}
            </SortableContext>
          </div>
        )}
      </div>
    </DndContext>
  );
}
