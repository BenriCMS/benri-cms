import { ActionButton } from '../ui/primitives';
import { getPluginLabel, useI18n } from '../../i18n';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { pluginsApi, type Plugin } from '../../api/client';
import './Dashboard.css';
import './Plugins.css';

type PluginTab = 'installed' | 'marketplace';

export default function Plugins() {
  const { text, language } = useI18n();
  const [plugins, setPlugins] = useState<Plugin[]>([]);
  const [activeTab, setActiveTab] = useState<PluginTab>('installed');
  const [loading, setLoading] = useState(true);
  const [workingPlugin, setWorkingPlugin] = useState('');
  const [error, setError] = useState('');

  const optionalPlugins = useMemo(
    () => plugins.filter((plugin) => plugin.optional),
    [plugins]
  );
  const installedPlugins = optionalPlugins.filter((plugin) => plugin.installed);
  const marketplacePlugins = optionalPlugins.filter(
    (plugin) => !plugin.installed
  );

  const loadPlugins = async () => setPlugins(await pluginsApi.list());

  useEffect(() => {
    loadPlugins()
      .catch(() => setError('Could not load plugins.'))
      .finally(() => setLoading(false));
  }, []);

  const install = async (plugin: Plugin) => {
    setWorkingPlugin(plugin.id);
    setError('');
    try {
      await pluginsApi.install(plugin.id);
      await loadPlugins();
      setActiveTab('installed');
    } catch {
      setError(
        text('Could not install {name}.', {
          name: getPluginLabel(plugin.id, plugin.name, language),
        })
      );
    } finally {
      setWorkingPlugin('');
    }
  };

  const uninstall = async (plugin: Plugin) => {
    if (
      !window.confirm(
        text('Uninstall {name}? Its saved settings will be retained.', {
          name: getPluginLabel(plugin.id, plugin.name, language),
        })
      )
    ) {
      return;
    }
    setWorkingPlugin(plugin.id);
    setError('');
    try {
      await pluginsApi.uninstall(plugin.id);
      await loadPlugins();
    } catch {
      setError(
        text('Could not uninstall {name}.', {
          name: getPluginLabel(plugin.id, plugin.name, language),
        })
      );
    } finally {
      setWorkingPlugin('');
    }
  };

  const setEnabled = async (plugin: Plugin, enabled: boolean) => {
    setWorkingPlugin(plugin.id);
    setError('');
    try {
      if (enabled) await pluginsApi.enable(plugin.id);
      else await pluginsApi.disable(plugin.id);
      await loadPlugins();
    } catch {
      setError(
        text(
          enabled ? 'Could not enable {name}.' : 'Could not disable {name}.',
          { name: getPluginLabel(plugin.id, plugin.name, language) }
        )
      );
    } finally {
      setWorkingPlugin('');
    }
  };

  const updatePlugin = async (plugin: Plugin) => {
    setWorkingPlugin(plugin.id);
    setError('');
    try {
      await pluginsApi.update(plugin.id);
      await loadPlugins();
    } catch {
      setError(
        text('Could not update {name}.', {
          name: getPluginLabel(plugin.id, plugin.name, language),
        })
      );
    } finally {
      setWorkingPlugin('');
    }
  };

  const visiblePlugins =
    activeTab === 'installed' ? installedPlugins : marketplacePlugins;

  return (
    <div className="plugins-page">
      <header className="plugins-page-header">
        <h1>{text('Plugins')}</h1>
        <p>
          {text(
            'Install optional capabilities and activate their connections.'
          )}
        </p>
      </header>

      <div
        className="plugins-tabs"
        role="tablist"
        aria-label={text('Plugin views')}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'installed'}
          className={activeTab === 'installed' ? 'plugins-tab--active' : ''}
          onClick={() => setActiveTab('installed')}
        >
          {text('Installed')}
          <span>{installedPlugins.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'marketplace'}
          className={activeTab === 'marketplace' ? 'plugins-tab--active' : ''}
          onClick={() => setActiveTab('marketplace')}
        >
          {text('Marketplace')}
          <span>{marketplacePlugins.length}</span>
        </button>
      </div>

      {error && (
        <div className="plugins-message plugins-message--error">
          {text(error)}
        </div>
      )}

      {loading ? (
        <div className="plugins-empty-state">
          <p>{text('Loading plugins…')}</p>
        </div>
      ) : visiblePlugins.length === 0 ? (
        <div className="plugins-empty-state">
          <h2>
            {activeTab === 'installed'
              ? text('No optional plugins installed')
              : text('Marketplace is up to date')}
          </h2>
          <p>
            {activeTab === 'installed'
              ? text('Open Marketplace to add capabilities to your website.')
              : text('There are no additional bundled plugins available.')}
          </p>
          {activeTab === 'installed' && marketplacePlugins.length > 0 && (
            <ActionButton
              type="button"
              variant="primary" size="sm"
              onClick={() => setActiveTab('marketplace')}
            >
              {text('Browse Marketplace')}
            </ActionButton>
          )}
        </div>
      ) : (
        <div className="plugins-list" role="tabpanel">
          {visiblePlugins.map((plugin) => (
            <article
              className={`plugin-card ${plugin.installed ? 'plugin-card--installed' : ''}`}
              key={plugin.id}
            >
              <PluginSummary plugin={plugin} />
              {plugin.installed ? (
                <div className="plugin-card-actions">
                  <span
                    className={`plugin-installed-badge ${plugin.status === 'error' ? 'plugin-installed-badge--error' : ''}`}
                  >
                    {plugin.status === 'error'
                      ? text('Error')
                      : plugin.enabled
                        ? text('Enabled')
                        : text('Disabled')}
                  </span>
                  {plugin.update_available && (
                    <ActionButton
                      type="button"
                      variant="primary" size="sm"
                      disabled={workingPlugin === plugin.id}
                      onClick={() => updatePlugin(plugin)}
                    >
                      {workingPlugin === plugin.id
                        ? text('Updating…')
                        : text('Update to {version}', {
                            version: plugin.version,
                          })}
                    </ActionButton>
                  )}
                  <ActionButton
                    type="button"
                    size="sm"
                    disabled={
                      workingPlugin === plugin.id || plugin.status === 'error'
                    }
                    onClick={() => setEnabled(plugin, !plugin.enabled)}
                  >
                    {plugin.enabled ? text('Disable') : text('Enable')}
                  </ActionButton>
                  {typeof plugin.metadata?.settings_path === 'string' && (
                    <Link
                      data-slot="button" data-variant="primary" data-size="sm"
                      to={plugin.metadata.settings_path}
                    >
                      {text('Configure')}
                    </Link>
                  )}
                  <button
                    type="button"
                    className="plugin-uninstall-button"
                    disabled={workingPlugin === plugin.id}
                    onClick={() => uninstall(plugin)}
                  >
                    {workingPlugin === plugin.id
                      ? text('Uninstalling…')
                      : text('Uninstall')}
                  </button>
                </div>
              ) : (
                <ActionButton
                  type="button"
                  variant="primary" size="sm"
                  disabled={workingPlugin === plugin.id}
                  onClick={() => install(plugin)}
                >
                  {workingPlugin === plugin.id
                    ? text('Installing…')
                    : text('Install')}
                </ActionButton>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function PluginSummary({ plugin }: { plugin: Plugin }) {
  const { text, language } = useI18n();
  return (
    <div className="plugin-card-summary">
      <span className="plugin-card-icon" aria-hidden="true">
        {plugin.metadata?.icon || '◇'}
      </span>
      <div>
        <div className="plugin-card-title">
          <h3>{getPluginLabel(plugin.id, plugin.name, language)}</h3>
          <span>v{plugin.installed_version || plugin.version}</span>
        </div>
        <p>
          {text(plugin.metadata?.description || 'Optional website capability')}
        </p>
        {plugin.error && (
          <p className="plugin-card-error">{text(plugin.error)}</p>
        )}
      </div>
    </div>
  );
}
