import axios from 'axios';
import type { SiteFontId } from '../utils/fontCatalog';

const API_BASE = '/api';

export interface Page {
  /** Site palette version associated with this loaded draft. */
  palette_revision?: number;
  id: string;
  path: string;
  title?: string;
  layout?: PageLayout;
}

export interface PageLayout {
  title?: string;
  browser_title?: string;
  lang?: string;
  /** Compatibility only: preserve already saved page-local site elements. */
  localization?: { site_elements?: SiteElements; [key: string]: unknown };
  appearance?: { enabled: boolean; default_mode: 'system' | 'light' | 'dark' };
  seo?: PageSeoSettings;
  styles?: string[];
  hideNavigation?: boolean;
  hideFooter?: boolean;
  // Backward compatibility: jeśli root nie istnieje, użyj blocks
  blocks?: Block[];
  // Nowa struktura: drzewiasty layout
  root?: LayoutNode;
}

export interface PageSeoSettings {
  title?: string;
  description?: string;
  canonical_url?: string;
  social_title?: string;
  social_description?: string;
  social_image?: string;
  index?: boolean;
  follow?: boolean;
  include_in_sitemap?: boolean;
  sitemap_priority?: number;
  change_frequency?:
    | 'always'
    | 'hourly'
    | 'daily'
    | 'weekly'
    | 'monthly'
    | 'yearly'
    | 'never';
}

// Węzeł layoutu - może być kontenerem lub blokiem
export type LayoutNode = ContainerNode | BlockNode;

// Kontener - flex container z właściwościami
export interface ContainerNode {
  type: 'container';
  id: string;
  flex: FlexProperties;
  style?: Record<string, string>;
  children: LayoutNode[];
}

// Blocks can optionally contain nested layout nodes (for example Content Grid cells).
export interface BlockNode {
  type: 'block';
  id: string;
  plugin: string;
  data: Record<string, any>;
  style?: Record<string, string>;
  children?: LayoutNode[];
}

// Enumy dla flexbox
export type FlexDisplay = 'flex' | 'inline-flex';
export type FlexDirection = 'row' | 'row-reverse' | 'column' | 'column-reverse';
export type FlexWrap = 'nowrap' | 'wrap' | 'wrap-reverse';
export type JustifyContent =
  | 'flex-start'
  | 'flex-end'
  | 'center'
  | 'space-between'
  | 'space-around'
  | 'space-evenly'
  | 'stretch';
export type AlignItems =
  | 'flex-start'
  | 'flex-end'
  | 'center'
  | 'baseline'
  | 'stretch';
export type AlignContent =
  | 'flex-start'
  | 'flex-end'
  | 'center'
  | 'space-between'
  | 'space-around'
  | 'space-evenly'
  | 'stretch';
export type AlignSelf =
  | 'auto'
  | 'flex-start'
  | 'flex-end'
  | 'center'
  | 'baseline'
  | 'stretch';

// Pełne właściwości flexbox
export interface FlexProperties {
  /** Optional per-field dark appearance overrides; omitted on legacy content. */
  _dark_colors?: Record<string, string>;
  // Flex container properties
  display: FlexDisplay;
  flexDirection: FlexDirection;
  flexWrap: FlexWrap;
  justifyContent: JustifyContent;
  alignItems: AlignItems;
  alignContent?: AlignContent;
  gap?: string;
  rowGap?: string;
  columnGap?: string;

  // Flex item properties
  flex?: string;
  flexGrow?: number;
  flexShrink?: number;
  flexBasis?: string;
  alignSelf?: AlignSelf;
  order?: number;

  // Sizing
  width?: string;
  minWidth?: string;
  maxWidth?: string;
  height?: string;
  minHeight?: string;
  maxHeight?: string;

  // Spacing
  padding?: string;
  margin?: string;

  // Visual
  backgroundColor?: string;
  border?: string;
  borderRadius?: string;
}

// Tłumaczenia dla enumów
export const FLEX_DISPLAY_LABELS: Record<FlexDisplay, string> = {
  flex: 'Flex',
  'inline-flex': 'Inline Flex',
};

