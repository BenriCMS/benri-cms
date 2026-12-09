import type { LayoutNode } from '../../../api/client';
import { findLayoutNode, moveLayoutNode } from './layoutTree';

export interface SliderEditorSelection {
  root: LayoutNode;
  selectedNode: LayoutNode | null;
}

export function reorderSliderElement(
  root: LayoutNode,
  sliderId: string,
  draggedNodeId: string,
  targetIndex: number,
  selectedNodeId: string | null
): SliderEditorSelection {
  const nextRoot = moveLayoutNode(root, draggedNodeId, sliderId, targetIndex);
  return {
    root: nextRoot,
    selectedNode: selectedNodeId
      ? findLayoutNode(nextRoot, selectedNodeId)
      : null,
  };
}

export type SliderBreadcrumbAction =
  | { selectedNodeId: string; editorTarget: 'general' }
  | { selectedNodeId: string; editorTarget: 'slide' };

export function sliderBreadcrumbAction(
  sliderId: string,
  crumb: 'slider' | 'slide'
): SliderBreadcrumbAction {
  return {
    selectedNodeId: sliderId,
    editorTarget: crumb === 'slide' ? 'slide' : 'general',
  };
}
