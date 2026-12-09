import { ActionButton } from '../ui/primitives';
import { useI18n } from '../../i18n';
import axios from 'axios';
import { useEffect, useState } from 'react';
import { MailStatus, authApi } from '../../api/auth';
import './EmailDeliverySettings.css';

function message(error: unknown) {
  return axios.isAxiosError(error)
    ? error.response?.data?.error || 'Email delivery failed.'
    : 'Email delivery failed.';
}

export default function EmailDeliverySettings() {
  const { text } = useI18n();
  const [status, setStatus] = useState<MailStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    authApi
      .mailStatus()
      .then(setStatus)
      .catch((requestError) => setError(message(requestError)))
      .finally(() => setLoading(false));
  }, []);

  const sendTest = async () => {
    setSending(true);
    setError('');
    setNotice('');
    try {
      const result = await authApi.sendTestEmail();
      setNotice(
        text('Test message created for {email}.', { email: result.sent_to })
      );
    } catch (requestError) {
      setError(message(requestError));
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="settings-section">
      <div className="settings-section-header email-settings-header">
        <div>
          <h3>{text('Outbound email')}</h3>
          <p className="settings-section-description">
            {text(
              'Delivery credentials are managed through server environment variables so secrets never enter the browser.'
            )}
          </p>
        </div>
        {status?.configured && (
          <ActionButton
            type="button"
            variant="primary"
            disabled={sending}
            onClick={() => void sendTest()}
          >
            {sending ? text('Sending…') : text('Send test email')}
          </ActionButton>
        )}
      </div>
      {loading ? (
        <p className="user-empty">{text('Loading mail configuration…')}</p>
      ) : status ? (
        <dl className="email-settings-summary">
          <div>
            <dt>{text('Transport')}</dt>
            <dd>{status.transport.toUpperCase()}</dd>
          </div>
          <div>
            <dt>{text('Sender')}</dt>
            <dd>{status.from}</dd>
          </div>
          <div>
            <dt>{text('Invitation delivery')}</dt>
            <dd>
              {status.automatic_delivery
                ? text('Automatic')
                : status.transport === 'file'
                  ? text('Preview files')
                  : text('Manual links')}
            </dd>
          </div>
        </dl>
      ) : null}
      {status && !status.configured && (
        <div className="email-settings-guidance">
          {text(
            'Email is disabled. Invitations remain available as copyable links. Configure'
          )}{' '}
          <code>CMS_MAIL_TRANSPORT</code>{' '}
          {text('on the server to enable delivery.')}
        </div>
      )}
      {notice && <div className="user-notice">{text(notice)}</div>}
      {error && (
        <div className="user-error" role="alert">
          {text(error)}
        </div>
      )}
    </section>
  );
}
