import '../../src/index.css';
import '../../src/components/ui/ui.css';
import '../../src/components/ui/shadcn.css';
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DndContext } from '@dnd-kit/core';
import LayoutCanvas from '../../src/components/editor/LayoutCanvas';
import DynamicForm from '../../src/components/form/DynamicForm';
import { ColorAppearanceContext, type ColorAppearanceMode } from '../../src/contexts/ColorAppearanceContext';
import { AdminPreferencesProvider, useAdminPreferences } from '../../src/contexts/AdminPreferencesContext';
import { themesApi, pagesApi } from '../../src/api/client';
import { ThemeProvider } from '../../src/contexts/ThemeContext';
import light from '../../../themes/default/theme.json';
// Isolated UI fixture: mock transport emulates the Core color expression contract.
// Core output is covered separately by Rust tests; no HTTP/storage acceptance claimed.
const css = ':root{--theme-surface:#FFFFFF;--theme-text:#111111;}';
themesApi.list = async () => ({ themes: [{...light,id:'default'}], active_theme_id:'default' }) as any;
themesApi.getActiveConfig = async () => ({...light,theme_source_colors:light.colors}) as any;
themesApi.getActiveCss = async () => css;
themesApi.getPagePluginCss = async () => css;
pagesApi.renderBlock = async (block: any) => {
 const data=block.data, dark=data._dark_colors?.background_color;
 const color=dark && dark!=='light' ? `light-dark(${data.background_color},${dark==='theme'?'var(--theme-surface)':dark})` : data.background_color;
 return `<p class="probe" style="background-color:${color}">Appearance sample</p>`;
};
const schema={type:'object',properties:{background_color:{type:'string',title:'Background color'}}};
const plugin={id:'raw-html',name:'Sample',schema};
function App() {
 const [enabled,setEnabled]=useState(false);
 const [mode,setMode]=useState<ColorAppearanceMode>('light');
 const [data,setData]=useState<any>({background_color:'#FFFFFF'});
 const {updatePreferences}=useAdminPreferences();
 Object.assign(window,{fixtureData:data});
 return <ColorAppearanceContext.Provider value={{enabled,mode,previewMode:mode,setMode}}>
  <button id="switch-menu" onClick={()=>setEnabled(!enabled)}>Appearance switch</button>
  <button id="polish" onClick={()=>updatePreferences({language:'pl'})}>Polski</button>
  <div style={{display:'grid',gridTemplateColumns:'minmax(0,320px) minmax(0,1fr)',gap:16}}>
   <section id="controls"><DynamicForm schema={schema} data={data} onChange={setData}/></section>
   <DndContext><LayoutCanvas root={{type:'container',id:'root',flex:{display:'flex',flexDirection:'column',_dark_colors:{backgroundColor:'theme'}},children:[{type:'block',id:'sample',plugin:'raw-html',data}]} as any}
    plugins={[plugin] as any} selectedNodeId={null} hoveredNodeId={null} dragOverContainerId={null}
    siteNavigationData={{appearance:{enabled,default_mode:'light'}}} hideNavigation hideFooter
    onNodeSelect={()=>{}} onNodeHover={()=>{}} onLayoutChange={()=>{}} />
   </DndContext>
  </div>
 </ColorAppearanceContext.Provider>;
}
createRoot(document.getElementById('app')!).render(<AdminPreferencesProvider><ThemeProvider><App/></ThemeProvider></AdminPreferencesProvider>);
