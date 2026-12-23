export type FeatureValueType = 'boolean' | 'text' | 'number' | 'price' | 'link' | 'icon' | 'tooltip' | 'empty';
export type TableAlignment = 'left' | 'center' | 'right';

export interface ComparisonPlan {
  _dark_colors?: Record<string, string>;
  name: string;
  primary_value_label: string;
  primary_value: string;
  primary_value_note: string;
  description: string;
  bullet_list: string;
  note: string;
  highlighted: boolean;
  highlight_label: string;
  highlight_variant: string;
  highlight_icon: string;
  highlight_icon_position: string;
  highlight_icon_left: string;
  highlight_icon_right: string;
  cta_label: string;
  cta_url: string;
  background_color: string;
  text_color: string;
  padding: number;
  border_color: string;
  border_width: string;
  border_radius: string;
  heading_elements?: string[];
}

export interface ComparisonValue {
  type: FeatureValueType;
  included: boolean;
  value: string;
  condition: string;
  url: string;
  icon: 'check' | 'cross' | 'star' | 'info' | 'arrow';
  accessible_label: string;
  tooltip: string;
  tooltip_label: string;
  included_label: string;
  excluded_label: string;
  fallback_label: string;
}

export interface ComparisonFeature {
  label: string;
  group: string;
  values: ComparisonValue[];
}

export interface ComparisonModel {
  plans: ComparisonPlan[];
  features: ComparisonFeature[];
}

export interface ComparisonValidationError {
  path: string;
  message: string;
}

export type ComparisonTextField =
  | 'eyebrow' | 'title' | 'subtitle' | 'row_heading' | 'footnotes'
  | 'option_name' | 'option_value_label' | 'option_value' | 'option_value_note'
  | 'option_description' | 'option_list' | 'option_note' | 'option_badge' | 'option_cta'
  | 'row_label' | 'row_group'
  | 'cell_value' | 'cell_condition' | 'cell_tooltip' | 'cell_tooltip_label'
  | 'cell_accessible_label' | 'cell_included_label' | 'cell_excluded_label' | 'cell_fallback_label';

export type ComparisonOptionTextField = Extract<ComparisonTextField, `option_${string}`>;

const COMPARISON_OPTION_TEXT_FIELDS = new Set<ComparisonOptionTextField>([
  'option_name', 'option_value_label', 'option_value', 'option_value_note',
  'option_description', 'option_list', 'option_note', 'option_badge', 'option_cta',
]);

export function isComparisonOptionTextField(value: unknown): value is ComparisonOptionTextField {
  return typeof value === 'string' && COMPARISON_OPTION_TEXT_FIELDS.has(value as ComparisonOptionTextField);
}

/** Applies a canvas text edit without mutating data or disturbing other cells. */
export function updateComparisonText(
  data: Record<string, any>,
  field: ComparisonTextField,
  nextText: string,
  optionIndex?: number,
  rowIndex?: number,
): Record<string, any> {
  if (['eyebrow', 'title', 'subtitle', 'row_heading', 'footnotes'].includes(field)) {
    return { ...data, [field]: nextText };
  }
  if (field.startsWith('option_') && Number.isInteger(optionIndex)) {
    const plans = Array.isArray(data.plans) ? [...data.plans] : [];
    const option = plans[optionIndex!] && typeof plans[optionIndex!] === 'object' ? { ...plans[optionIndex!] } : {};
    if (field === 'option_list' && plans[optionIndex!] && Number.isInteger(rowIndex)) {
      const lines = String(option.bullet_list || '').split('\n');
      if (rowIndex! < 0 || rowIndex! >= lines.length) return data;
      lines[rowIndex!] = nextText;
      plans[optionIndex!] = { ...option, bullet_list: lines.join('\n') };
      return { ...data, plans };
    }
    const key = field === 'option_note' ? 'note' : field === 'option_name' ? 'name'
      : field === 'option_value_label' ? 'primary_value_label'
        : field === 'option_value' ? 'primary_value'
          : field === 'option_value_note' ? 'primary_value_note'
            : field === 'option_description' ? 'description'
              : field === 'option_badge' ? 'highlight_label'
                : field === 'option_cta' ? 'cta_label' : undefined;
    if (key && plans[optionIndex!]) {
      option[key] = nextText;
      plans[optionIndex!] = option;
    }
    return { ...data, plans };
  }
  if (!Number.isInteger(rowIndex)) return data;
  const features = Array.isArray(data.features) ? data.features.map((feature: any) => ({ ...feature })) : [];
  const row = features[rowIndex!];
  if (!row) return data;
  if (field === 'row_label') row.label = nextText;
  else if (field === 'row_group') {
    const previousGroup = String(row.group || '');
    features.forEach((feature: any) => {
      if (String(feature.group || '') === previousGroup) feature.group = nextText;
    });
  } else if (Number.isInteger(optionIndex)) {
    const values = Array.isArray(row.values) ? [...row.values] : [];
    const value = values[optionIndex!] && typeof values[optionIndex!] === 'object' ? { ...values[optionIndex!] } : {};
    const key = field === 'cell_value' ? 'value'
      : field === 'cell_condition' ? 'condition'
        : field === 'cell_tooltip' ? 'tooltip'
          : field === 'cell_tooltip_label' ? 'tooltip_label'
            : field === 'cell_accessible_label' ? 'accessible_label'
              : field === 'cell_included_label' ? 'included_label'
                : field === 'cell_excluded_label' ? 'excluded_label'
                  : field === 'cell_fallback_label' ? 'fallback_label' : undefined;
    if (key && values[optionIndex!]) {
      value[key] = nextText;
      values[optionIndex!] = value;
      row.values = values;
    }
  }
  return { ...data, features };
}

