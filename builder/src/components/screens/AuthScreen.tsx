import { ActionButton, Input } from '../ui/primitives';
import { useI18n } from '../../i18n';
import axios from 'axios';
import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import './AuthScreen.css';

export default function AuthScreen() {
  const { text } = useI18n();
  const { setupRequired, setupTokenRequired, login, setup } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (setupRequired && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      if (setupRequired) {
        await setup(email, password, setupToken || undefined);
      } else {
        await login(email, password);
      }
    } catch (requestError) {
      setError(
        axios.isAxiosError(requestError)
          ? requestError.response?.data?.error || 'Unable to sign in.'
          : 'Unable to sign in.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-screen">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand" aria-hidden="true">
          B
        </div>
        <p className="auth-eyebrow">BenriCMS</p>
        <h1 id="auth-title">
          {setupRequired
            ? text('Create your administrator account')
            : text('Welcome back')}
        </h1>
        <p className="auth-intro">
          {setupRequired
            ? text('Set up the first administrator to protect your CMS.')
            : text('Sign in to manage your site.')}
        </p>
        <form onSubmit={submit} className="auth-form">
          <label>
            {text('Email address')}
            <Input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              autoFocus
            />
          </label>
          {setupRequired && setupTokenRequired && (
            <label>
              {text('Deployment setup token')}
              <Input
                type="password"
                autoComplete="off"
                value={setupToken}
                onChange={(event) => setSetupToken(event.target.value)}
                required
              />
              <small>
                {text(
                  'Enter the token configured as CMS_SETUP_TOKEN on the server.'
                )}
              </small>
            </label>
          )}
          <label>
            {text('Password')}
            <Input
              type="password"
              autoComplete={setupRequired ? 'new-password' : 'current-password'}
              minLength={setupRequired ? 12 : undefined}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            {setupRequired && (
              <small>
                {text(
                  'Use 16+ characters, or combine uppercase, lowercase, numbers, and symbols.'
                )}
              </small>
            )}
          </label>
          {setupRequired && (
            <label>
              {text('Confirm password')}
              <Input
                type="password"
                autoComplete="new-password"
                minLength={12}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
              />
            </label>
          )}
          {error && (
            <div className="auth-error" role="alert">
              {text(error)}
            </div>
          )}
          <ActionButton variant="primary" type="submit" disabled={submitting}>
            {submitting
              ? text('Please wait…')
              : setupRequired
                ? text('Create administrator')
                : text('Sign in')}
          </ActionButton>
          {!setupRequired && (
            <Link className="auth-secondary-link" to="/forgot-password">
              {text('Forgot your password?')}
            </Link>
          )}
        </form>
      </section>
    </main>
  );
}
