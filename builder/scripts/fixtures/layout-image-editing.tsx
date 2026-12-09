import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import LayoutCanvas from '../../src/components/editor/LayoutCanvas';
import ThemeContext from '../../src/contexts/ThemeContext';
import imagePlugin from '../../../core/src/blocks/definitions/image-block.json';
import sliderPlugin from '../../../plugins/slider/plugin.json';

const fixture = (window as any).fixture;
function App() {
  const [root, setRoot] = useState(fixture.root);
  const [selected, select] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const update = (id: string, data: any) => {
    const replace = (node: any): any => node.id === id ? { ...node, data } :
      { ...node, ...(node.children ? { children: node.children.map(replace) } : {}) };
    (window as any).saves++;
    setRoot((previous: any) => replace(previous));
  };
  (window as any).currentRoot = root;
  (window as any).updateImage = (data: any) => update('image', data);
  (window as any).selected = selected;
  return <ThemeContext.Provider value={{ themeCss: '', themeColors: {}, themeRevision: 0, isLoading: false, error: null, refreshTheme: async () => {} }}>
    <DndContext sensors={sensors}><LayoutCanvas root={root} plugins={[imagePlugin, sliderPlugin] as any}
      selectedNodeId={selected} hoveredNodeId={null} dragOverContainerId={null}
      hideNavigation hideFooter onNodeSelect={select} onNodeHover={() => {}}
      onLayoutChange={setRoot} onBlockUpdate={update} /></DndContext>
  </ThemeContext.Provider>;
}
(window as any).saves = 0;
(window as any).getImageShadow = () => [...document.querySelectorAll('.block-content-shadow-host')]
  .map(host => host.shadowRoot).find(shadow => shadow?.querySelector('.image-block'));
createRoot(document.getElementById('app')!).render(<App />);
