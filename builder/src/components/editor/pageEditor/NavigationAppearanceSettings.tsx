import { FiMonitor, FiMoon, FiSun } from 'react-icons/fi';
import { useI18n } from '../../../i18n';
import VisualSelect from '../../ui/VisualSelect';

export interface NavigationAppearance {
  enabled: boolean;
  default_mode: 'system' | 'light' | 'dark';
}

export default function NavigationAppearanceSettings({ value, onChange }: {
  value?: NavigationAppearance;
  onChange: (value: NavigationAppearance) => void;
}) {
  const { language } = useI18n();
  const pl = language === 'pl';
  const appearance: NavigationAppearance = { enabled: true, default_mode: 'system', ...value };
  return (
    <div className="dynamic-form">
      <p className="form-field-description">{pl
        ? 'Przełącznik jest widoczny w nawigacji. Wybór odwiedzającego jest zapamiętywany w jego przeglądarce.'
        : 'The switch appears in navigation. The visitor’s choice is remembered in their browser.'}</p>
      <VisualSelect label={pl ? 'Domyślny wygląd' : 'Default appearance'} value={appearance.default_mode}
        columns={3} onChange={(mode) => onChange({ ...appearance, default_mode: mode as NavigationAppearance['default_mode'] })}
        options={[
          { value: 'system', label: pl ? 'Zgodny z systemem' : 'Follow system', preview: <span className="navbar-link-settings__tile"><FiMonitor size={20} aria-hidden="true" /><span>System</span></span> },
          { value: 'light', label: pl ? 'Jasny' : 'Light', preview: <span className="navbar-link-settings__tile"><FiSun size={20} aria-hidden="true" /><span>{pl ? 'Jasny' : 'Light'}</span></span> },
          { value: 'dark', label: pl ? 'Ciemny' : 'Dark', preview: <span className="navbar-link-settings__tile"><FiMoon size={20} aria-hidden="true" /><span>{pl ? 'Ciemny' : 'Dark'}</span></span> },
        ]} />
      <p className="form-field-description">{pl
        ? 'Motyw określa kolory komponentów. Własne kolory elementów mogą wymagać dostosowania do ciemnego wyglądu.'
        : 'The theme defines component colors. Custom element colors may need adjustment for dark appearance.'}</p>
    </div>
  );
}
