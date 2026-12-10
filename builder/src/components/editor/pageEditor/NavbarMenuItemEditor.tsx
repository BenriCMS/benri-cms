import { useId } from 'react';
import { FiArrowDown, FiLink, FiFile, FiExternalLink } from 'react-icons/fi';
import VisualSelect from '../../ui/VisualSelect';
import { useI18n } from '../../../i18n';
import DynamicForm from '../../form/DynamicForm';
import { Input, NativeSelect } from '../../ui/primitives';
import { pickSchemaFields, pickUiFields } from './schemaUtils';
import type { SectionNavigationTarget } from './sectionNavigation';
import './NavbarMenuItemEditor.css';

export type NavigationLinkType = 'url' | 'section';

export function navigationLinkType(item: Record<string, any>, pagePath: string): NavigationLinkType {
  if (item.link_type === 'section' || item.link_type === 'url') return item.link_type;
  const url = typeof item.url === 'string' ? item.url : '';
  return url.startsWith('#') || (pagePath.startsWith('/') && url.startsWith(`${pagePath}#`))
    ? 'section' : 'url';
}

export function changeNavigationLinkType(item: Record<string, any>, link_type: NavigationLinkType) {
  return { ...item, link_type, url: '', target: '_self' };
}

export default function NavbarMenuItemEditor({ item, schema, uiConfig, sectionTargets, pagePath, onChange }: {
  item: Record<string, any>;
  schema: any;
  uiConfig: any;
  sectionTargets: SectionNavigationTarget[];
  pagePath: string;
  onChange: (item: Record<string, any>) => void;
}) {
  const { text } = useI18n();
  const id = useId();
  const mode = navigationLinkType(item, pagePath);
  const fields = Object.keys(schema?.properties || {}).filter((field) => !['url', 'target', 'link_type'].includes(field));
  const order = [...(uiConfig?.order || fields)].filter((field: string) => fields.includes(field));
  const currentSectionIsListed = sectionTargets.some((section) => section.url === item.url
    || (item.url?.startsWith('#') && section.url === `${pagePath}${item.url}`));
  const selectedSection = currentSectionIsListed && item.url?.startsWith('#') ? `${pagePath}${item.url}` : item.url || '';

  return (
    <>
      <div className="navbar-link-settings">
        <VisualSelect
          label={text('When this menu item is clicked')}
          value={mode}
          columns={2}
          onChange={(type) => { if (type !== mode) onChange(changeNavigationLinkType(item, type as NavigationLinkType)); }}
          options={[
            { value: 'section', label: 'Scroll to section', preview: <span className="navbar-link-settings__tile"><FiArrowDown aria-hidden="true" size={20} /><span className="visual-select-text">{text('Scroll to section')}</span></span> },
            { value: 'url', label: 'Open URL', preview: <span className="navbar-link-settings__tile"><FiLink aria-hidden="true" size={20} /><span className="visual-select-text">{text('Open URL')}</span></span> },
          ]}
        />
        {mode === 'section' ? (
          <div className="form-field">
            <label htmlFor={`${id}-section`}>{text('Section to scroll to')}</label>
            <NativeSelect id={`${id}-section`} value={selectedSection}
              aria-describedby={`${id}-hint`}
              onChange={(event) => onChange({ ...item, link_type: 'section', url: event.target.value, target: '_self' })}>
              <option value="" disabled>{text('Choose a page section…')}</option>
              {item.url && !currentSectionIsListed && <option value={item.url}>{text('Current section (not listed)')}: {item.url}</option>}
              {sectionTargets.map((section) => <option key={section.id} value={section.url}>{section.label}</option>)}
            </NativeSelect>
            <p id={`${id}-hint`} className="navbar-link-settings__hint">
              {text(sectionTargets.length ? 'Visitors scroll to the selected section of this page.' : 'Add a section to this page to make it available here.')}
            </p>
          </div>
        ) : (
          <>
            <div className="form-field">
              <label htmlFor={`${id}-url`}>{text('URL to open')}</label>
              <Input id={`${id}-url`} type="text" value={item.url || ''}
                placeholder={text("/contact or https://example.com")} aria-describedby={`${id}-hint`}
                onChange={(event) => onChange({ ...item, link_type: 'url', url: event.target.value })} />
              <p id={`${id}-hint`} className="navbar-link-settings__hint">{text('Enter a page path such as /contact or a full website address.')}</p>
            </div>
            <VisualSelect
              label={text('Open link in')}
              value={item.target || '_self'}
              columns={2}
              onChange={(target) => onChange({ ...item, target })}
              options={[
                { value: '_self', label: 'Same tab', preview: <span className="navbar-link-settings__tile"><FiFile aria-hidden="true" size={20} /><span className="visual-select-text">{text('Same tab')}</span></span> },
                { value: '_blank', label: 'New tab', preview: <span className="navbar-link-settings__tile"><FiExternalLink aria-hidden="true" size={20} /><span className="visual-select-text">{text('New tab')}</span></span> },
              ]}
            />
          </>
        )}
      </div>
      <DynamicForm schema={pickSchemaFields(schema, fields)} uiConfig={pickUiFields(uiConfig, order)}
        data={item} onChange={(_nextItem, changes) => onChange({
          ...item,
          ...Object.fromEntries(Object.entries(changes).filter(([field]) => fields.includes(field))),
        })} />
    </>
  );
}
