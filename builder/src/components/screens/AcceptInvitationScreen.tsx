import { ActionButton, Input } from '../ui/primitives';
import { useI18n } from '../../i18n';
import axios from 'axios';
import { FormEvent, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { authApi } from '../../api/auth';
import { useAuth } from '../../contexts/AuthContext';
import './AuthScreen.css';

export default function AcceptInvitationScreen() {
  const { text } = useI18n();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { refreshSession } = useAuth();
  const token = searchParams.get('token') || '';
  const [email, setEmail] = useState('');
  const [loadingInvitation, setLoadingInvitation] = useState(true);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    if (!token) {
      setError('This invitation link is incomplete.');
      setLoadingInvitation(false);
      return;
    }
    authApi
      .invitationDetails(token)
      .then((details) => {
        if (active) setEmail(details.email);
      })
      .catch((requestError) => {
        if (active) {
          setError(
            axios.isAxiosError(requestError)
              ? requestError.response?.data?.error ||
                  'Could not load this invitation.'
              : 'Could not load this invitation.'
          );
        }
      })
      .finally(() => {
        if (active) setLoadingInvitation(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (password !== confirmation) {
      setError('Passwords do not match.');
      return;
    }
    if (!token) {
      setError('This invitation link is incomplete.');
      return;
    }
    setSubmitting(true);
    try {
      await authApi.acceptInvitation(token, password);
      await refreshSession();
      navigate('/', { replace: true });
    } catch (requestError) {
      setError(
        axios.isAxiosError(requestError)
          ? requestError.response?.data?.error ||
              'Could not accept this invitation.'
          : 'Could not accept this invitation.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-screen">
      <section className="auth-card" aria-labelledby="invite-title">
        <div className="auth-brand" aria-hidden="true">
          B
        </div>
        <p className="auth-eyebrow">{text('BenriCMS invitation')}</p>
        <h1 id="invite-title">{text('Set your password')}</h1>
        <p className="auth-intro">
          {text(
            'Choose a password to activate your account and enter the CMS.'
          )}
        </p>
        <form className="auth-form" onSubmit={submit}>
          <label>
            {text('Email address')}
            <Input
              type="email"
              value={email}
              disabled
              aria-describedby="invited-email-help"
            />
            <small id="invited-email-help">
              {text('This invitation was created for this email address.')}
            </small>
          </label>
          <label>
            {text('Password')}
            <Input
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
            <Input
              type="password"
              autoComplete="new-password"
              minLength={12}
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              required
            />
          </label>
          {error && (
            <div className="auth-error" role="alert">
              {text(error)}
            </div>
          )}
          <ActionButton variant="primary"
            type="submit"
            disabled={submitting || loadingInvitation || !email}
          >
            {loadingInvitation
              ? text('Loading invitation…')
              : submitting
                ? text('Activating…')
                : text('Activate account')}
          </ActionButton>
        </form>
      </section>
    </main>
  );
}
