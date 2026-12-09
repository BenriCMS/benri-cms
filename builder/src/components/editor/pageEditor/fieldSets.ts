export const HERO_BASIC_FIELDS = [
  'background_type',
  'background_color',
  'background_image',
  'background_focus_x',
  'background_focus_y',
  'background_gradient',
  'background_size',
  'overlay_enabled',
  'overlay_color',
  'overlay_opacity',
  'height',
  'content_width',
  'content_align',
  'vertical_align',
  'padding_top',
  'padding_bottom',
  'padding_horizontal',
  'text_color',
  'decoration',
];

export const HERO_ADVANCED_FIELDS = [
  'parallax',
  'animate',
  'animation_style',
  'custom_animation_css',
  'custom_class',
];

export const HERO_IMAGE_FIELDS = ['image_url', 'image_alt', 'image_size', 'image_scale', 'image_focus_x', 'image_focus_y'];
export const HERO_ICON_FIELDS = ['icon', 'icon_size', 'icon_color'];
export const HERO_EYEBROW_FIELDS = [
  'eyebrow_size',
  'eyebrow_font_family',
  'eyebrow_text_decoration',
  'eyebrow_color',
];
export const HERO_TITLE_FIELDS = [
  'title_size',
  'title_font_family',
  'title_text_decoration',
  'title_color',
];
export const HERO_SUBTITLE_FIELDS = [
  'subtitle_size',
  'subtitle_font_family',
  'subtitle_text_decoration',
  'subtitle_color',
];
export const HERO_DESCRIPTION_FIELDS = [
  'description_size',
  'description_font_family',
  'description_text_decoration',
  'description_color',
];
export const HERO_PRIMARY_CTA_FIELDS = [
  'primary_button_url',
  'primary_button_new_tab',
  'primary_button_style',
  'primary_button_size',
  'primary_button_font_family',
  'primary_button_text_decoration',
  'primary_button_text_color',
  'primary_button_background_color',
  'primary_button_border_color',
  'primary_button_border_width',
  'primary_button_border_radius',
];
export const HERO_SECONDARY_CTA_FIELDS = [
  'secondary_button_url',
  'secondary_button_new_tab',
  'secondary_button_style',
  'secondary_button_size',
  'secondary_button_font_family',
  'secondary_button_text_decoration',
  'secondary_button_text_color',
  'secondary_button_background_color',
  'secondary_button_border_color',
  'secondary_button_border_width',
  'secondary_button_border_radius',
];

export const CTA_SECTION_BASIC_FIELDS = [
  'layout',
  'background_type',
  'background_color',
  'background_gradient',
  'background_image',
  'background_focus_x',
  'background_focus_y',
  'background_overlay',
  'background_overlay_opacity',
  'background_blur',
  'decoration',
];
export const CTA_SECTION_ADVANCED_FIELDS = [
  'split_position',
  'text_alignment',
  'text_color',
  'content_width',
  'padding_vertical',
  'border_radius',
  'animate',
  'animation_style',
  'custom_animation_css',
  'custom_class',
];
export const CTA_SECTION_BADGE_FIELDS = [
  'badge_text',
  'badge_variant',
  'badge_icon',
  'badge_icon_position',
  'badge_icon_left',
  'badge_icon_right',
];
export const CTA_SECTION_EYEBROW_FIELDS = [
  'eyebrow',
  'eyebrow_size',
  'eyebrow_font_family',
  'eyebrow_text_decoration',
  'eyebrow_color',
];
export const CTA_SECTION_HEADLINE_FIELDS = [
  'headline',
  'headline_size',
  'headline_font_family',
  'headline_text_decoration',
  'headline_color',
];
export const CTA_SECTION_DESCRIPTION_FIELDS = [
  'description',
  'description_size',
  'description_font_family',
  'description_text_decoration',
  'description_color',
];
export const CTA_SECTION_IMAGE_FIELDS = [
  'split_image',
  'split_image_alt',
  'image_presentation',
  'split_position',
  'text_alignment',
  'split_image_size',
  'image_scale',
  'image_focus_x',
  'image_focus_y',
];
export const CTA_SECTION_VIDEO_FIELDS = [
  'split_video_url',
  'split_video_title',
  'split_video_title_position',
  'split_video_title_size',
  'split_video_title_font_family',
  'split_video_title_text_decoration',
  'split_video_title_color',
  'split_video_size',
];
export const CTA_SECTION_BUTTON_BASIC_FIELDS = [
  'text',
  'text_color',
  'font_family',
  'text_decoration',
  'url',
  'new_tab',
  'icon',
  'icon_position',
  'icon_left',
  'icon_right',
  'style',
  'size',
  'border_radius',
];
export const CTA_SECTION_BUTTON_ADVANCED_FIELDS = [
  'color',
  'text_color',
  'border_color',
  'border_width',
  'shadow',
  'elevation',
];

