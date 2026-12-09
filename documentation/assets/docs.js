'use strict';

const labels = document.documentElement.lang.startsWith('pl')
  ? { table: 'Tabela z przewijaniem', copy: 'Kopiuj', copyLabel: 'Kopiuj przykład kodu', copied: 'Skopiowano', selected: 'Zaznaczono', selectedLabel: 'Kod zaznaczony. Użyj klawiatury, aby go skopiować.', results: 'Wyniki', empty: 'Brak pasujących poradników. Spróbuj innego słowa.', unavailable: 'Wyszukiwanie jest niedostępne. Użyj menu poradników.' }
  : { table: 'Scrollable table', copy: 'Copy', copyLabel: 'Copy code example', copied: 'Copied', selected: 'Selected', selectedLabel: 'Code selected. Use your keyboard to copy.', results: 'Results', empty: 'No matching guides. Try another word.', unavailable: 'Search is unavailable. Use the guide navigation.' };

const menu = document.querySelector('.mobile-navigation');
const mobileLayout = window.matchMedia('(max-width: 900px)');
if (mobileLayout.matches) menu.open = false;
mobileLayout.addEventListener('change', event => { menu.open = !event.matches; });

for (const table of document.querySelectorAll('.prose table')) {
  const wrapper = document.createElement('div');
  wrapper.className = 'table-scroll';
  wrapper.tabIndex = 0;
  wrapper.setAttribute('role', 'region');
  wrapper.setAttribute('aria-label', labels.table);
  table.before(wrapper);
  wrapper.append(table);
}

for (const block of document.querySelectorAll('.highlight')) {
  const code = block.querySelector('pre');
  if (!code) continue;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'copy-code';
  button.textContent = labels.copy;
  button.setAttribute('aria-label', labels.copyLabel);
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
      button.textContent = labels.copied;
    } catch {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(code);
      selection.removeAllRanges();
      selection.addRange(range);
      button.textContent = labels.selected;
      button.setAttribute('aria-label', labels.selectedLabel);
    }
    window.setTimeout(() => {
      button.textContent = labels.copy;
      button.setAttribute('aria-label', labels.copyLabel);
    }, 2000);
  });
  block.append(button);
}

const input = document.getElementById('docs-search');
const results = document.getElementById('search-results');
const status = document.getElementById('search-status');
let indexPromise;
let revision = 0;
input.addEventListener('input', async () => {
  const currentRevision = ++revision;
  const query = input.value.trim().toLocaleLowerCase();
  results.replaceChildren();
  results.hidden = query.length < 2;
  status.textContent = '';
  if (query.length < 2) return;
  try {
    indexPromise ??= fetch(document.body.dataset.searchIndex).then(response => {
      if (!response.ok) throw new Error('Search index unavailable');
      return response.json();
    });
    const index = await indexPromise;
    if (revision !== currentRevision) return;
    const terms = query.split(/\s+/);
    const matches = index.filter(page => terms.every(term => `${page.title} ${page.text}`.toLocaleLowerCase().includes(term)))
      .sort((a, b) => Number(b.title.toLocaleLowerCase().includes(query)) - Number(a.title.toLocaleLowerCase().includes(query))).slice(0, 10);
    for (const page of matches) {
      const item = document.createElement('li');
      const link = document.createElement('a');
      const destination = new URL(page.url, location.href);
      if (destination.origin !== location.origin) continue;
      link.href = destination.href;
      link.textContent = page.title;
      const group = document.createElement('small');
      group.textContent = page.group;
      link.append(group);
      item.append(link);
      results.append(item);
    }
    status.textContent = `${labels.results}: ${results.children.length}`;
    if (!results.children.length) {
      const item = document.createElement('li');
      item.textContent = labels.empty;
      results.append(item);
    }
  } catch {
    if (revision !== currentRevision) return;
    indexPromise = undefined;
    const item = document.createElement('li');
    item.textContent = labels.unavailable;
    results.append(item);
    status.textContent = item.textContent;
  }
});