export const FLEX_DIRECTION_LABELS: Record<FlexDirection, string> = {
  row: 'Row (horizontal)',
  'row-reverse': 'Row Reverse',
  column: 'Column (vertical)',
  'column-reverse': 'Column Reverse',
};

export const FLEX_WRAP_LABELS: Record<FlexWrap, string> = {
  nowrap: "Don't allow wrapping",
  wrap: 'Allow wrapping',
  'wrap-reverse': 'Allow wrapping (reverse)',
};

export const JUSTIFY_CONTENT_LABELS: Record<JustifyContent, string> = {
  'flex-start': 'Start',
  'flex-end': 'End',
  center: 'Center',
  'space-between': 'Space Between',
  'space-around': 'Space Around',
  'space-evenly': 'Space Evenly',
  stretch: 'Stretch',
};

export const ALIGN_ITEMS_LABELS: Record<AlignItems, string> = {
  'flex-start': 'Start',
  'flex-end': 'End',
  center: 'Center',
  baseline: 'Baseline',
  stretch: 'Stretch',
};

export const ALIGN_CONTENT_LABELS: Record<AlignContent, string> = {
  'flex-start': 'Start',
  'flex-end': 'End',
  center: 'Center',
  'space-between': 'Space Between',
  'space-around': 'Space Around',
  'space-evenly': 'Space Evenly',
  stretch: 'Stretch',
};

export const ALIGN_SELF_LABELS: Record<AlignSelf, string> = {
  auto: 'Auto',
  'flex-start': 'Start',
  'flex-end': 'End',
  center: 'Center',
  baseline: 'Baseline',
  stretch: 'Stretch',
};

export interface Block {
  id: string;
  plugin: string;
  data: Record<string, any>;
}

export interface PluginCapabilities {
  ui: boolean;
  db: string[];
  http: boolean;
  fs: boolean;
  js: boolean;
}

export interface Plugin {
  id: string;
  runtime?: 'builtin' | 'wasm';
  name: string;
  version: string;
  metadata?: Record<string, any>;
  schema: any; // JSON Schema
  ui_config: any; // UI definition
  capabilities?: PluginCapabilities;
  optional?: boolean;
  installed?: boolean;
  enabled?: boolean;
  installed_version?: string | null;
  update_available?: boolean;
  status?: 'available' | 'installed' | 'enabled' | 'disabled' | 'error';
  error?: string | null;
}

export interface CookieConsentSettings {
  title: string;
  description: string;
  accept_label: string;
  reject_label: string;
  manage_label: string;
  save_label: string;
  close_label: string;
  reopen_label: string;
  preferences_title: string;
  preferences_intro: string;
  policy_label: string;
  policy_url: string;
  position: 'bottom' | 'top' | 'bottom-left' | 'bottom-right' | 'center';
  primary_color: string;
  background_color: string;
  text_color: string;
  muted_color: string;
  border_color: string;
  secondary_color: string;
  border_radius: number;
  consent_version: number;
  expiry_days: number;
  analytics_enabled: boolean;
  marketing_enabled: boolean;
  preferences_enabled: boolean;
  respect_gpc: boolean;
  respect_dnt: boolean;
  necessary_label: string;
  necessary_description: string;
  analytics_label: string;
  analytics_description: string;
  marketing_label: string;
  marketing_description: string;
  preferences_label: string;
  preferences_description: string;
  cookie_name: string;
  same_site: 'Lax' | 'Strict' | 'None';
  secure_policy: 'auto' | 'always' | 'never';
  cookie_domain: string;
  allow_close: boolean;
  inherit_theme: boolean;
  overlay_color: string;
  overlay_opacity: number;
  max_width: number;
  content_padding: number;
  font_size: number;
  title_size: number;
  shadow_strength: number;
  button_order: 'accept-first' | 'reject-first';
  full_width_mobile: boolean;
  z_index: number;
  custom_class: string;
  unclassified_script_policy: 'warn' | 'block';
  revision: number;
}

export interface ConsentIntegration {
  id: string;
  label: string;
  provider?: 'custom' | 'google_analytics';
  measurement_id?: string;
  category: 'necessary' | 'analytics' | 'marketing' | 'preferences';
  src?: string;
  placement?: 'head' | 'body_end';
  enabled: boolean;
  cleanup_global?: string;
}

