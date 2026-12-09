import { ActionButton, Input } from '../ui/primitives';
import { useI18n } from '../../i18n';
import axios from 'axios';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { UserSession, authApi } from '../../api/auth';
import { useAuth } from '../../contexts/AuthContext';
import { passwordStrength } from '../../utils/passwordStrength';
import './SecuritySettings.css';

function errorMessage(error: unknown, fallback: string) {
  return axios.isAxiosError(error)
    ? error.response?.data?.error || fallback
    : fallback;
}

function deviceName(userAgent: string) {
  if (!userAgent || userAgent === 'Unknown device') return 'Unknown device';
  const browser = /Edg\//.test(userAgent)
    ? 'Microsoft Edge'
    : /Firefox\//.test(userAgent)
      ? 'Firefox'
      : /Chrome\//.test(userAgent)
        ? 'Chrome'
        : /Safari\//.test(userAgent)
          ? 'Safari'
          : 'Web browser';
  const platform = /Windows/.test(userAgent)
    ? 'Windows'
    : /Mac OS/.test(userAgent)
      ? 'macOS'
      : /Android/.test(userAgent)
        ? 'Android'
        : /Linux/.test(userAgent)
          ? 'Linux'
          : /iPhone|iPad/.test(userAgent)
            ? 'iOS'
            : 'Unknown platform';
  return `${browser} on ${platform}`;
}

export default function SecuritySettings() {
  const { text, language } = useI18n();
  const { logoutAllDevices } = useAuth();
  const [sessions, setSessions] = useState<UserSession[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordNotice, setPasswordNotice] = useState('');
  const [sessionError, setSessionError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const strength = useMemo(() => passwordStrength(newPassword), [newPassword]);

  const loadSessions = useCallback(async () => {
    setLoadingSessions(true);
    setSessionError('');
    try {
      setSessions(await authApi.listSessions());
    } catch (error) {
      setSessionError(errorMessage(error, 'Could not load active sessions.'));
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const changePassword = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordError('');
    setPasswordNotice('');
    if (newPassword !== confirmation) {
      setPasswordError('New passwords do not match.');
      return;
    }
    if (!strength.acceptable) {
      setPasswordError('Choose a stronger password before continuing.');
      return;
    }
    setSubmitting(true);
    try {
      await authApi.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmation('');
      setPasswordNotice(
        'Password changed. Your other sessions have been signed out.'
      );
      await loadSessions();
    } catch (error) {
      setPasswordError(errorMessage(error, 'Could not change password.'));
    } finally {
      setSubmitting(false);
    }
  };

  const revokeSession = async (session: UserSession) => {
    setSessionError('');
    try {
      await authApi.revokeSession(session.id);
      await loadSessions();
    } catch (error) {
      setSessionError(errorMessage(error, 'Could not revoke the session.'));
    }
  };

  return (
    <>
      <section className="settings-section">
        <div className="settings-section-header">
          <h3>{text('Change password')}</h3>
          <p className="settings-section-description">
            {text(
              'Changing your password signs out every other active session.'
            )}
          </p>
        </div>
        <form className="security-password-form" onSubmit={changePassword}>
          <label className="settings-field">
            <span className="settings-field-label">
              {text('Current password')}
            </span>
            <Input
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
            />
          </label>
          <label className="settings-field">
            <span className="settings-field-label">{text('New password')}</span>
            <Input
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              minLength={12}
              required
            />
            {newPassword && (
              <span className="password-strength">
                <span aria-hidden="true">
                  {[1, 2, 3, 4].map((step) => (
                    <i
                      key={step}
                      className={strength.score >= step ? 'is-filled' : ''}
                    />
                  ))}
                </span>
                <small>{text(strength.label)}</small>
              </span>
            )}
            <span className="settings-field-hint">
              {text(
                'Use 16+ characters, or combine uppercase, lowercase, numbers, and symbols.'
              )}
            </span>
          </label>
          <label className="settings-field">
            <span className="settings-field-label">
              {text('Confirm new password')}
            </span>
            <Input
              type="password"
              autoComplete="new-password"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              minLength={12}
              required
            />
          </label>
          {passwordError && (
            <div className="user-error" role="alert">
              {text(passwordError)}
            </div>
          )}
          {passwordNotice && (
            <div className="user-notice">{text(passwordNotice)}</div>
          )}
          <ActionButton
            type="submit"
            variant="primary"
            disabled={submitting}
          >
            {submitting ? text('Changing password…') : text('Change password')}
          </ActionButton>
        </form>
      </section>

      <section className="settings-section">
        <div className="settings-section-header security-sessions-header">
          <div>
            <h3>{text('Active sessions')}</h3>
            <p className="settings-section-description">
              {text(
                'Review browsers signed into your account and revoke access.'
              )}
            </p>
          </div>
          <ActionButton
            type="button"
            variant="danger"
            onClick={() => void logoutAllDevices()}
          >
            {text('Log out all devices')}
          </ActionButton>
        </div>
        {sessionError && (
          <div className="user-error" role="alert">
            {text(sessionError)}
          </div>
        )}
        {loadingSessions ? (
          <p className="user-empty">{text('Loading sessions…')}</p>
        ) : (
          <div className="security-session-list">
            {sessions.map((session) => (
              <div className="security-session" key={session.id}>
                <span className="security-session-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <rect x="3" y="4" width="18" height="13" rx="2" />
                    <path d="M8 21h8M12 17v4" />
                  </svg>
                </span>
                <span>
                  <strong>
                    {deviceName(session.user_agent)}
                    {session.current && <em>{text('Current session')}</em>}
                  </strong>
                  <small>
                    {text('Signed in')}{' '}
                    {new Date(session.created_at * 1000).toLocaleString(
                      language
                    )}
                    {' · '}
                    {text('Expires')}{' '}
                    {new Date(session.expires_at * 1000).toLocaleString(
                      language
                    )}
                  </small>
                </span>
                <ActionButton
                  type="button"
                  disabled={session.current}
                  onClick={() => void revokeSession(session)}
                >
                  {session.current ? text('Current') : text('Revoke')}
                </ActionButton>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