export const createPlan = (number: number): ComparisonPlan => ({
  name: `Option ${number}`,
  primary_value_label: '',
  primary_value: '',
  primary_value_note: '',
  description: '',
  bullet_list: '',
  note: '',
  highlighted: false,
  highlight_label: 'Highlighted',
  highlight_variant: 'default',
  highlight_icon: '',
  highlight_icon_position: 'left',
  highlight_icon_left: '',
  highlight_icon_right: '',
  cta_label: '',
  cta_url: '',
  background_color: '',
  text_color: '',
  padding: 0,
  border_color: '',
  border_width: 'theme',
  border_radius: 'theme',
  heading_elements: ['name'],
});

export const createValue = (): ComparisonValue => ({
  type: 'text',
  included: true,
  value: '',
  condition: '',
  url: '',
  icon: 'check',
  accessible_label: '',
  tooltip: '',
  tooltip_label: 'Details',
  included_label: '',
  excluded_label: '',
  fallback_label: '',
});

export const createFeature = (planCount: number): ComparisonFeature => ({
  label: 'Feature visitors care about',
  group: '',
  values: Array.from({ length: planCount }, createValue),
});

export function normalizeComparison(plansValue: unknown, featuresValue: unknown): ComparisonModel {
  const plans: ComparisonPlan[] = Array.isArray(plansValue) && plansValue.length
    ? plansValue.map((item, index) => {
        const source = record(item);
        return {
          ...(source._dark_colors && typeof source._dark_colors === 'object' && !Array.isArray(source._dark_colors) ? { _dark_colors: { ...source._dark_colors } } : {}),
          name: stringValue(source.name, `Option ${index + 1}`),
          primary_value_label: stringValue(source.primary_value_label),
          primary_value: stringValue(source.primary_value, stringValue(source.price)),
          primary_value_note: stringValue(source.primary_value_note, stringValue(source.price_condition)),
          description: stringValue(source.description),
          bullet_list: stringValue(source.bullet_list),
          note: stringValue(source.note),
          highlighted: source.highlighted === true,
          highlight_label: stringValue(source.highlight_label, 'Highlighted'),
          highlight_variant: stringValue(source.highlight_variant, 'default'),
          highlight_icon: stringValue(source.highlight_icon),
          highlight_icon_position: stringValue(source.highlight_icon_position, 'left'),
          highlight_icon_left: stringValue(source.highlight_icon_left),
          highlight_icon_right: stringValue(source.highlight_icon_right),
          cta_label: stringValue(source.cta_label),
          cta_url: stringValue(source.cta_url),
          background_color: stringValue(source.background_color),
          text_color: stringValue(source.text_color),
          padding: numberValue(source.padding, 0),
          border_color: stringValue(source.border_color),
          border_width: stringValue(source.border_width, 'theme'),
          border_radius: stringValue(source.border_radius, 'theme'),
          heading_elements: Array.isArray(source.heading_elements) ? source.heading_elements.map(String) : [
            'name',
            ...(stringValue(source.primary_value_label) ? ['value_label'] : []),
            ...(stringValue(source.primary_value, stringValue(source.price)) ? ['value'] : []),
            ...(stringValue(source.primary_value_note, stringValue(source.price_condition)) ? ['value_note'] : []),
            ...(stringValue(source.description) ? ['description'] : []),
            ...(stringValue(source.bullet_list) ? ['list'] : []),
            ...(stringValue(source.note) ? ['note'] : []),
            ...(source.highlighted === true ? ['badge'] : []),
            ...(stringValue(source.cta_label) ? ['cta'] : []),
          ],
        };
      })
    : [createPlan(1), createPlan(2)];
  const features: ComparisonFeature[] = Array.isArray(featuresValue)
    ? featuresValue.map((item) => {
        const source = record(item);
        const values = Array.isArray(source.values) ? source.values : [];
        return {
          label: stringValue(source.label),
          group: stringValue(source.group),
          values: plans.map((_plan, index) => normalizeValue(values[index])),
        };
      })
    : [createFeature(plans.length)];
  return { plans, features };
}