export interface ConsentIntegrationsState {
  revision: number;
  items: ConsentIntegration[];
}

export interface ConsentDiagnostics {
  review_required: { id: string; name: string }[];
  message: string;
  policy?: 'warn' | 'block';
}

export interface SeoSettings {
  site_name: string;
  site_url: string;
  title_template: string;
  default_description: string;
  default_social_image: string;
  locale: string;
  twitter_card: 'summary' | 'summary_large_image';
  twitter_site: string;
  default_index: boolean;
  default_follow: boolean;
  robots_extra: string;
  sitemap_enabled: boolean;
  revision: number;
}

export interface SeoValidationResult {
  valid: boolean;
  errors: string[];
  normalized: SeoSettings;
}

export interface Collection {
  name: string;
  schema: any;
}

export interface CollectionItem {
  id: string;
  data: Record<string, any>;
}

export interface SiteElements {
  /** Site palette version associated with these loaded shared elements. */
  palette_revision?: number;
  navigation: Record<string, any>;
  footer: Record<string, any>;
}

export interface SiteIdentity {
  title: string;
  favicon_url: string;
}

export const siteIdentityApi = {
  get: async (): Promise<SiteIdentity> => {
    const response = await axios.get<SiteIdentity>(`${API_BASE}/site/identity`);
    return response.data;
  },
  update: async (identity: SiteIdentity): Promise<SiteIdentity> => {
    const response = await axios.put<SiteIdentity>(
      `${API_BASE}/site/identity`,
      identity
    );
    return response.data;
  },
};

// Pages API
export interface NotFoundPageSettings {
  page_id: string | null;
}

export const notFoundPageApi = {
  get: async (): Promise<NotFoundPageSettings> => {
    const res = await axios.get(`${API_BASE}/site/not-found-page`);
    return res.data;
  },
  update: async (page_id: string | null): Promise<NotFoundPageSettings> => {
    const res = await axios.put(`${API_BASE}/site/not-found-page`, { page_id });
    return res.data;
  },
};

export const pagesApi = {
  getOrder: async (): Promise<string[]> => {
    const res = await axios.get(`${API_BASE}/admin/page-order`);
    return res.data;
  },

  saveOrder: async (order: string[]): Promise<void> => {
    await axios.put(`${API_BASE}/admin/page-order`, order);
  },

  list: async (): Promise<Page[]> => {
    const res = await axios.get(`${API_BASE}/pages`);
    // API returns { items: [...], total, limit, offset } for paginated response
    if (res.data && Array.isArray(res.data.items)) {
      return res.data.items;
    }
    // Fallback for direct array response
    if (Array.isArray(res.data)) {
      return res.data;
    }
    return [];
  },

  get: async (id: string): Promise<Page> => {
    const res = await axios.get(`${API_BASE}/pages/${id}`);
    return res.data;
  },

  create: async (page: {
    id: string;
    path: string;
    layout: PageLayout;
  }): Promise<Page> => {
    const res = await axios.post(`${API_BASE}/pages`, page);
    return res.data;
  },

  update: async (
    id: string,
    layout: PageLayout,
    path?: string,
    paletteRevision?: number
  ): Promise<void> => {
    const payload: { layout: PageLayout; path?: string; palette_revision?: number } = { layout };
    if (path !== undefined) {
      payload.path = path;
    }
    if (paletteRevision !== undefined) payload.palette_revision = paletteRevision;
    await axios.put(`${API_BASE}/pages/${id}`, payload);
  },

  delete: async (id: string): Promise<void> => {
    await axios.delete(`${API_BASE}/pages/${id}`);
  },

  preview: async (id: string): Promise<string> => {
    const res = await axios.get(`${API_BASE}/preview/${id}`, {
      responseType: 'text',
    });
    return res.data;
  },

  seoPreview: async (
    id: string
  ): Promise<{ id: string; path: string; head_html: string }> => {
    const res = await axios.get(`${API_BASE}/pages/${id}/seo-preview`);
    return res.data;
  },

  renderBlock: async (block: Block, signal?: AbortSignal): Promise<string> => {
    const res = await axios.post(
      `${API_BASE}/render-block`,
      { block },
      {
        responseType: 'text',
        signal,
      }
    );
    return res.data;
  },
};

