import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('../..', import.meta.url));
const verification = join(root, '.local/verification');
mkdirSync(verification, { recursive: true });
const temporary = mkdtempSync(join(verification, 'text-background-'));
function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return result.stdout;
}

// Exercise the current native renderer, rather than a hand-written HTML copy.
const renderer = join(temporary, 'renderer');
mkdirSync(join(renderer, 'src'), { recursive: true });
writeFileSync(join(renderer, 'Cargo.toml'), `[package]\nname="text-background-fixture"\nversion="0.0.0"\nedition="2024"\n[dependencies]\nserde={version="1",features=["derive"]}\nserde_json="1"\ncms-plugin-utils={path=${JSON.stringify(join(root, 'crates/render-utils'))}}\n`);
writeFileSync(join(renderer, 'src/main.rs'), `#[path=${JSON.stringify(join(root, 'core/src/blocks/text_block.rs'))}]\nmod text_block;\nfn main(){let data=serde_json::from_str(&std::env::args().nth(1).unwrap()).unwrap();print!("{}",text_block::render(data));}\n`);
run('cargo', ['build', '--quiet', '--offline', '--manifest-path', join(renderer, 'Cargo.toml')]);
const blockHtml = run(join(renderer, 'target/debug/text-background-fixture'), [JSON.stringify({
  content: '<p>Native text <strong>remains opaque</strong></p>', background_color: '#11223380', align: 'center',
})]);

