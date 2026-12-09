import { useId } from 'react';
import { SwitchButton, SwitchField } from 'react-aria-components';
import { useI18n } from '../../../i18n';
import { NativeSelect } from '../../ui/primitives';

export interface PageAppearance {
  enabled: boolean;
  default_mode: 'system' | 'light' | 'dark';
}

export default function PageAppearanceSettings({
  value,
  onChange,
}: {
  value?: PageAppearance;
  onChange: (value: PageAppearance) => void;
}) {
  const { language } = useI18n();
  const id = useId();
  const pl = language === 'pl';
  const appearance: PageAppearance = { enabled: false, default_mode: 'system', ...value };
  return (
    <div className="dynamic-form">
      <div className="form-field">
        <SwitchField isSelected={appearance.enabled} onChange={(enabled) => onChange({ ...appearance, enabled })}>
          <SwitchButton className="form-switch">
            <span className="form-switch-track" aria-hidden="true"><span className="form-switch-thumb" /></span>
            <span className="form-switch-label">{pl ? 'Przełącznik jasnego i ciemnego wyglądu' : 'Light and dark appearance switch'}</span>
          </SwitchButton>
        </SwitchField>
        <p className="form-field-description">
          {pl ? 'Odwiedzający mogą wybrać wygląd w nawigacji. Ich wybór jest zapamiętywany w tej przeglądarce.' : 'Visitors can choose an appearance in navigation. Their choice is remembered in this browser.'}
        </p>
      </div>
      {appearance.enabled && (
        <div className="form-field">
          <label htmlFor={id}>{pl ? 'Domyślny wygląd' : 'Default appearance'}</label>
          <NativeSelect id={id} value={appearance.default_mode} onChange={(event) => onChange({ ...appearance, default_mode: event.target.value as PageAppearance['default_mode'] })}>
            <option value="system">{pl ? 'Zgodny z systemem' : 'Follow system'}</option>
            <option value="light">{pl ? 'Jasny' : 'Light'}</option>
            <option value="dark">{pl ? 'Ciemny' : 'Dark'}</option>
          </NativeSelect>
          <p className="form-field-description">
            {pl ? 'Motyw witryny określa kolory komponentów. Własne kolory zapisane w elementach mogą wymagać dostosowania w motywie.' : 'The website theme defines component colors. Custom colors saved on elements may need theme adjustments.'}
          </p>
        </div>
      )}
    </div>
  );
}
