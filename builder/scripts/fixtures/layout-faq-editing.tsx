import '../../src/index.css';
import '../../src/components/ui/ui.css';
import '../../src/components/ui/shadcn.css';
import FaqSettingsEditor from '../../src/components/editor/pageEditor/editors/FaqSettingsEditor';
import axios from 'axios';
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import LayoutCanvas from '../../src/components/editor/LayoutCanvas';
import ThemeContext from '../../src/contexts/ThemeContext';
import faqPlugin from '../../../plugins/faq/plugin.json';

const fixture = (window as any).fixture;
axios.defaults.adapter = async config => {
  let data = '';
  if (config.url?.includes('plugin-css')) data = fixture.css;
  if (config.url?.includes('render-block')) {
    const request = JSON.parse(config.data);
    const template = document.createElement('template');
    template.innerHTML = fixture.html;
    request.block.data.items.forEach((item: any, index: number) => {
      const element = template.content.querySelector(`[data-faq-item-index="${index}"]`)!;
      element.querySelector('[data-faq-edit="question"]')!.textContent = item.question;
      element.querySelector('[data-faq-edit="answer"]')!.innerHTML = item.answer;
    });
    data = template.innerHTML;
  }
  await new Promise(resolve => setTimeout(resolve, 40));
  return { data, status:200, statusText:'OK', headers:{}, config };
};
function App() {
  const [root, setRoot] = useState(fixture.root);
  const [editingEnabled, setEditingEnabled] = useState(true);
  const [selected, select] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const update = (id: string, data: any) => {
    const replace = (node: any): any => node.id === id ? { ...node, data } :
      { ...node, ...(node.children ? { children: node.children.map(replace) } : {}) };
    (window as any).saves++;
    setRoot((previous: any) => replace(previous));
  };
  (window as any).currentRoot = root;
  (window as any).setEditingEnabled = setEditingEnabled;
  (window as any).selected = selected;
  return <ThemeContext.Provider value={{ themeCss: '', themeColors: {}, themeRevision: 0, isLoading: false, error: null, refreshTheme: async () => {} }}>
    <DndContext sensors={sensors}><LayoutCanvas root={root} plugins={[faqPlugin] as any}
      selectedNodeId={selected} hoveredNodeId={null} dragOverContainerId={null}
      hideNavigation hideFooter isEditingEnabled={editingEnabled} onNodeSelect={select} onNodeHover={() => {}}
      onLayoutChange={setRoot} onBlockUpdate={update} /></DndContext>
      {selected && <aside style={{width:360}}><FaqSettingsEditor plugin={faqPlugin as any}
        data={root.children[0].data} onChange={data => update('faq',data)} /></aside>}
  </ThemeContext.Provider>;
}
(window as any).saves = 0;
(window as any).getFaqShadow = () => [...document.querySelectorAll('.block-content-shadow-host')]
  .map(host => host.shadowRoot).find(shadow => shadow?.querySelector('[data-faq]'));
createRoot(document.getElementById('app')!).render(<App />);
