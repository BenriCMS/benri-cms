import '../../src/index.css';
import '../../src/components/ui/ui.css';
import '../../src/components/ui/shadcn.css';
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { DndContext } from '@dnd-kit/core';
import LayoutCanvas from '../../src/components/editor/LayoutCanvas';
import Settings from '../../src/components/screens/Settings';
import NavigationAppearanceSettings, { type NavigationAppearance } from '../../src/components/editor/pageEditor/NavigationAppearanceSettings';
import { ThemeProvider } from '../../src/contexts/ThemeContext';
import { DemoModeContext } from '../../src/contexts/DemoModeContext';
import { AdminPreferencesProvider } from '../../src/contexts/AdminPreferencesContext';
import { themesApi, pagesApi } from '../../src/api/client';
import light from '../../../themes/default/theme.json';
import dark from '../../../themes/dark-theme/theme.json';
const fixtureWindow = window as any;
fixtureWindow.writes = [];
const css = (colors: Record<string, string>) => ':root {' + Object.entries(colors).map(([key,value]) => `--theme-${key.replace(/_/g,'-')}:${value};`).join('') + '} .probe {color:var(--theme-primary); background:var(--cms-dark-surface,var(--theme-surface)); font-family:var(--theme-font-body,serif)}';
const themes = [{...light,id:'default'}, {...dark,id:'dark-theme',colors:{...light.colors,...dark.colors}}];
themesApi.list = async () => ({ themes, active_theme_id:'default' }) as any;
themesApi.getActiveConfig = async () => ({...themes[0],theme_source_colors:light.colors,fonts:light.fonts,site_font:null}) as any;
themesApi.getActiveCss = async () => css(light.colors);
themesApi.getPagePluginCss = async () => css(light.colors);
themesApi.getCss = async id => css(themes.find(theme=>theme.id===id)!.colors);
themesApi.activate = async id => {fixtureWindow.writes.push('activate'); return {active_theme_id:id};};
themesApi.putThemeColors = async () => {fixtureWindow.writes.push('colors'); return {ok:true};};
themesApi.putThemeSiteFont = async () => {fixtureWindow.writes.push('font'); return {ok:true};};
pagesApi.renderBlock = async () => '<p class="probe">Appearance sample</p>';
const plugin = {id:'raw-html',name:'Sample',schema:{type:'object',properties:{}}};
function App() {
 const [appearance,setAppearance] = useState<NavigationAppearance>({enabled:true,default_mode:'light'});
 fixtureWindow.appearance = appearance;
 return <MemoryRouter><AdminPreferencesProvider><ThemeProvider><DemoModeContext.Provider value>
  <div style={{display:'grid',gridTemplateColumns:'400px 1fr',gap:30}}>
   <section id="appearance-controls"><Settings embedded /></section>
   <section><div id="navigation-controls"><NavigationAppearanceSettings value={appearance} onChange={setAppearance}/></div>
    <DndContext><LayoutCanvas root={{type:'container',id:'root',flex:{display:'flex',flexDirection:'column'},children:[{type:'block',id:'sample',plugin:'raw-html',data:{}}]} as any}
     plugins={[plugin] as any} selectedNodeId={null} hoveredNodeId={null} dragOverContainerId={null}
     siteNavigationData={{appearance}} hideNavigation hideFooter onNodeSelect={()=>{}} onNodeHover={()=>{}} onLayoutChange={()=>{}} />
    </DndContext>
   </section>
  </div>
 </DemoModeContext.Provider></ThemeProvider></AdminPreferencesProvider></MemoryRouter>;
}
createRoot(document.getElementById('app')!).render(<App/>);
