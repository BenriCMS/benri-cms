import { useI18n } from '../../i18n';
import { NavLink } from 'react-router-dom';

export default function SettingsTabs() {
  const { text } = useI18n();
  return (
    <nav className="settings-tabs" aria-label={text('Settings areas')}>
      <NavLink
        to="/settings/site"
        className={({ isActive }) =>
          isActive ? 'settings-tabs__link--active' : ''
        }
      >
        {text('Website settings')}
      </NavLink>
      <NavLink
        to="/settings/admin"
        className={({ isActive }) =>
          isActive ? 'settings-tabs__link--active' : ''
        }
      >
        {text('Admin settings')}
      </NavLink>
    </nav>
  );
}
