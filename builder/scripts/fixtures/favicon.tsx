import React from 'react';
import axios from 'axios';
import { createRoot } from 'react-dom/client';
import { createFavicon } from '../../src/components/screens/favicon';
import WebsiteIdentitySettings from '../../src/components/screens/WebsiteIdentitySettings';
import { AdminPreferencesProvider } from '../../src/contexts/AdminPreferencesContext';
import '../../src/components/ui/ui.css';
const test = window as any;
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="red"/></svg>';
const source = 'data:image/svg+xml;base64,' + btoa(svg);
test.identity = { title: 'Fixture website', favicon_url: source };
test.createFavicon = createFavicon;
test.uploads = 0;
test.updates = 0;
axios.defaults.adapter = async config => {
  let data: unknown;
  if (config.url?.endsWith('/media/upload')) {
    test.uploads++;
    if (test.failUpload) throw new Error('Upload failed');
    const file = (config.data as FormData).get('file') as File;
    test.generated = { name: file.name, type: file.type, bytes: [...new Uint8Array(await file.arrayBuffer())] };
    data = { url: '/uploads/generated-' + test.uploads + '.ico' };
  } else if (config.url?.endsWith('/site/identity')) {
    if (config.method === 'put') {
      test.updates++;
      test.identity = JSON.parse(config.data);
    }
    data = { ...test.identity };
  } else {
    data = { items: [
      { url: source, filename: 'wide.svg', content_type: 'image/svg+xml', size: 100 },
      { url: 'data:image/png;base64,YnJva2Vu', filename: 'broken.png', content_type: 'image/png', size: 6 },
    ] };
  }
  return { data, status: 200, statusText: '', headers: {}, config };
};
const root = createRoot(document.getElementById('app')!);
let revision = 0;
test.reloadSettings = () => root.render(<AdminPreferencesProvider><WebsiteIdentitySettings key={++revision} /></AdminPreferencesProvider>);
test.reloadSettings();
