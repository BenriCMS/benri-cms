import { useI18n } from '../../i18n';
import { Link } from 'react-router-dom';
import './Dashboard.css';

export default function Dashboard() {
  const { text } = useI18n();
  return (
    <div className="dashboard">
      <header className="dashboard-header">
        <div>
          <span className="dashboard-eyebrow">{text('Overview')}</span>
          <h1>{text('Welcome back')}</h1>
          <p>
            {text(
              'Manage your website content, appearance, and extensions from one place.'
            )}
          </p>
        </div>
      </header>

      <section
        className="dashboard-section"
        aria-labelledby="dashboard-quick-actions"
      >
        <div className="dashboard-section-heading">
          <div>
            <h2 id="dashboard-quick-actions">{text('Quick actions')}</h2>
            <p>
              {text('Jump back into the parts of your website you use most.')}
            </p>
          </div>
        </div>
        <div className="dashboard-action-grid">
          <Link to="/pages" className="dashboard-action-card">
            <span
              className="dashboard-action-icon dashboard-action-icon--pages"
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24">
                <path d="M7 3.5h7l4 4V20.5H7zM14 3.5v4h4M10 12h5M10 16h5" />
              </svg>
            </span>
            <span>
              <strong>{text('Manage pages')}</strong>
              <small>
                {text('Create pages and edit your website layout.')}
              </small>
            </span>
            <span className="dashboard-action-arrow" aria-hidden="true">
              →
            </span>
          </Link>

          <Link to="/blog" className="dashboard-action-card">
            <span
              className="dashboard-action-icon dashboard-action-icon--data"
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24">
                <ellipse cx="12" cy="5.5" rx="7.5" ry="3" />
                <path d="M4.5 5.5v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6M4.5 11.5v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6" />
              </svg>
            </span>
            <span>
              <strong>{text('Manage blog')}</strong>
              <small>
                {text('Write, publish, and update your blog posts.')}
              </small>
            </span>
            <span className="dashboard-action-arrow" aria-hidden="true">
              →
            </span>
          </Link>

          <Link to="/settings" className="dashboard-action-card">
            <span
              className="dashboard-action-icon dashboard-action-icon--settings"
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="3" />
                <path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M18.5 5.5l-1.4 1.4M6.9 17.1l-1.4 1.4" />
              </svg>
            </span>
            <span>
              <strong>{text('Open settings')}</strong>
              <small>
                {text('Change your site theme and admin preferences.')}
              </small>
            </span>
            <span className="dashboard-action-arrow" aria-hidden="true">
              →
            </span>
          </Link>
        </div>
      </section>
    </div>
  );
}