export type CtaSectionButtonPreset =
  | 'solid'
  | 'outline'
  | 'ghost'
  | 'gradient';

export const CTA_SECTION_BUTTON_PRESET_VALUES: Record<
  CtaSectionButtonPreset,
  Record<string, any>
> = {
  solid: {
    color: '#2563eb',
    text_color: '#ffffff',
    border_color: 'transparent',
    border_width: 2,
    shadow: 2,
    elevation: 1,
    font_family: 'inherit',
    text_decoration: ['none'],
  },
  outline: {
    color: 'transparent',
    text_color: '#2563eb',
    border_color: '#2563eb',
    border_width: 2,
    shadow: 0,
    elevation: 0,
    font_family: 'inherit',
    text_decoration: ['none'],
  },
  ghost: {
    color: 'transparent',
    text_color: '#2563eb',
    border_color: 'transparent',
    border_width: 0,
    shadow: 0,
    elevation: 0,
    font_family: 'inherit',
    text_decoration: ['none'],
  },
  gradient: {
    color: '#2563eb',
    text_color: '#ffffff',
    border_color: 'transparent',
    border_width: 0,
    shadow: 12,
    elevation: 4,
    font_family: 'inherit',
    text_decoration: ['none'],
  },
};

export const FEATURE_GRID_GENERAL_FIELDS = [
  'columns',
  'variant',
  'alignment',
  'incomplete_row',
  'gap',
  'padding_top',
  'padding_bottom',
  'padding_horizontal',
  'background_type',
  'background_color',
  'background_gradient',
  'card_style',
  'card_hover',
  'icon_size',
  'icon_color',
  'icon_background',
  'icon_background_color',
  'title_size',
  'text_color',
  'animate',
  'stagger_delay',
  'custom_class',
];

export const FEATURE_GRID_TITLE_FIELDS = [
  'section_title',
  'section_title_color',
];
export const FEATURE_GRID_SUBTITLE_FIELDS = [
  'section_subtitle',
  'section_subtitle_color',
];
export const FEATURE_GRID_DESCRIPTION_FIELDS = [
  'section_description',
  'section_description_color',
];

export const CARD_BASIC_FIELDS = [
  'card_variant',
  'padding',
  'block_spacing',
  'content_align',
  'border_radius',
  'background_color',
  'border_color',
  'border_width',
];

export const CARD_ADVANCED_FIELDS = [
  'max_width',
  'aspect_ratio',
  'shadow_enabled',
  'shadow_size',
  'shadow_color',
  'shadow_hover',
  'disable_hover',
  'custom_class',
];

export const CARD_ICON_FIELDS = [
  'icon_image_scale',
  'icon_image_focus_x',
  'icon_image_focus_y',
  'icon',
  'icon_type',
  'icon_size',
  'icon_position',
  'icon_color',
  'icon_background',
  'icon_background_color',
  'icon_background_radius',
];

export const CARD_ICON_STYLE_FIELDS = [
  'icon_size',
  'icon_position',
  'icon_color',
  'icon_background',
  'icon_background_color',
  'icon_background_radius',
] as const;

export const CARD_GENERAL_FIELDS = [
  ...CARD_BASIC_FIELDS,
  ...CARD_ADVANCED_FIELDS,
];

export const CARD_IMAGE_FIELDS = [
  'image',
  'image_alt',
  'image_height',
  'image_focus_x',
  'image_focus_y',
  'image_scale',
  'image_position',
  'image_fit',
  'image_padding',
  'image_border_radius',
];

export const CARD_HEADING_FIELDS = [
  'title',
  'title_level',
  'title_size',
  'title_color',
  'title_font_family',
  'title_text_decoration',
];
export const CARD_TEXT_FIELDS = [
  'texts',
  'description_size',
  'description_color',
];
export const CARD_BADGE_FIELDS = ['badges'];
export const CARD_BUTTON_FIELDS = ['buttons', 'button_full_width'];
export const CARD_LINK_FIELDS = [
  'link_overlay',
  'link_overlay_url',
  'link_overlay_new_tab',
  'link_overlay_action',
];

export const CONTENT_GRID_LAYOUT_FIELDS = [
  'columns',
  'gap',
  'padding_top',
  'padding_bottom',
  'padding_horizontal',
  'animate',
  'animation_style',
];

