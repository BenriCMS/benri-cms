import { describe, expect, it } from 'vitest';
import {
  addFeature,
  addPlan,
  createValue,
  createPlan,
  migrateLegacyTable,
  isComparisonOptionTextField,
  moveComparisonHeadingElement,
  moveFeature,
  movePlan,
  normalizeComparison,
  removeFeature,
  removePlan,
  validateComparisonData,
  updateComparisonText,
} from './dataTableUtils';

describe('comparison editor data', () => {
  it('preserves independent lists, notes and empty shared rows through option edits', () => {
    const source = { plans: [
      { name: 'Self-hosted', bullet_list: 'All features\n\nOwn uploads', note: 'Free forever', heading_elements: ['name', 'list', 'note'] },
      { name: 'Cloud', bullet_list: 'Managed backups', note: 'In development', heading_elements: ['name', 'list', 'note'] },
    ], features: [] };
    const model = normalizeComparison(source.plans, source.features);
    expect(model.features).toEqual([]);
    expect(model.plans[0].bullet_list).toBe(source.plans[0].bullet_list);
    const edited = updateComparisonText(source, 'option_list', 'Own database', 0, 2);
    expect(edited.plans[0].bullet_list).toBe('All features\n\nOwn database');
    expect(edited.plans[1]).toEqual(source.plans[1]);
    expect(source.plans[0].bullet_list).toBe('All features\n\nOwn uploads');
    expect(updateComparisonText(edited, 'option_note', 'Coming soon', 1).plans[1].note).toBe('Coming soon');
    expect(movePlan(model, 0, 1).plans[0].bullet_list).toBe('Managed backups');
    expect(isComparisonOptionTextField('option_list')).toBe(true);
    expect(isComparisonOptionTextField('option_note')).toBe(true);
  });

  it('recognizes option text fields used to route canvas selections', () => {
    expect(isComparisonOptionTextField('option_value')).toBe(true);
    expect(isComparisonOptionTextField('option_description')).toBe(true);
    expect(isComparisonOptionTextField('cell_value')).toBe(false);
    expect(isComparisonOptionTextField(undefined)).toBe(false);
  });

  it('normalizes plans and rectangular feature values', () => {
    expect(normalizeComparison(
      [{ name: 'Basic' }, { name: 'Pro' }],
      [{ label: 'Projects', values: [{ type: 'number', value: '3' }] }]
    )).toEqual({
      plans: [
        { ...createPlan(1), name: 'Basic' },
        { ...createPlan(2), name: 'Pro' },
      ],
      features: [{
        label: 'Projects', group: '', values: [
          { ...createValue(), type: 'number', value: '3' },
          createValue(),
        ],
      }],
    });
  });

  it('reads legacy price fields into generic headline values without writing duplicate aliases', () => {
    const [option] = normalizeComparison(
      [{ name: 'Old plan', price: '$19', price_condition: 'per month' }],
      []
    ).plans;
    expect(option.primary_value).toBe('$19');
    expect(option.primary_value_note).toBe('per month');
    expect(option).not.toHaveProperty('price');
    expect(option).not.toHaveProperty('price_condition');
  });

  it('preserves per-option appearance settings while normalizing plans', () => {
    const [plan] = normalizeComparison([{
      name: 'Studio',
      highlighted: true,
      highlight_label: 'Limited offer',
      highlight_variant: 'danger',
      highlight_icon: '<svg>warning</svg>',
      highlight_icon_position: 'both',
      highlight_icon_left: '<svg>left</svg>',
      highlight_icon_right: '<svg>right</svg>',
      background_color: '#f4f7ff',
      text_color: '#182848',
      padding: 24,
      border_color: '#8294bd',
      border_width: 'thin',
      border_radius: 'lg',
    }], []).plans;
    expect(plan).toMatchObject({
      highlighted: true,
      highlight_label: 'Limited offer',
      highlight_variant: 'danger',
      highlight_icon: '<svg>warning</svg>',
      highlight_icon_position: 'both',
      highlight_icon_left: '<svg>left</svg>',
      highlight_icon_right: '<svg>right</svg>',
      background_color: '#f4f7ff',
      text_color: '#182848',
      padding: 24,
      border_color: '#8294bd',
      border_width: 'thin',
      border_radius: 'lg',
    });
  });

  it('retains per-option dark colors during comparison normalization', () => {
    const colors = { background_color: '#123456', text_color: 'theme' };
    const { plans } = normalizeComparison([{ name: 'Studio', _dark_colors: colors }, { name: 'Other' }], []);
    expect(plans[0]._dark_colors).toEqual(colors);
    expect(plans[1]).not.toHaveProperty('_dark_colors');
  });

  it('updates canvas text at the selected comparison path without changing other content', () => {
    const source = {
      title: 'Compare',
      plans: [{ name: 'A', primary_value: '$9' }, { name: 'B', primary_value: '$19' }],
      features: [
        { label: 'Weight', group: 'Build', values: [{ type: 'number', value: '1' }, { type: 'number', value: '2' }] },
        { label: 'Height', group: 'Build', values: [{ type: 'number', value: '3' }, { type: 'number', value: '4' }] },
      ],
    };
    const changed = updateComparisonText(source, 'cell_value', '0.9', 0, 0);
    expect(changed.features[0].values[0].value).toBe('0.9');
    expect(changed.features[0].values[1].value).toBe('2');
    expect(source.features[0].values[0].value).toBe('1');
    expect(updateComparisonText(source, 'row_group', 'Dimensions', undefined, 0).features.map((row: any) => row.group))
      .toEqual(['Dimensions', 'Dimensions']);
  });

  it('adds and removes plans while keeping every feature aligned', () => {
    const model = normalizeComparison([{ name: 'A' }, { name: 'B' }], [{ label: 'Support', values: [{ value: 'Email' }, { value: 'Priority' }] }]);
    const added = addPlan(model);
    expect(added.plans.map((plan) => plan.name)).toEqual(['A', 'B', 'Option 3']);
    expect(added.features[0].values).toHaveLength(3);
    expect(removePlan(added, 1).features[0].values.map((value) => value.value)).toEqual(['Email', '']);
  });

  it('moves plans and values atomically', () => {
    const model = normalizeComparison(
      [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
      [{ label: 'Storage', values: [{ value: '1' }, { value: '2' }, { value: '3' }] }]
    );
    const moved = movePlan(model, 2, 0);
    expect(moved.plans.map((plan) => plan.name)).toEqual(['C', 'A', 'B']);
    expect(moved.features[0].values.map((value) => value.value)).toEqual(['3', '1', '2']);
  });

  it('adds, moves and removes feature rows', () => {
    const model = normalizeComparison([{ name: 'A' }, { name: 'B' }], [
      { label: 'One', values: [{ value: 'A1' }, { value: 'B1' }] },
      { label: 'Two', values: [{ value: 'A2' }, { value: 'B2' }] },
    ]);
    const added = addFeature(model);
    expect(added.features[2].values).toHaveLength(2);
    const moved = moveFeature(added, 1, 0);
    expect(moved.features.map((feature) => feature.label)).toEqual(['Two', 'One', 'Feature visitors care about']);
    expect(moved.features[0].values.map((value) => value.value)).toEqual(['A2', 'B2']);
    expect(removeFeature(added, 1).features.map((feature) => feature.label)).toEqual(['One', 'Feature visitors care about']);
  });

  it('moves heading content to a drag target without dropping elements', () => {
    const order = ['name', 'value_label', 'value', 'description'];
    expect(moveComparisonHeadingElement(order, 'description', 'value_label'))
      .toEqual(['name', 'description', 'value_label', 'value']);
    expect(moveComparisonHeadingElement(order, 'name', 'description'))
      .toEqual(['value_label', 'value', 'name', 'description']);
    expect(moveComparisonHeadingElement(order, 'missing', 'value'))
      .toBe(order);
  });

  it('migrates legacy columns and rows into plans and features', () => {
    expect(migrateLegacyTable({
      columns: [{ heading: 'Feature' }, { heading: 'Starter' }, { heading: 'Pro' }],
      rows: [{ cells: ['Support', 'Email', 'Priority'] }],
    })).toEqual({
      plans: [
        { ...createPlan(1), name: 'Starter' },
        { ...createPlan(2), name: 'Pro' },
      ],
      features: [{
        label: 'Support', group: '', values: [
          { ...createValue(), value: 'Email' },
          { ...createValue(), value: 'Priority' },
        ],
      }],
    });
  });

  it('validates plan names, paired CTAs, links and accessible icon values', () => {
    const errors = validateComparisonData({
      plans: [{ name: '' }, { name: 'Pro', cta_label: 'Choose' }],
      features: [{ label: 'Availability', values: [
        { type: 'icon', icon: 'check' },
        { type: 'link', value: 'Details' },
      ] }],
    });
    expect(errors.map((error) => error.message)).toEqual([
      'Option 1 needs a name.',
      'Pro needs both a CTA label and URL, or neither.',
      'Availability needs accessible text for its icon value.',
      'Availability needs both link text and a URL.',
    ]);
  });

  it('requires at least two comparison options', () => {
    expect(validateComparisonData({ plans: [{ name: 'Only' }], features: [] })[0].message)
      .toBe('Add at least two comparison options.');
  });

  it('rejects unsafe destinations before publishing', () => {
    expect(validateComparisonData({
      plans: [
        { name: 'A', cta_label: 'Start', cta_url: 'javascript:alert(1)' },
        { name: 'B' },
      ],
      features: [],
    })).toContainEqual({
      path: 'plans.0.cta_url',
      message: 'A needs a valid link destination.',
    });
  });
});
