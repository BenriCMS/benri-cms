import { useI18n } from '../../i18n';
import axios from 'axios';
import { FormEvent, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { authApi } from '../../api/auth';
import './AuthScreen.css';

export default function PasswordRecoveryScreen() {
  const { text } = useI18n();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const resetting = Boolean(token);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setSuccess('');
    if (resetting && password !== confirmation) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      if (resetting) {
        await authApi.completePasswordRecovery(token, password);
        setSuccess('Your password has been updated. You can now sign in.');
        setPassword('');
        setConfirmation('');
      } else {
        await authApi.requestPasswordRecovery(email);
        setSuccess(
          'If an eligible account exists, password reset instructions will be sent.'
        );
      }
    } catch (requestError) {
      setError(
        axios.isAxiosError(requestError)
          ? requestError.response?.data?.error || 'Could not reset password.'
          : 'Could not reset password.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-screen">
      <section className="auth-card" aria-labelledby="recovery-title">
        <div className="auth-brand" aria-hidden="true">
          B
        </div>
        <p className="auth-eyebrow">{text('BenriCMS security')}</p>
        <h1 id="recovery-title">
          {resetting
            ? text('Choose a new password')
            : text('Reset your password')}
        </h1>
        <p className="auth-intro">
          {resetting
            ? text(
                'This reset link can be used once and expires after one hour.'
              )
            : text(
                'Enter your account email and we will send reset instructions if the account is eligible.'
              )}
        </p>
        <form className="auth-form" onSubmit={submit}>
          {!resetting && (
            <label>
              {text('Email address')}
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                autoFocus
              />
            </label>
          )}
          {resetting && !success && (
            <>
              <label>
                {text('New password')}
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  autoFocus
                />
                <small>
                  {text(
                    'Use 16+ characters, or combine uppercase, lowercase, numbers, and symbols.'
                  )}
                </small>
              </label>
              <label>
                {text('Confirm password')}
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  required
                />
              </label>
            </>
          )}
          {error && (
            <div className="auth-error" role="alert">
              {text(error)}
            </div>
          )}
          {success && (
            <div className="auth-success" role="status">
              {success}
            </div>
          )}
          {!success && (
            <button type="submit" disabled={submitting}>
              {submitting
                ? text('Please wait…')
                : resetting
                  ? text('Update password')
                  : text('Send reset instructions')}
            </button>
          )}
          <Link className="auth-secondary-link" to="/">
            {text('Return to sign in')}
          </Link>
        </form>
      </section>
    </main>
  );
}