// Plugins API
export const pluginsApi = {
  list: async (): Promise<Plugin[]> => {
    const res = await axios.get(`${API_BASE}/plugins`);
    return res.data;
  },

  get: async (id: string): Promise<Plugin> => {
    const res = await axios.get(`${API_BASE}/plugins/${id}`);
    return res.data;
  },

  install: async (id: string): Promise<void> => {
    await axios.post(`${API_BASE}/plugins/${id}/install`);
  },

  uninstall: async (id: string): Promise<void> => {
    await axios.delete(`${API_BASE}/plugins/${id}/install`);
  },

  enable: async (id: string): Promise<void> => {
    await axios.post(`${API_BASE}/plugins/${id}/enable`);
  },

  disable: async (id: string): Promise<void> => {
    await axios.post(`${API_BASE}/plugins/${id}/disable`);
  },

  update: async (id: string): Promise<void> => {
    await axios.post(`${API_BASE}/plugins/${id}/update`);
  },
};

export const seoApi = {
  getSettings: async (): Promise<SeoSettings> => {
    const res = await axios.get(`${API_BASE}/plugins/seo/settings`);
    return res.data;
  },

  updateSettings: async (settings: SeoSettings): Promise<SeoSettings> => {
    const res = await axios.put(`${API_BASE}/plugins/seo/settings`, settings);
    return res.data;
  },

  resetSettings: async (revision: number): Promise<SeoSettings> => {
    const res = await axios.delete(`${API_BASE}/plugins/seo/settings`, {
      params: { revision },
    });
    return res.data;
  },

  validate: async (settings: SeoSettings): Promise<SeoValidationResult> => {
    const res = await axios.post(`${API_BASE}/plugins/seo/validate`, settings);
    return res.data;
  },
};

export const cookieConsentApi = {
  getSettings: async (): Promise<CookieConsentSettings> => {
    const res = await axios.get(`${API_BASE}/plugins/cookie-consent/settings`);
    return res.data;
  },

  updateSettings: async (
    settings: CookieConsentSettings
  ): Promise<CookieConsentSettings> => {
    const res = await axios.put(
      `${API_BASE}/plugins/cookie-consent/settings`,
      settings
    );
    return res.data;
  },

  resetSettings: async (revision: number): Promise<CookieConsentSettings> => {
    const res = await axios.delete(
      `${API_BASE}/plugins/cookie-consent/settings`,
      { params: { revision } }
    );
    return res.data;
  },

  getIntegrations: async (): Promise<ConsentIntegrationsState> => {
    const res = await axios.get(
      `${API_BASE}/plugins/cookie-consent/integrations`
    );
    return res.data;
  },

  updateIntegrations: async (
    integrations: ConsentIntegration[],
    revision: number
  ): Promise<ConsentIntegrationsState> => {
    const res = await axios.put(
      `${API_BASE}/plugins/cookie-consent/integrations`,
      { items: integrations, revision }
    );
    return res.data;
  },

  getDiagnostics: async (): Promise<ConsentDiagnostics> => {
    const res = await axios.get(
      `${API_BASE}/plugins/cookie-consent/diagnostics`
    );
    return res.data;
  },
};

export const siteElementsApi = {
  get: async (): Promise<SiteElements> => {
    const res = await axios.get(`${API_BASE}/site-elements`);
    return {
      navigation: res.data?.navigation || {},
      footer: res.data?.footer || {},
      ...(res.data?.palette_revision !== undefined ? { palette_revision: res.data.palette_revision } : {}),
    };
  },

  update: async (
    elements: Partial<SiteElements>,
    options?: { onlyIfMissing?: boolean; paletteRevision?: number }
  ): Promise<void> => {
    await axios.put(`${API_BASE}/site-elements`, {
      ...elements,
      ...(options?.onlyIfMissing ? { only_if_missing: true } : {}),
      ...(options?.paletteRevision !== undefined ? { palette_revision: options.paletteRevision } : {}),
    });
  },
};

export interface MediaUpload {
  url: string;
  filename: string;
  content_type: string;
  size: number;
}

