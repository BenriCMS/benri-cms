export type SiteFontId =
  | 'inter'
  | 'montserrat'
  | 'playfair_display'
  | 'figtree'
  | 'instrument_serif'
  | 'bricolage_grotesque'
  | 'newsreader'
  | 'geist_mono'
  | 'zalando_sans'
  | 'geom'
  | 'marcellus'
  | 'unbounded'
  | 'ibm_plex_sans'
  | 'biorhyme'
  | 'neuton'
  | 'libre_franklin';

export interface FontChoice {
  id: SiteFontId;
  value: string;
  label: string;
  stack: string;
}

export const SITE_FONT_CHOICES: FontChoice[] = [
  {
    id: 'inter',
    value: 'inter',
    label: 'Inter',
    stack: "'Inter', system-ui, sans-serif",
  },
  {
    id: 'figtree',
    value: 'figtree',
    label: 'Figtree',
    stack: "'Figtree', system-ui, sans-serif",
  },
  {
    id: 'instrument_serif',
    value: 'instrument-serif',
    label: 'Instrument Serif',
    stack: "'Instrument Serif', Georgia, serif",
  },
  {
    id: 'bricolage_grotesque',
    value: 'bricolage-grotesque',
    label: 'Bricolage Grotesque',
    stack: "'Bricolage Grotesque', system-ui, sans-serif",
  },
  {
    id: 'newsreader',
    value: 'newsreader',
    label: 'Newsreader',
    stack: "'Newsreader', Georgia, serif",
  },
  {
    id: 'geist_mono',
    value: 'geist-mono',
    label: 'Geist Mono',
    stack: "'Geist Mono', ui-monospace, monospace",
  },
  {
    id: 'zalando_sans',
    value: 'zalando-sans',
    label: 'Zalando Sans',
    stack: "'Zalando Sans', system-ui, sans-serif",
  },
  {
    id: 'geom',
    value: 'geom',
    label: 'Geom',
    stack: "'Geom', system-ui, sans-serif",
  },
  {
    id: 'marcellus',
    value: 'marcellus',
    label: 'Marcellus',
    stack: "'Marcellus', Georgia, serif",
  },
  {
    id: 'unbounded',
    value: 'unbounded',
    label: 'Unbounded',
    stack: "'Unbounded', system-ui, sans-serif",
  },
  {
    id: 'montserrat',
    value: 'montserrat',
    label: 'Montserrat',
    stack: "'Montserrat', system-ui, sans-serif",
  },
  {
    id: 'ibm_plex_sans',
    value: 'ibm-plex-sans',
    label: 'IBM Plex Sans',
    stack: "'IBM Plex Sans', system-ui, sans-serif",
  },
  {
    id: 'biorhyme',
    value: 'biorhyme',
    label: 'BioRhyme',
    stack: "'BioRhyme', Georgia, serif",
  },
  {
    id: 'neuton',
    value: 'neuton',
    label: 'Neuton',
    stack: "'Neuton', Georgia, serif",
  },
  {
    id: 'libre_franklin',
    value: 'libre-franklin',
    label: 'Libre Franklin',
    stack: "'Libre Franklin', system-ui, sans-serif",
  },
  {
    id: 'playfair_display',
    value: 'playfair-display',
    label: 'Playfair Display',
    stack: "'Playfair Display', Georgia, serif",
  },
];

export const RICH_TEXT_FONT_CHOICES = [
  { value: 'arial', label: 'Arial', stack: 'Arial, Helvetica, sans-serif' },
  {
    value: 'arial-black',
    label: 'Arial Black',
    stack: '"Arial Black", Gadget, sans-serif',
  },
  {
    value: 'comic-sans',
    label: 'Comic Sans MS',
    stack: '"Comic Sans MS", cursive',
  },
  {
    value: 'courier',
    label: 'Courier New',
    stack: '"Courier New", Courier, monospace',
  },
  { value: 'georgia', label: 'Georgia', stack: 'Georgia, serif' },
  {
    value: 'helvetica',
    label: 'Helvetica',
    stack: 'Helvetica, Arial, sans-serif',
  },
  { value: 'impact', label: 'Impact', stack: 'Impact, Charcoal, sans-serif' },
  {
    value: 'lucida-console',
    label: 'Lucida Console',
    stack: '"Lucida Console", Monaco, monospace',
  },
  { value: 'tahoma', label: 'Tahoma', stack: 'Tahoma, Geneva, sans-serif' },
  {
    value: 'times',
    label: 'Times New Roman',
    stack: '"Times New Roman", Times, serif',
  },
  {
    value: 'trebuchet',
    label: 'Trebuchet MS',
    stack: '"Trebuchet MS", Helvetica, sans-serif',
  },
  { value: 'verdana', label: 'Verdana', stack: 'Verdana, Geneva, sans-serif' },
  { value: 'roboto', label: 'Roboto', stack: "'Roboto', sans-serif" },
  { value: 'open-sans', label: 'Open Sans', stack: "'Open Sans', sans-serif" },
  { value: 'lato', label: 'Lato', stack: "'Lato', sans-serif" },
  {
    value: 'source-code',
    label: 'Source Code Pro',
    stack: "'Source Code Pro', monospace",
  },
  { value: 'fira-code', label: 'Fira Code', stack: "'Fira Code', monospace" },
  ...SITE_FONT_CHOICES,
];

export const GOOGLE_FONTS_URL =
  'https://fonts.googleapis.com/css2?family=BioRhyme:wght@400;600;700&family=Bricolage+Grotesque:wght@400;600;700&family=Figtree:wght@400;600;700&family=Fira+Code:wght@400;600;700&family=Geist+Mono:wght@400;600;700&family=Geom:wght@400;600;700&family=IBM+Plex+Sans:wght@400;600;700&family=Instrument+Serif&family=Inter:wght@400;600;700&family=Lato:wght@400;700&family=Libre+Franklin:wght@400;600;700&family=Marcellus&family=Montserrat:wght@400;600;700&family=Neuton:wght@400;700&family=Newsreader:wght@400;600;700&family=Open+Sans:wght@400;600;700&family=Playfair+Display:wght@400;600;700&family=Roboto:wght@400;600;700&family=Source+Code+Pro:wght@400;600;700&family=Unbounded:wght@400;600;700&family=Zalando+Sans:wght@400;600;700&display=swap';

export function installFontCatalogLink(id = 'cms-font-catalog') {
  if (typeof document === 'undefined' || document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = GOOGLE_FONTS_URL;
  document.head.appendChild(link);
}
