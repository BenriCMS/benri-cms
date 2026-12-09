import axios from 'axios';
import type { PageLayout, SiteElements } from '../../../api/client';

export async function renderDemoPreview(input: {
  page_id: string;
  path: string;
  layout: PageLayout;
  site_elements: SiteElements;
}): Promise<string> {
  const response = await axios.post<string>('/api/trial/preview', input, {
    responseType: 'text',
  });
  return response.data;
}
