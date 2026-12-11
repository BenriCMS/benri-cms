import { ActionButton, NativeSelect } from '../../../ui/primitives';
import { useI18n } from '../../../../i18n';
import { moveFaqItem } from '../faqUtils';

export type FaqControlTarget =
  | { type: 'item'; index: number; container: HTMLElement }
  | { type: 'category'; index: number; container: HTMLElement }
  | { type: 'section'; container: HTMLElement };

interface Props {
  target: FaqControlTarget;
  data: Record<string, any>;
  onAction: (action: string, index?: number) => void;
  onItemsChange: (items: Record<string, any>[]) => void;
}

export default function FaqCanvasControls({ target, data, onAction, onItemsChange }: Props) {
  const { text } = useI18n();
  const items = Array.isArray(data.items) ? data.items : [];
  const categories = Array.isArray(data.categories) ? data.categories : [];
  const action = (name: string, label: string, index?: number, destructive = false) => (
    <ActionButton size="xs" variant={destructive ? 'destructive' : 'outline'}
      data-faq-editor-action={name} onClick={() => onAction(name, index)}>{label}</ActionButton>
  );
  if (target.type === 'item') {
    const { index } = target;
    return <>
      <ActionButton size="xs" draggable={items.length > 1}
        onDragStart={event => {
          event.stopPropagation();
          event.dataTransfer.setData('application/x-benri-faq-item', String(index));
          event.dataTransfer.effectAllowed = 'move';
        }}>{text('Drag')}</ActionButton>
      <ActionButton size="xs" disabled={index === 0} aria-label={text('Move up')}
        onClick={() => onItemsChange(moveFaqItem(items, index, index - 1))}>↑</ActionButton>
      <ActionButton size="xs" disabled={index === items.length - 1} aria-label={text('Move down')}
        onClick={() => onItemsChange(moveFaqItem(items, index, index + 1))}>↓</ActionButton>
      {action('toggle-initial', items[index]?.initially_open ? text('Open by default') : text('Closed by default'), index)}
      {action('edit-answer', text('Edit answer'), index)}
      <NativeSelect aria-label={text('Category for question {number}', {number:index + 1})}
        value={items[index]?.category || ''} onChange={event => onItemsChange(items.map((item, itemIndex) =>
          itemIndex === index ? {...item, category:event.target.value} : item))}>
        <option value="">{text('No category')}</option>
        {categories.map((category, categoryIndex) => <option key={categoryIndex} value={category.name}>{category.name}</option>)}
      </NativeSelect>
      {action('duplicate', text('Duplicate'), index)}
      {action('remove', text('Remove'), index, true)}
    </>;
  }
  if (target.type === 'category') {
    const { index } = target;
    return <>
      <ActionButton size="xs" disabled={index === 0} aria-label={text('Move up')} onClick={() => onAction('up', index)}>↑</ActionButton>
      <ActionButton size="xs" disabled={index === categories.length - 1} aria-label={text('Move down')} onClick={() => onAction('down', index)}>↓</ActionButton>
      {action('toggle-category', categories[index]?.visible === false ? text('Show') : text('Hide'), index)}
      {action('remove-category', text('Remove category'), index, true)}
    </>;
  }
  return <>
    {action('add', text('+ Add question'))}
    {(!data.show_label || !data.section_label) && action('add-label', text('+ Add eyebrow label'))}
    {(!data.show_description || !data.description) && action('add-description', text('+ Add description'))}
    {action('add-category', text('+ Add category'))}
  </>;
}
