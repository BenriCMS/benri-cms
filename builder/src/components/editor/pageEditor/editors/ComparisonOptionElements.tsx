import { useState } from 'react';
import { useI18n } from '../../../../i18n';
import { translateSampleText } from '../../../../utils/sampleContent';
import PluginElementTree from '../PluginElementTree';
import { ActionButton } from '../../../ui/primitives';
import { moveComparisonHeadingElement, type ComparisonPlan, type ComparisonOptionTextField } from '../dataTableUtils';

export const COMPARISON_HEADING_ELEMENTS: Array<[string, string]> = [
  ['value_label', 'Value label'], ['value', 'Main value'], ['value_note', 'Value context'],
  ['list', 'Bullet list'], ['note', 'Option note'], ['description', 'Short description'],
  ['badge', 'Highlight badge'], ['cta', 'Button'],
];

export const comparisonHeadingOrder = (plan: ComparisonPlan): string[] => plan.heading_elements || [
  'name', ...(plan.primary_value_label ? ['value_label'] : []), ...(plan.primary_value ? ['value'] : []),
  ...(plan.primary_value_note ? ['value_note'] : []), ...(plan.description ? ['description'] : []),
  ...(plan.bullet_list ? ['list'] : []), ...(plan.note ? ['note'] : []),
  ...(plan.highlighted ? ['badge'] : []), ...(plan.cta_label ? ['cta'] : []),
];

interface ComparisonOptionElementsProps {
  plan: ComparisonPlan;
  onChange: (plan: ComparisonPlan) => void;
  onEdit: (field: ComparisonOptionTextField) => void;
}

export default function ComparisonOptionElements({ plan, onChange, onEdit }: ComparisonOptionElementsProps) {
  const { text, language } = useI18n();
  const [adding, setAdding] = useState(false);
  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);
  const order = comparisonHeadingOrder(plan).filter(key => key === 'name' || COMPARISON_HEADING_ELEMENTS.some(([known]) => known === key));
  const setOrder = (heading_elements: string[]) => onChange({ ...plan, heading_elements });
  const addElement = (key: string) => {
    const defaults: Record<string, Partial<ComparisonPlan>> = {
      value_label: { primary_value_label: translateSampleText('Value', language) },
      value: { primary_value: translateSampleText('Sample value', language) },
      value_note: { primary_value_note: translateSampleText('Edit the value context', language) },
      description: { description: translateSampleText('A short description of this option.', language) },
      list: { bullet_list: text('First list item') }, note: { note: text('Add a note for this option.') },
      badge: { highlighted: true, highlight_label: translateSampleText('Popular', language) },
      cta: { cta_label: translateSampleText('Learn more', language) },
    };
    onChange({ ...plan, ...defaults[key], heading_elements: [...order, key] });
    setAdding(false);
  };
  const values: Record<string, string> = {
    name: plan.name, value_label: plan.primary_value_label, value: plan.primary_value,
    value_note: plan.primary_value_note, description: plan.description, list: plan.bullet_list,
    note: plan.note, badge: plan.highlight_label, cta: plan.cta_label,
  };
  const items = new Map(order.map(key => [key, {
    key, label: key === 'name' ? 'Option name' : COMPARISON_HEADING_ELEMENTS.find(([known]) => known === key)![1],
    textContent: values[key],
    onEdit: () => onEdit(`option_${key}` as ComparisonOptionTextField),
    onDelete: key === 'name' ? undefined : () => setOrder(order.filter(item => item !== key)),
  }]));

  return <div className="editor-elements">
    <div className="editor-elements__header"><span /><div className="editor-elements__add-wrap">
      <ActionButton type="button" variant="ghost" size="icon" aria-label={text('Add heading element to {value0}', { value0: plan.name })} aria-expanded={adding} onClick={() => setAdding(!adding)}>+</ActionButton>
      {adding && <div className="editor-elements__add-menu">{COMPARISON_HEADING_ELEMENTS.filter(([key]) => !order.includes(key)).map(([key, label]) => <ActionButton variant="ghost" size="sm" className="w-full !justify-start" type="button" key={key} onClick={() => addElement(key)}>{text(label)}</ActionButton>)}</div>}
    </div></div>
    <p className="data-table-settings-editor__hint">{text('Drag elements to reorder them. Keyboard users can open an element and use Move earlier or Move later.')}</p>
    <div className="editor-elements__list"><PluginElementTree data={{}} order={order} items={items}
      draggedKey={draggedKey} dropTargetKey={dropTargetKey}
      onDraggedKeyChange={setDraggedKey} onDropTargetKeyChange={setDropTargetKey}
      onMove={(from, to) => setOrder(moveComparisonHeadingElement(order, from, to))}
      onDeleteLayout={() => undefined}
    /></div>
  </div>;
}