export const CONTENT_GRID_ADVANCED_FIELDS = [
  'same_design_for_all_cards',
  'custom_animation_css',
  'custom_class',
];

export const GRID_SHARED_CARD_FIELDS = [
  ...CARD_GENERAL_FIELDS,
  ...CARD_ICON_STYLE_FIELDS,
  'show_image',
  'image_position',
  'image_fit',
  'image_padding',
  'image_border_radius',
  'title_level',
  'title_size',
  'title_color',
  'title_font_family',
  'title_text_decoration',
  'description_size',
  'description_color',
  'button_full_width',
  'layout_elements',
  'element_order',
  'texts',
  'buttons',
  'link_overlay',
] as const;

export const NAVBAR_BASIC_FIELDS = [
  'position',
  'item_placement',
  'menu_item_hover_effect',
  'background_type',
  'background_color',
  'background_gradient',
];

export const NAVBAR_ADVANCED_FIELDS = [
  'layout_type',
  'position_offset',
  'container_width',
  'height',
  'background_blur_amount',
  'background_opacity',
  'border_enabled',
  'border_position',
  'border_color',
  'border_width',
  'border_style',
  'shadow_enabled',
  'shadow_size',
  'shadow_color',
  'padding_horizontal',
  'padding_vertical',
  'menu_item_size',
  'menu_item_weight',
  'menu_item_color',
  'menu_item_hover_color',
  'menu_item_active_color',
  'custom_hover_css',
];

export const NAVBAR_LOGO_FIELDS = [
  'logo_image_url',
  'logo_image_alt',
  'logo_image_size',
  'logo_image_scale',
  'logo_image_focus_x',
  'logo_image_focus_y',
  'logo_url',
];

export const NAVBAR_BRAND_FIELDS = [
  'logo_text',
  'logo_text_size',
  'logo_text_weight',
  'logo_text_color',
];

export const NAVBAR_PRIMARY_CTA_BASIC_FIELDS = [
  'cta_type',
  'cta_text',
  'cta_url',
  'cta_aria_label',
  'cta_icon',
  'cta_icon_position',
  'cta_icon_left',
  'cta_icon_right',
  'cta_icon_size',
  'cta_icon_padding_x',
  'cta_icon_padding_y',
  'cta_icon_style',
  'cta_icon_color',
  'cta_icon_hover_color',
  'cta_icon_background_color',
  'cta_icon_border_color',
  'cta_style',
  'cta_size',
];

export const NAVBAR_PRIMARY_CTA_ADVANCED_FIELDS = [
  'cta_color',
  'cta_text_color',
  'cta_border_color',
  'cta_border_width',
  'cta_shadow',
  'cta_elevation',
  'cta_font_family',
  'cta_text_decoration',
];

export const NAVBAR_SECONDARY_CTA_BASIC_FIELDS = [
  'secondary_cta_type',
  'secondary_cta_text',
  'secondary_cta_url',
  'secondary_cta_aria_label',
  'secondary_cta_icon',
  'secondary_cta_icon_position',
  'secondary_cta_icon_left',
  'secondary_cta_icon_right',
  'secondary_cta_icon_size',
  'secondary_cta_icon_padding_x',
  'secondary_cta_icon_padding_y',
  'secondary_cta_icon_style',
  'secondary_cta_icon_color',
  'secondary_cta_icon_hover_color',
  'secondary_cta_icon_background_color',
  'secondary_cta_icon_border_color',
  'secondary_cta_style',
  'secondary_cta_size',
];

export const NAVBAR_SECONDARY_CTA_ADVANCED_FIELDS = [
  'secondary_cta_color',
  'secondary_cta_text_color',
  'secondary_cta_border_color',
  'secondary_cta_border_width',
  'secondary_cta_shadow',
  'secondary_cta_elevation',
  'secondary_cta_font_family',
  'secondary_cta_text_decoration',
];

export type NavbarCtaVariant = 'primary' | 'secondary';
export type NavbarCtaPreset = 'solid' | 'outline' | 'ghost' | 'gradient';

export const NAVBAR_CTA_PRESET_VALUES: Record<
  NavbarCtaVariant,
  Record<NavbarCtaPreset, Record<string, any>>
