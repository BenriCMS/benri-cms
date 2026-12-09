import React from 'react';
import axios from 'axios';
import { createRoot } from 'react-dom/client';
import MediaLibrary from '../../src/components/screens/MediaLibrary';
import { AdminPreferencesProvider } from '../../src/contexts/AdminPreferencesContext';
import '../../src/components/ui/ui.css';
const testWindow = window as any;
testWindow.deletes = 0;
const image = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="#2563eb"/></svg>');
const items = ['used.svg', 'unused.svg', 'changed.svg', 'failure.svg'].map((filename, index) => ({filename, url: image + '#' + filename, content_type:'image/svg+xml',size:4000,usage:index===0?[{kind:'page',id:'home',title:'Home (/)'}]:[]}));
axios.defaults.adapter = async config => {
  if (config.method === 'delete') {
    testWindow.deletes++;
    if (config.url?.endsWith('/changed.svg')) {
      items.find(item=>item.filename==='changed.svg')!.usage=[{kind:'page',id:'new',title:'New page'}];
      throw {response:{status:409}};
    }
    if (config.url?.endsWith('/failure.svg')) throw {response:{status:500}};
    items.splice(items.findIndex(item=>config.url?.endsWith('/'+item.filename)),1);
    return {data:null,status:204,statusText:'',headers:{},config};
  }
  return {data:{items:structuredClone(items)},status:200,statusText:'',headers:{},config};
};
createRoot(document.getElementById('app')!).render(
  <AdminPreferencesProvider><MediaLibrary /></AdminPreferencesProvider>
);