/** Converts tables saved by plugin version 1 without dropping their content. */
export function migrateLegacyTable(data: Record<string, any>): Partial<ComparisonModel> | null {
  if (Array.isArray(data.plans) || !Array.isArray(data.columns)) return null;
  const columns = data.columns as Array<Record<string, unknown>>;
  if (columns.length < 2) return null;
  const rows = Array.isArray(data.rows) ? data.rows as Array<Record<string, unknown>> : [];
  return {
    plans: columns.slice(1).map((column, index) => ({
      ...createPlan(index + 1),
      name: stringValue(column.heading, `Option ${index + 1}`),
    })),
    features: rows.map((row) => {
      const cells = Array.isArray(row.cells) ? row.cells : [];
      return {
        label: stringValue(cells[0], 'Feature'),
        group: '',
        values: columns.slice(1).map((_column, index) => ({
          ...createValue(),
          value: stringValue(cells[index + 1]),
        })),
      };
    }),
  };
}

export function addPlan(model: ComparisonModel): ComparisonModel {
  return {
    plans: [...model.plans, createPlan(model.plans.length + 1)],
    features: model.features.map((feature) => ({
      ...feature,
      values: [...feature.values, createValue()],
    })),
  };
}

export function removePlan(model: ComparisonModel, index: number): ComparisonModel {
  if (index < 0 || index >= model.plans.length) return model;
  return {
    plans: model.plans.filter((_plan, current) => current !== index),
    features: model.features.map((feature) => ({
      ...feature,
      values: feature.values.filter((_value, current) => current !== index),
    })),
  };
}

export function movePlan(model: ComparisonModel, from: number, to: number): ComparisonModel {
  if (!validMove(from, to, model.plans.length)) return model;
  return {
    plans: moveItem(model.plans, from, to),
    features: model.features.map((feature) => ({ ...feature, values: moveItem(feature.values, from, to) })),
  };
}

export function addFeature(model: ComparisonModel): ComparisonModel {
  return { ...model, features: [...model.features, createFeature(model.plans.length)] };
}

export function removeFeature(model: ComparisonModel, index: number): ComparisonModel {
  if (index < 0 || index >= model.features.length) return model;
  return { ...model, features: model.features.filter((_feature, current) => current !== index) };
}

export function moveFeature(model: ComparisonModel, from: number, to: number): ComparisonModel {
  if (!validMove(from, to, model.features.length)) return model;
  return { ...model, features: moveItem(model.features, from, to) };
}

export function moveComparisonHeadingElement(order: string[], fromKey: string, targetKey: string): string[] {
  if (fromKey === targetKey) return order;
  const fromIndex = order.indexOf(fromKey);
  const targetIndex = order.indexOf(targetKey);
  if (fromIndex < 0 || targetIndex < 0) return order;
  const next = [...order];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(next.indexOf(targetKey), 0, moved);
  return next;
}