> = {
  primary: {
    solid: {
      cta_color: '#2563eb',
      cta_text_color: '#ffffff',
      cta_border_color: 'transparent',
      cta_border_width: 2,
      cta_shadow: 2,
      cta_elevation: 1,
      cta_font_family: 'inherit',
      cta_text_decoration: ['none'],
    },
    outline: {
      cta_color: 'transparent',
      cta_text_color: '#2563eb',
      cta_border_color: '#2563eb',
      cta_border_width: 2,
      cta_shadow: 0,
      cta_elevation: 0,
      cta_font_family: 'inherit',
      cta_text_decoration: ['none'],
    },
    ghost: {
      cta_color: 'transparent',
      cta_text_color: '#2563eb',
      cta_border_color: 'transparent',
      cta_border_width: 0,
      cta_shadow: 0,
      cta_elevation: 0,
      cta_font_family: 'inherit',
      cta_text_decoration: ['none'],
    },
    gradient: {
      cta_color: '#2563eb',
      cta_text_color: '#ffffff',
      cta_border_color: 'transparent',
      cta_border_width: 0,
      cta_shadow: 12,
      cta_elevation: 4,
      cta_font_family: 'inherit',
      cta_text_decoration: ['none'],
    },
  },
  secondary: {
    solid: {
      secondary_cta_color: '#0f172a',
      secondary_cta_text_color: '#ffffff',
      secondary_cta_border_color: '#0f172a',
      secondary_cta_border_width: 2,
      secondary_cta_shadow: 2,
      secondary_cta_elevation: 1,
      secondary_cta_font_family: 'inherit',
      secondary_cta_text_decoration: ['none'],
    },
    outline: {
      secondary_cta_color: 'transparent',
      secondary_cta_text_color: '#0f172a',
      secondary_cta_border_color: '#d1d5db',
      secondary_cta_border_width: 2,
      secondary_cta_shadow: 0,
      secondary_cta_elevation: 0,
      secondary_cta_font_family: 'inherit',
      secondary_cta_text_decoration: ['none'],
    },
    ghost: {
      secondary_cta_color: 'transparent',
      secondary_cta_text_color: '#0f172a',
      secondary_cta_border_color: 'transparent',
      secondary_cta_border_width: 0,
      secondary_cta_shadow: 0,
      secondary_cta_elevation: 0,
      secondary_cta_font_family: 'inherit',
      secondary_cta_text_decoration: ['none'],
    },
    gradient: {
      secondary_cta_color: '#0f172a',
      secondary_cta_text_color: '#ffffff',
      secondary_cta_border_color: 'transparent',
      secondary_cta_border_width: 0,
      secondary_cta_shadow: 12,
      secondary_cta_elevation: 4,
      secondary_cta_font_family: 'inherit',
      secondary_cta_text_decoration: ['none'],
    },
  },
};

export interface NavbarStylePreset {
  id: string;
  label: string;
  description: string;
  isCustom?: boolean;
  values: Record<string, any>;
}

export const NAVBAR_STYLE_PRESETS: NavbarStylePreset[] = [

  {
    id: 'minimal',
    label: 'Minimal',
    description: 'Transparent and compact with an underline hover',
    values: {
      layout_type: 'minimal',
      position: 'static',
      background_type: 'transparent',
      border_enabled: false,
      shadow_enabled: false,
      padding_horizontal: 'md',
      padding_vertical: 'sm',
      menu_item_style: 'underline',
      menu_item_hover_effect: 'underline',
      menu_item_color: '#475569',
      menu_item_hover_color: '#111827',
      menu_item_active_color: '#111827',
      logo_text_color: '#0f172a',
    },
  },
  {
    id: 'glass',
    label: 'Glass',
    description: 'Blurred glass item buttons that lift on hover',
    values: {
      layout_type: 'standard',
      position: 'static',
      background_type: 'blur',
      background_color: '#ffffff',
      background_blur_amount: 'md',
      background_opacity: 0.82,
      border_enabled: true,
      border_position: 'bottom',
      border_color: 'rgba(148, 163, 184, 0.32)',
      border_width: 'thin',
      border_style: 'solid',
      shadow_enabled: true,
      shadow_size: 'sm',
      shadow_color: 'rgba(15, 23, 42, 0.08)',
      padding_horizontal: 'lg',
      padding_vertical: 'md',
      menu_item_style: 'glass',
      menu_item_hover_effect: 'lift',
      menu_item_color: '#334155',
      menu_item_hover_color: '#0f172a',
      menu_item_active_color: '#2563eb',
      logo_text_color: '#0f172a',
    },
  },
  {
    id: 'solid',
    label: 'Solid',
    description: 'Solid item buttons with a filled hover state',
    values: {
      layout_type: 'standard',
      position: 'static',
      background_type: 'solid',
      background_color: '#ffffff',
      border_enabled: false,
      shadow_enabled: false,
      padding_horizontal: 'xl',
      padding_vertical: 'md',
      menu_item_style: 'solid',
      menu_item_hover_effect: 'background',
      menu_item_color: '#e5e7eb',
      menu_item_hover_color: '#ffffff',
      menu_item_active_color: '#2563eb',
      logo_text_color: '#ffffff',
    },
  },
    {
    id: 'custom',
    label: 'Custom',
    description: 'Choose background and tune each setting manually',
    isCustom: true,
    values: {},
  },
];

