import { useI18n } from '../../i18n';
import './Support.css';

export default function Support() {
  const { text } = useI18n();
  return (
    <div className="support-page">
      <header className="support-header">
        <span className="support-eyebrow">{text('Help')}</span>
        <h1>{text('Support')}</h1>
        <p>
          {text(
            'Find quick guidance for managing your website and resolving common issues.'
          )}
        </p>
      </header>

      <div className="support-grid">
        <section className="support-card">
          <span className="support-card-icon" aria-hidden="true">
            📖
          </span>
          <div>
            <h2>{text('Using the CMS')}</h2>
            <p>
              {text(
                'Create pages, publish blog posts, and adjust your website appearance from the main navigation.'
              )}
            </p>
          </div>
        </section>
        <section className="support-card">
          <span className="support-card-icon" aria-hidden="true">
            🛠️
          </span>
          <div>
            <h2>{text('Troubleshooting')}</h2>
            <p>
              {text(
                'If a recent plugin or theme change is missing, restart the builder and core server, then refresh this page.'
              )}
            </p>
          </div>
        </section>
        <section className="support-card">
          <span className="support-card-icon" aria-hidden="true">
            💬
          </span>
          <div>
            <h2>{text('Contact support')}</h2>
            <p>
              {text(
                'A direct support channel can be connected here when the deployment and account system are configured.'
              )}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