export function validateComparisonData(data: Record<string, any>): ComparisonValidationError[] {
  const legacy = migrateLegacyTable(data);
  const sourcePlans = Array.isArray(data.plans) ? data.plans : legacy?.plans || [];
  const model = normalizeComparison(sourcePlans, Array.isArray(data.features) ? data.features : legacy?.features);
  const errors: ComparisonValidationError[] = [];
  if (sourcePlans.length < 2) {
    errors.push({ path: 'plans', message: 'Add at least two comparison options.' });
  }
  model.plans.forEach((plan, index) => {
    if (!plan.name.trim()) errors.push({ path: `plans.${index}.name`, message: `Option ${index + 1} needs a name.` });
    const hasCta = plan.cta_label.trim() !== '' || plan.cta_url.trim() !== '';
    if (hasCta && (!plan.cta_label.trim() || !plan.cta_url.trim())) {
      errors.push({ path: `plans.${index}.cta`, message: `${plan.name || `Option ${index + 1}`} needs both a CTA label and URL, or neither.` });
    } else if (hasCta && !isSafeComparisonUrl(plan.cta_url)) {
      errors.push({ path: `plans.${index}.cta_url`, message: `${plan.name || `Option ${index + 1}`} needs a valid link destination.` });
    }
  });
  model.features.forEach((feature, featureIndex) => {
    feature.values.forEach((value, planIndex) => {
      if (value.type === 'icon' && !value.accessible_label.trim()) {
        errors.push({ path: `features.${featureIndex}.values.${planIndex}`, message: `${feature.label || `Feature ${featureIndex + 1}`} needs accessible text for its icon value.` });
      }
      if (value.type === 'link' && (!value.value.trim() || !value.url.trim())) {
        errors.push({ path: `features.${featureIndex}.values.${planIndex}`, message: `${feature.label || `Feature ${featureIndex + 1}`} needs both link text and a URL.` });
      } else if (value.type === 'link' && !isSafeComparisonUrl(value.url)) {
        errors.push({ path: `features.${featureIndex}.values.${planIndex}`, message: `${feature.label || `Feature ${featureIndex + 1}`} needs a valid link destination.` });
      }
      if (value.type === 'tooltip' && !value.tooltip.trim()) {
        errors.push({ path: `features.${featureIndex}.values.${planIndex}`, message: `${feature.label || `Feature ${featureIndex + 1}`} needs tooltip details.` });
      }
    });
  });
  return errors;
}

function normalizeValue(value: unknown): ComparisonValue {
  const source = record(value);
  const allowed: FeatureValueType[] = ['boolean', 'text', 'number', 'price', 'link', 'icon', 'tooltip', 'empty'];
  const kind = allowed.includes(source.type as FeatureValueType) ? source.type as FeatureValueType : 'text';
  const icons: ComparisonValue['icon'][] = ['check', 'cross', 'star', 'info', 'arrow'];
  return {
    type: kind,
    included: source.included !== false,
    value: stringValue(source.value),
    condition: stringValue(source.condition),
    url: stringValue(source.url),
    icon: icons.includes(source.icon as ComparisonValue['icon']) ? source.icon as ComparisonValue['icon'] : 'check',
    accessible_label: stringValue(source.accessible_label),
    tooltip: stringValue(source.tooltip),
    tooltip_label: stringValue(source.tooltip_label, 'Details'),
    included_label: stringValue(source.included_label),
    excluded_label: stringValue(source.excluded_label),
    fallback_label: stringValue(source.fallback_label),
  };
}

function record(value: unknown): Record<string, any> {
  return value && typeof value === 'object' ? value as Record<string, any> : {};
}

function stringValue(value: unknown, fallback = ''): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : fallback;
}

function numberValue(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function isSafeComparisonUrl(value: string): boolean {
  const url = value.trim().toLowerCase();
  if (!url || /^(javascript|data|vbscript):/.test(url)) return false;
  return /^(https?:|mailto:|tel:|\/|#)/.test(url) || !url.includes(':');
}

function validMove(from: number, to: number, count: number): boolean {
  return from !== to && from >= 0 && to >= 0 && from < count && to < count;
}

function moveItem<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