export const NAVBAR_STYLE_PRESET_RESET: Record<string, any> = {
  layout_type: 'standard',
  position: 'static',
  background_type: 'solid',
  background_color: '#ffffff',
  background_gradient: '',
  background_blur_amount: 'md',
  background_opacity: 1,
  item_placement: 'center',
  border_enabled: false,
  border_position: 'bottom',
  border_color: '',
  border_width: 'thin',
  border_style: 'solid',
  shadow_enabled: false,
  shadow_size: 'sm',
  shadow_color: '',
  padding_horizontal: 'lg',
  padding_vertical: 'md',
  menu_item_style: 'plain',
  menu_item_hover_effect: 'highlight',
  menu_item_color: '',
  menu_item_hover_color: '',
  menu_item_active_color: '',
  custom_hover_css: '',
  logo_text_color: '',
};

export const FOOTER_BASIC_FIELDS = [
  'layout',
  'link_hover_effect',
  'background_type',
  'background_color',
  'background_gradient',
  'background_image',
  'background_focus_x',
  'background_focus_y',
];

export const FOOTER_ADVANCED_FIELDS = [
  'container_width',
  'background_overlay',
  'background_overlay_color',
  'background_overlay_opacity',
  'text_color',
  'heading_color',
  'link_color',
  'link_hover_effect',
  'link_hover_color',
  'border_top_enabled',
  'border_top_color',
  'border_top_width',
  'padding_top',
  'padding_bottom',
  'padding_horizontal',
  'back_to_top_enabled',
  'back_to_top_text',
  'back_to_top_style',
  'custom_class',
  'custom_id',
];

export const FOOTER_BRAND_NAME_FIELDS = [
  'logo_text',
  'logo_text_size',
  'logo_text_weight',
  'logo_text_color',
  'logo_text_hover_effect',
  'logo_text_hover_color',
  'logo_url',
];

export const FOOTER_DESCRIPTION_FIELDS = ['tagline'];

export const FOOTER_LOGO_FIELDS = [
  'logo_image_url',
  'logo_image_alt',
  'logo_image_size',
  'logo_image_scale',
  'logo_image_focus_x',
  'logo_image_focus_y',
  'logo_url',
];
export const FOOTER_LINK_FIELDS = ['link_columns'];
export const FOOTER_SOCIAL_FIELDS = [
  'social_title',
  'social_links',
  'social_style',
  'social_icon_size',
  'social_icon_style',
  'social_icon_color',
  'social_icon_hover_color',
];
export const FOOTER_NEWSLETTER_FIELDS = [
  'newsletter_enabled',
  'newsletter_title',
  'newsletter_description',
  'newsletter_placeholder',
  'newsletter_button_text',
  'newsletter_action_url',
  'newsletter_style',
];
export const FOOTER_LEGAL_FIELDS = [
  'copyright_text',
  'legal_links',
  'link_hover_effect',
  'link_hover_color',
];

export const FOOTER_STYLE_PRESETS: NavbarStylePreset[] = [

  {
    id: 'minimal',
    label: 'Minimal',
    description: 'Brand left, links right, with a compact bottom row',
    values: {
      layout: 'minimal',
    },
  },
  {
    id: 'dark',
    label: 'Dark',
    description: 'Strong dark footer with bright links',
    values: {
      layout: 'standard',
      background_type: 'solid',
      background_color: '#0f172a',
      text_color: '#94a3b8',
      heading_color: '#f8fafc',
      link_color: '#cbd5e1',
      link_hover_color: '#ffffff',
      logo_text_color: '#ffffff',
      border_top_enabled: false,
      divider_enabled: true,
      divider_color: '#334155',
    },
  },
  {
    id: 'centered',
    label: 'Centered',
    description: 'Simple, centered presentation with fewer visual lines',
    values: {
      layout: 'centered',
      background_type: 'solid',
      background_color: '#f8fafc',
      text_color: '#64748b',
      heading_color: '#0f172a',
      link_color: '#475569',
      link_hover_color: '#2563eb',
      border_top_enabled: false,
      divider_enabled: false,
    },
  },
    {
    id: 'custom',
    label: 'Custom',
    description: 'Choose the layout and colors yourself',
    isCustom: true,
    values: {},
  },
];