export interface MediaUsage {
  kind: string;
  id: string;
  title: string;
  status?: string;
}

export interface MediaItem extends MediaUpload {
  modified?: number;
  usage?: MediaUsage[];
}

export const mediaApi = {
  delete: async (filename: string): Promise<void> => {
    await axios.delete(`${API_BASE}/media/${encodeURIComponent(filename)}`);
  },

  list: async (): Promise<MediaItem[]> => {
    const res = await axios.get(`${API_BASE}/media`);
    return res.data?.items || [];
  },

  upload: async (file: File): Promise<MediaUpload> => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await axios.post(`${API_BASE}/media/upload`, formData);
    return res.data;
  },
};

// Collections API
// Theme types
export interface ThemeColors {
  primary?: string;
  secondary?: string;
  accent?: string;
  background?: string;
  surface?: string;
  text?: string;
  text_muted?: string;
  border?: string;
  error?: string;
  success?: string;
  warning?: string;
}

export interface ThemeFonts {
  heading: string;
  body: string;
  mono?: string;
}

export interface ThemeSpacing {
  xs?: string;
  sm?: string;
  md?: string;
  lg?: string;
  xl?: string;
}

export interface PageTemplate {
  id: string;
  name: string;
  description?: string;
  icon?: string;
  layout?: PageLayout;
  site_elements?: Partial<SiteElements> | null;
}

export interface PageTemplateInfo {
  id: string;
  name: string;
  description?: string;
  icon?: string;
}

export interface Theme {
  id: string;
  name: string;
  version: string;
  description?: string;
  author?: string;
  colors: ThemeColors;
  fonts: ThemeFonts;
  spacing?: ThemeSpacing;
  plugin_styles: string[];
  global_styles: string[];
  templates?: PageTemplateInfo[];
  is_active?: boolean;
}

export interface ThemeListResponse {
  themes: Theme[];
  active_theme_id: string | null;
}

export interface ThemeConfig {
  id: string | null;
  name: string | null;
  colors: Partial<ThemeColors>;
  theme_source_colors?: Partial<ThemeColors>;
  overrides?: Partial<ThemeColors> | null;
  fonts: Partial<ThemeFonts>;
  spacing?: Partial<ThemeSpacing>;
  site_font?: SiteFontFamily | null;
  custom_font?: CustomFontConfig | null;
  date_display?: SiteDateDisplay;
}

export type SiteFontFamily = SiteFontId;

export type SiteDateFormat =
  | 'day-month-year'
  | 'month-day-year'
  | 'year-month-day';

export interface SiteDateDisplay {
  format: SiteDateFormat;
  show_time: boolean;
}

export interface CustomFontConfig {
  source: 'google' | 'upload';
  family: string;
  url?: string;
  format?: 'woff2' | 'woff' | 'truetype' | 'opentype';
}

