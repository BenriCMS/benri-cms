import { describe, expect, it } from 'vitest';
import { syncNavigationToFooter } from './siteElementSync';

describe('syncNavigationToFooter', () => {
  it('copies navbar items into the Navigation footer column', () => {
    const footer = {
      link_columns: [
        { title: 'Company', links: [{ label: 'Team', url: '/team' }] },
        { title: 'Navigation', title_color: '#123456', links: [] },
      ],
    };
    const result = syncNavigationToFooter(
      {
        menu_items: [
          { label: 'Home', url: '/', target: '_self' },
          { label: 'Contact', url: '/contact', target: '_blank', icon: '<svg></svg>' },
        ],
      },
      footer
    );

    expect(result.link_columns[0]).toEqual(footer.link_columns[0]);
    expect(result.link_columns[1]).toEqual({
      title: 'Navigation',
      title_color: '#123456',
      links: [
        { label: 'Home', url: '/', target: '_self' },
        { label: 'Contact', url: '/contact', target: '_blank', icon: '<svg></svg>' },
      ],
    });
  });

  it('creates a Navigation column when the footer has no link columns', () => {
    expect(
      syncNavigationToFooter({ menu_items: [{ label: 'Home', url: '/' }] }, {})
    ).toEqual({
      link_columns: [
        { title: 'Navigation', links: [{ label: 'Home', url: '/', target: '_self' }] },
      ],
    });
  });
});