const initial = '<p><strong>Keep</strong> <a href="https://example.test/about">link</a></p>';
const entry = join(temporary, 'fixture.tsx');
writeFileSync(entry, `
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import Quill from 'quill';
import RichTextEditor from ${JSON.stringify(join(root, 'builder/src/components/form/RichTextEditor'))};
import ColorPicker from ${JSON.stringify(join(root, 'builder/src/components/ui/ColorPicker'))};
import { AdminPreferencesProvider } from ${JSON.stringify(join(root, 'builder/src/contexts/AdminPreferencesContext'))};
import ThemeContext from ${JSON.stringify(join(root, 'builder/src/contexts/ThemeContext'))};
import { parseSolidColor } from ${JSON.stringify(join(root, 'builder/src/utils/solidColor'))};
function App() {
  const [html, setHtml] = useState(${JSON.stringify(initial)});
  const [editorKey, setEditorKey] = useState(0);
  const [background, setBackground] = useState('#225588');
  window.fixtureSavedHtml = html;
  return <AdminPreferencesProvider><ThemeContext.Provider value={{themeCss:'',themeColors:{primary:'#123456'},themeRevision:0,isLoading:false,error:null,refreshTheme:async()=>{}}}>
    <div id="rich-editor"><RichTextEditor key={editorKey} value={html} onChange={setHtml}/></div>
    <button id="reload-editor" onClick={()=>setEditorKey(value=>value+1)}>Reopen saved text</button>
    <div id="section-picker"><ColorPicker label="Section background" value={background} onChange={setBackground} showAlpha/></div>
    <section id="section-preview" style={{backgroundColor:background}}><p>Section text remains opaque</p></section>
  </ThemeContext.Provider></AdminPreferencesProvider>;
}
createRoot(document.querySelector('#root')!).render(<App/>);
const delay = () => new Promise(resolve => setTimeout(resolve, 50));
const click = async (selector: string) => {const element=document.querySelector<HTMLElement>(selector);if(!element)throw new Error('Missing '+selector);element.click();await delay();};
const input = async (label: string, value: string) => {
  const element=document.querySelector<HTMLInputElement>('[aria-label="'+label+'"]');if(!element)throw new Error('Missing '+label);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(element,value);
  element.dispatchEvent(new Event('input',{bubbles:true}));await delay();
};
const editor = () => Quill.find(document.querySelector('#rich-editor .ql-container')!) as Quill;
(async()=>{
  const results: Record<string,boolean>={};
  await delay();await delay();
  let quill=editor();
  quill.focus();quill.setSelection(0,4,'api');await delay();
  const highlightPreview=document.querySelector<HTMLElement>('.rich-text-highlight-picker .color-picker-preview')!;
  const swatch=highlightPreview.querySelector<HTMLElement>('.color-picker-preview-swatch')!;
  const colorLabel=highlightPreview.querySelector<HTMLElement>('.color-picker-value')!;
  const swatchBounds=swatch.getBoundingClientRect();const labelBounds=colorLabel.getBoundingClientRect();
  results.highlightPreviewIsHorizontal=getComputedStyle(highlightPreview).display==='flex'&&Math.abs(swatchBounds.top+swatchBounds.height/2-labelBounds.top-labelBounds.height/2)<2;
  await click('.rich-text-highlight-picker .color-picker-preview');
  if(document.querySelector('.color-picker-palette-custom'))await click('.color-picker-palette-custom');
  await input('Hex color','FFDD00');
  await input('Opacity percentage','40');
  const selectedColor=parseSolidColor(String(quill.getFormat(0,4).background||''));
  results.highlightRetainsSelection=selectedColor?.hex==='#FFDD00'&&Math.abs(selectedColor.alpha-0.4)<0.003;
  results.highlightPreservesTextAndMarkup=quill.getText()==='Keep link\\n'&&window.fixtureSavedHtml.includes('<strong')&&window.fixtureSavedHtml.includes('href="https://example.test/about"');
  const selected=quill.root.querySelector<HTMLElement>('[style*="background-color"]')!;
  results.highlightLeavesTextOpaque=getComputedStyle(selected).opacity==='1';
  await click('#reload-editor');await delay();
  quill=editor();
  const reloadedColor=parseSolidColor(String(quill.getFormat(0,4).background||''));
  results.highlightSurvivesReopen=reloadedColor?.hex==='#FFDD00'&&Math.abs(reloadedColor.alpha-0.4)<0.003&&quill.getText()==='Keep link\\n';
  quill.setSelection(0,4,'api');
  quill.deleteText(0,4,'user');quill.insertText(0,'X','user');quill.setSelection(1,0,'silent');await delay();
  await click('.rich-text-highlight-picker .color-picker-preview');
  if(document.querySelector('.color-picker-palette-custom'))await click('.color-picker-palette-custom');
  await input('Hex color','00CCFF');
  results.highlightUsesSilentCursor=quill.getText()==='X link\\n'&&quill.getContents().ops.every(op=>parseSolidColor(String(op.attributes?.background||''))?.hex!=='#00CCFF');
  await click('#section-picker .color-picker-preview');
  if(document.querySelector('.color-picker-palette-custom'))await click('.color-picker-palette-custom');
  await input('Opacity percentage','25');
  const section=document.querySelector('#section-preview')!;
  const sectionColor=parseSolidColor(getComputedStyle(section).backgroundColor);
  results.sectionBackgroundIsTranslucent=sectionColor?.hex==='#225588'&&Math.abs(sectionColor.alpha-0.25)<0.003;
  results.sectionTextStaysOpaque=getComputedStyle(section).opacity==='1'&&getComputedStyle(section.querySelector('p')!).opacity==='1';
  const block=document.querySelector('#native-block .text-block')!;
  const blockColor=parseSolidColor(getComputedStyle(block).backgroundColor);
  results.nativeBlockBackgroundIsTranslucent=blockColor?.hex==='#112233'&&Math.abs(blockColor.alpha-0.5)<0.003;
  results.nativeBlockTextStaysOpaque=getComputedStyle(block).opacity==='1'&&getComputedStyle(block.querySelector('.text-block-content')!).opacity==='1'&&block.textContent!.includes('remains opaque');
  document.querySelector('#results')!.textContent=JSON.stringify(results);
})().catch(error=>{document.querySelector('#results')!.textContent=JSON.stringify({error:String(error)});});
`);
await build({
  configFile: false, root: temporary, logLevel: 'error', esbuild: { jsx: 'automatic' },
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  resolve: { alias: {
    'react-dom/server': join(root, 'builder/node_modules/react-dom/server.browser.js'),
    'react-dom': join(root, 'builder/node_modules/react-dom'), react: join(root, 'builder/node_modules/react'), quill: join(root, 'builder/node_modules/quill'),
  } },
  build: {
    outDir: join(temporary, 'dist'),
    lib: { entry, name: 'TextBackgroundFixture', formats: ['iife'] },
    rollupOptions: { output: { entryFileNames: 'fixture.js', assetFileNames: 'fixture.[ext]' } },
  },
});
const javascript = readFileSync(join(temporary, 'dist/fixture.js'), 'utf8');
const css = readFileSync(join(temporary, 'dist/fixture.css'), 'utf8');
const textCss = readFileSync(join(root, 'themes/default/plugin_styles/text-block.css'), 'utf8');
const fixture = join(temporary, 'browser.html');
writeFileSync(fixture, `<!doctype html><meta charset="utf-8"><style>${css}\n${textCss}*,*::before,*::after{transition:none!important;animation:none!important}</style><body><div id="root"></div><div id="native-block">${blockHtml}</div><pre id="results"></pre><script>${javascript.replaceAll('</script', '<\\/script')}</script></body>`);
const output = run('/usr/bin/google-chrome', [
  '--headless=new', '--no-sandbox', '--disable-gpu', `--user-data-dir=${join(temporary, 'chrome')}`,
  '--virtual-time-budget=3000', '--dump-dom', `file://${fixture}`,
]);
const match = output.match(/<pre id="results">([^<]+)<\/pre>/);
assert.ok(match, 'Text-background browser fixture did not finish');
const results = JSON.parse(match[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&'));
for (const [name, passed] of Object.entries(results)) assert.equal(passed, true, name);
console.log(`Text-background browser fixture passed (${Object.keys(results).length} assertions)`);