// Themes API
export const themesApi = {
  list: async (): Promise<ThemeListResponse> => {
    const res = await axios.get(`${API_BASE}/themes`);
    return res.data;
  },

  get: async (id: string): Promise<Theme> => {
    const res = await axios.get(`${API_BASE}/themes/${id}`);
    return res.data;
  },

  activate: async (id: string): Promise<{ active_theme_id: string }> => {
    const res = await axios.post(`${API_BASE}/themes/${id}/activate`);
    return res.data;
  },

  getCss: async (id: string): Promise<string> => {
    const res = await axios.get(`${API_BASE}/themes/${id}/css`, {
      responseType: 'text',
    });
    return res.data;
  },

  getActiveCss: async (): Promise<string> => {
    const res = await axios.get(`${API_BASE}/theme/css`, {
      responseType: 'text',
      params: { revision: Date.now() },
      headers: { 'Cache-Control': 'no-cache' },
    });
    return res.data;
  },

  getPagePluginCss: async (): Promise<string> => {
    const res = await axios.get(`${API_BASE}/page/plugin-css`, {
      responseType: 'text',
      params: { revision: Date.now() },
      headers: { 'Cache-Control': 'no-cache' },
    });
    return res.data;
  },

  getActiveConfig: async (): Promise<ThemeConfig> => {
    const res = await axios.get(`${API_BASE}/theme/config`);
    return res.data;
  },

  putThemeColors: async (
    colors: Partial<ThemeColors>
  ): Promise<{ ok: boolean }> => {
    const res = await axios.put(`${API_BASE}/theme/colors`, colors);
    return res.data;
  },

  deleteThemeColorOverrides: async (): Promise<{ ok: boolean }> => {
    const res = await axios.delete(`${API_BASE}/theme/colors`);
    return res.data;
  },

  putSiteDateDisplay: async (
    display: SiteDateDisplay
  ): Promise<{ ok: boolean; date_display: SiteDateDisplay }> => {
    const res = await axios.put(`${API_BASE}/theme/date-display`, display);
    return res.data;
  },

  putThemeSiteFont: async (
    family: SiteFontFamily
  ): Promise<{ ok: boolean }> => {
    const res = await axios.put(
      `${API_BASE}/theme/site-font`,
      JSON.stringify(family),
      {
        headers: { 'Content-Type': 'application/json' },
      }
    );
    return res.data;
  },

  deleteThemeSiteFont: async (): Promise<{ ok: boolean }> => {
    const res = await axios.delete(`${API_BASE}/theme/site-font`);
    return res.data;
  },

  putGoogleFont: async (family: string): Promise<{ ok: boolean }> => {
    const res = await axios.put(`${API_BASE}/theme/custom-font/google`, {
      family,
    });
    return res.data;
  },

  uploadCustomFont: async (
    file: File,
    family: string
  ): Promise<{ ok: boolean; font: CustomFontConfig }> => {
    const body = new FormData();
    body.append('family', family);
    body.append('file', file);
    const res = await axios.post(`${API_BASE}/theme/custom-font/upload`, body);
    return res.data;
  },

  deleteCustomFont: async (): Promise<{ ok: boolean }> => {
    const res = await axios.delete(`${API_BASE}/theme/custom-font`);
    return res.data;
  },
};

// Templates API
export const templatesApi = {
  list: async (): Promise<{ templates: PageTemplateInfo[] }> => {
    const res = await axios.get(`${API_BASE}/templates`);
    return res.data;
  },

  get: async (templateId: string): Promise<PageTemplate> => {
    const res = await axios.get(`${API_BASE}/templates/${templateId}`);
    return res.data;
  },

  getFromTheme: async (
    themeId: string,
    templateId: string
  ): Promise<PageTemplate> => {
    const res = await axios.get(
      `${API_BASE}/themes/${themeId}/templates/${templateId}`
    );
    return res.data;
  },
};

export const collectionsApi = {
  list: async (): Promise<string[]> => {
    const res = await axios.get(`${API_BASE}/collections`);
    return res.data;
  },

  get: async (name: string): Promise<Collection> => {
    const res = await axios.get(`${API_BASE}/collections/${name}`);
    return res.data;
  },

  create: async (name: string, schema: any): Promise<Collection> => {
    const res = await axios.post(`${API_BASE}/collections`, { name, schema });
    return res.data;
  },

  listItems: async (name: string): Promise<CollectionItem[]> => {
    const res = await axios.get(`${API_BASE}/collections/${name}/items`);
    // API returns { items: [...], total, limit, offset } for paginated response
    if (res.data && Array.isArray(res.data.items)) {
      return res.data.items;
    }
    // Fallback for direct array response
    if (Array.isArray(res.data)) {
      return res.data;
    }
    return [];
  },

  getItem: async (name: string, id: string): Promise<CollectionItem> => {
    const res = await axios.get(`${API_BASE}/collections/${name}/items/${id}`);
    return res.data;
  },

  createItem: async (
    name: string,
    item: { id: string; data: Record<string, any> }
  ): Promise<void> => {
    await axios.post(`${API_BASE}/collections/${name}/items`, item);
  },

  updateItem: async (
    name: string,
    id: string,
    data: Record<string, any>
  ): Promise<void> => {
    await axios.put(`${API_BASE}/collections/${name}/items/${id}`, { data });
  },

  deleteItem: async (name: string, id: string): Promise<void> => {
    await axios.delete(`${API_BASE}/collections/${name}/items/${id}`);
  },
};
